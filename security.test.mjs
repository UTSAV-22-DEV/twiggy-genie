import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {commerce} from './commerce.mjs';
import {sqlite} from './storage.mjs';
import {server} from './server.mjs';
import {clientIP,originAllowed} from './guard.mjs';
import {turn} from './agent.mjs';

const dir=process.env.DATA_DIR||'data/raw/twiggy_genie_v1';
const profile={diet:'veg',allergens:['peanut'],city:'Bengaluru',budget:500,address:'Sample'};
const credentials=()=>({email:randomUUID()+'@example.invalid',password:randomUUID()});
async function setup(t){
  let now=100000;
  const db=sqlite(':memory:');
  const service=commerce(db,dir,()=>now);
  const app=server(service);
  await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));
  t.after(async()=>{
    app.closeAllConnections();
    await new Promise(resolve=>app.close(resolve));
    service.close();
  });
  function request(path,body,token,method=body?'POST':'GET',headers={}){
    return fetch('http://127.0.0.1:'+app.address().port+path,{
      method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...headers},
      body:body?JSON.stringify(body):undefined
    });
  }
  const guest=async()=>(await (await request('/api/eval/token',profile)).json()).token;
  return {request,guest,service,db,tick:n=>now+=n};
}

test('exact browser origins and explicit proxy depth',()=>{
  const env={NODE_ENV:'production',RENDER_EXTERNAL_URL:'https://demo.example'};
  assert.ok(originAllowed(undefined,env));
  assert.ok(originAllowed('https://demo.example',env));
  for(const origin of ['null','https://demo.example.invalid','http://localhost:5173','http://demo.example','*'])
    assert.equal(originAllowed(origin,env),false);
  const req={headers:{'x-forwarded-for':'192.0.2.1, 192.0.2.2'},socket:{remoteAddress:'127.0.0.1'}};
  assert.equal(clientIP(req,{}),'127.0.0.1');
  assert.equal(clientIP(req,{TRUST_PROXY_HOPS:'1'}),'192.0.2.2');
  assert.equal(clientIP(req,{TRUST_PROXY_HOPS:'3'}),'127.0.0.1');
});

test('HTTP checks content type, byte count, query schema, origin and private paths',async t=>{
  const {request,guest}=await setup(t);
  assert.equal((await request('/api/eval/token',profile,null,'POST',{Origin:'https://elsewhere.example'})).status,403);
  assert.equal((await request('/api/eval/token',profile,null,'POST',{'Content-Type':'text/plain'})).status,415);
  assert.equal((await request('/api/eval/token',{...profile,address:'₹'.repeat(6000)})).status,413);
  assert.equal((await request('/api/eval/token',{...profile,role:'admin'})).status,400);
  const token=await guest();
  for(const q of ['min_rating=NaN','veg=maybe','min_spice=4&max_spice=2','q=a&q=b','limit=100','exclude_allergens=unknown'])
    assert.equal((await request('/api/restaurants?'+q,null,token)).status,400);
  for(const path of ['/.env','/.git/config','/twiggy.sqlite','/openapi.json','/AUDIT.md','/internal/usual'])
    assert.equal((await request(path,null,token)).status,404);
  assert.equal((await request('/api/chat',{text:'hi',allow_model:1},token)).status,400);
  assert.equal((await request('/api/cart',{dish_id:'D0001',quantity:1,price:0},token,'PUT')).status,400);
  assert.equal((await (await request('/api/cart',null,token)).json()).total,0);
});

test('signup challenge, password recheck and owner-only erasure across sessions',async t=>{
  const {request,guest,tick,db}=await setup(t);
  const other=await guest(),auth=credentials();
  const {challenge}=await (await request('/api/signup-challenge')).json();
  const body={...auth,...profile,challenge};
  assert.equal((await request('/api/signup',body)).status,400);
  tick(1500);
  assert.equal((await request('/api/signup',{...body,website:'filled'})).status,400);
  const {token}=await (await request('/api/signup',body)).json();
  assert.ok(token);
  assert.equal((await request('/api/signup',body)).status,400);
  const second=await (await request('/api/login',auth)).json();
  assert.ok(second.token);
  await request('/api/cart',{dish_id:'D0001',quantity:1},token,'PUT');
  const {confirmation_id}=await (await request('/api/preview',{},token)).json();
  assert.equal((await request('/api/orders',{confirmation_id},token)).status,200);
  await request('/api/cart',{dish_id:'D0001',quantity:1},token,'PUT');
  await request('/api/preview',{},token);
  assert.equal((await request('/api/account',{confirm:'DELETE'},token,'DELETE')).status,403);
  assert.equal((await request('/api/account',{confirm:'DELETE',password:randomUUID()},token,'DELETE')).status,403);
  const removal=await request('/api/account',{confirm:'DELETE',password:auth.password},token,'DELETE');
  assert.deepEqual(await removal.json(),{ok:true});
  for(const key of [token,second.token])assert.equal((await request('/api/profile',null,key)).status,401);
  assert.equal((await request('/api/profile',null,other)).status,200);
  await db.transaction(async({get})=>{
    for(const table of ['users','sessions','carts','orders','previews']){
      assert.equal((await get('SELECT count(*) AS n FROM '+table)).n,['users','sessions'].includes(table)?1:0);
    }
  });
});

test('guest expiry cleanup and explicit guest deletion',async t=>{
  const {request,guest,tick,db}=await setup(t);
  const token=await guest();
  tick(86400001);
  const fresh=await guest();
  assert.equal((await request('/api/profile',null,token)).status,401);
  assert.equal((await request('/api/account',{confirm:'DELETE'},fresh,'DELETE')).status,200);
  assert.equal(await db.transaction(({get})=>get('SELECT id FROM users')),undefined);
});

test('auth buckets survive reconnect, normalize email and expire',async t=>{
  const folder=mkdtempSync(join(tmpdir(),'twiggy-quota-'));
  let clock=100000;
  const open=()=>commerce(join(folder,'test.sqlite'),dir,()=>clock);
  let s=open();
  t.after(()=>{s.close();rmSync(folder,{recursive:true,force:true})});
  const {email}=credentials();
  for(let i=0;i<6;i++)await s.protection.admit('192.0.2.1','/api/login',{email});
  s.close();s=open();
  await assert.rejects(s.protection.admit('192.0.2.2','/api/login',{email:email.toUpperCase()}),{status:429});
  clock+=600001;
  await s.protection.admit('192.0.2.1','/api/login',{email});
});

test('model is opt-in, fails closed on oversized output and respects shared user quota',async t=>{
  const {service,guest,tick}=await setup(t);
  const token=await guest();
  const before=process.env;
  process.env={...before,LLM_API_KEY:randomUUID(),LLM_MODEL:'stub',LLM_URL:'https://model.example/test'};
  t.after(()=>{process.env=before});
  const options={allowModel:true,ip:'192.0.2.1'};
  const provider=t.mock.method(globalThis,'fetch',async(url,init)=>{
    assert.equal(init.redirect,'error');
    const body=JSON.parse(init.body);
    assert.equal(body.max_completion_tokens,128);
    assert.equal(body.messages[1].content,'recommend a snack');
    return new Response('x'.repeat(17000));
  });
  await turn(service,token,'recommend a snack');
  await turn(service,token,'mail me at sample@example.invalid',undefined,options);
  assert.equal(provider.mock.callCount(),0);
  assert.equal((await turn(service,token,'recommend a snack',undefined,options)).kind,'ask');
  assert.equal(provider.mock.callCount(),1);
  for(let i=1;i<10;i++)await service.protection.model(token,options.ip);
  await assert.rejects(service.protection.model(token,'192.0.2.2'),{status:429});
  await turn(service,token,'recommend a snack',undefined,options);
  assert.equal(provider.mock.callCount(),1);
  assert.deepEqual(await service.call('GET','/api/orders',{},token),[]);
  tick(86400001);
  await assert.rejects(service.protection.model(token,options.ip),{status:401});
});

test('summary pages omit the address, history respects ownership, usual still works',async t=>{
  const {request,guest,tick,service}=await setup(t);
  const a=await guest(),b=await guest();
  for(let i=0;i<2;i++){
    await request('/api/cart',{dish_id:'D0001',quantity:1},a,'PUT');
    const {confirmation_id}=await (await request('/api/preview',{},a)).json();
    await request('/api/orders',{confirmation_id},a);
    tick(1000);
  }
  const [item]=await (await request('/api/orders?limit=1&offset=1',null,a)).json();
  assert.equal(Object.hasOwn(item,'address'),false);
  assert.equal((await request('/api/track?order_id='+item.id,null,b)).status,404);
  assert.equal((await turn(service,a,'order my usual')).kind,'preview');
});

test('two login sessions share a chat quota and a stream cap',async t=>{
  const {service,request,tick}=await setup(t);
  const auth=credentials();
  const a=await service.call('POST','/api/signup',{...profile,...auth});
  const b=await service.call('POST','/api/login',auth);
  for(let i=0;i<15;i++)await service.protection.admit('192.0.2.1','/api/chat',{},a.token);
  const limited=await request('/api/chat',{text:'preview'},b.token);
  assert.equal(limited.status,429);
  assert.equal(limited.headers.get('retry-after'),'60');
  tick(60001);
  await service.protection.admit('192.0.2.1','/api/chat',{},b.token);
  const one=await request('/api/order-events',null,a.token);
  const two=await request('/api/order-events',null,b.token);
  assert.equal(one.status,200);
  assert.equal(two.status,200);
  assert.equal((await request('/api/order-events',null,a.token)).status,429);
  await one.body.cancel();
  await two.body.cancel();
});
