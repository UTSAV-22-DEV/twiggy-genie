import test from 'node:test';
import assert from 'node:assert/strict';
import {commerce,restriction} from './commerce.mjs';
import {server} from './server.mjs';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const dir=process.env.DATA_DIR||'data/raw/twiggy_genie_v1';
const profile={city:'Bengaluru',allergens:['peanut'],diet:'veg',budget:500};
function fixture(t) {
  let clock=100000;
  const service=commerce(':memory:',dir,()=>clock);
  t.after(()=>service.close());
  const call=(token,path,b={},method='POST')=>service.call(method,'/api/'+path,b,token);
  const user=async(p={})=>(await call('','eval/token',{...profile,...p})).token;
  const add=(token,quantity=1,dish_id='D0001')=>call(token,'cart',{dish_id,quantity},'PUT');
  return {service,call,user,add,tick:n=>clock+=n};
}
test('diet matrix and independent allergens',()=>{
  for(const [diet,allowed] of Object.entries({veg:[true,false,false],jain:[false,false,false],eggetarian:[true,true,false],nonveg:[true,true,true]})) {
    const p={diet,allergens:[]};
    assert.deepEqual(['veg','egg','nonveg'].map(veg_type=>!restriction(p,{veg_type,allergens:[],jain_friendly:false})),allowed);
    assert.equal(restriction(p,{veg_type:'veg',jain_friendly:true,allergens:[]}),undefined);
    assert.equal(restriction({...p,allergens:['egg']},{veg_type:'egg',allergens:[]}), 'Allergen conflict');
  }
});
test('real IDs, city, ETA, filters and no untrusted descriptions',async t=>{
  const {user,call}=fixture(t);
  const u=await user({lat:13.04221,lng:77.61355});
  const result=await call(u,'restaurants',{q:'Mysore',max_eta:'10',max_price:'343',min_rating:'4.7',veg:'true'},'GET');
  const first=result.find(r=>r.id==='R001');
  assert.equal(first.dishes.find(d=>d.id==='D0001').eta,10);
  assert.ok(result.every(r=>r.is_open && r.city===profile.city && !('description' in r)));
  const menu=await call(await user({city:'Pune'}),'menu',{restaurant_id:'R041'},'GET');
  assert.equal('description' in menu,false);
});
test('fresh eval accounts, allergen, budget, stale preview, replay and ownership',async t=>{
  const {call,user,add}=fixture(t);
  const a=await user({allergens:['peanuts']}),b=await user();
  assert.notEqual(a,b);
  await assert.rejects(call('','cart',{},'GET'),/Sign in/);
  await assert.rejects(add(a,1,'D0010'),/Allergen/);
  await assert.rejects(add(a,2),/budget/);
  assert.equal((await add(a)).total,343);
  assert.equal((await call(b,'cart',{},'GET')).total,0);
  await assert.rejects(call(a,'orders'),/Missing confirmation/);
  const old=await call(a,'preview');
  await add(a,0);
  await assert.rejects(call(a,'orders',old),/invalid preview/);
  await add(a);
  const preview=await call(a,'preview');
  await assert.rejects(call(b,'orders',preview),/invalid preview/);
  const results=await Promise.allSettled([call(a,'orders',preview),call(a,'orders',preview)]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  const order_id=results.find(r=>r.status==='fulfilled').value.id;
  await assert.rejects(call(b,'cancel',{order_id}),/not found/);
  assert.equal((await call(a,'cancel',{order_id})).status,'CANCELLED');
});
test('expiry, second approval, simulator and late cancellation',async t=>{
  const {user,call,add,tick}=fixture(t);
  const a=await user({budget:3000});
  await add(a,6);
  const old=await call(a,'preview');
  tick(300000);
  await assert.rejects(call(a,'orders',old),/Expired/);
  const preview=await call(a,'preview');
  assert.equal((await call(a,'orders',{...preview,confirm_amount:2058})).confirm_again,true);
  await assert.rejects(call(a,'orders',preview),/exact amount/);
  const {id}=await call(a,'orders',{...preview,confirm_amount:2058});
  for(const status of ['PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED']){
    assert.equal((await call(a,'track',{order_id:id},'GET')).status,status);
    tick(30000);
  }
  await assert.rejects(call(a,'cancel',{order_id:id}),/Too late/);
});
test('signup, password verification, persistence, profile change and logout',async t=>{
  const temp=mkdtempSync(join(tmpdir(),'twiggy-'));
  const db=join(temp,'test.sqlite');
  let s=commerce(db,dir);
  t.after(()=>{s.close();rmSync(temp,{recursive:true,force:true})});
  const body={...profile,address:'Demo',email:'test@example.org',password:'test only 123'};
  const {token}=await s.call('POST','/api/signup',body);
  await s.call('PUT','/api/cart',{dish_id:'D0001',quantity:1},token);
  s.close();s=commerce(db,dir);
  await assert.rejects(s.call('POST','/api/login',{...body,password:'wrong password'}),/credentials/);
  const login=await s.call('POST','/api/login',body);
  assert.equal((await s.call('GET','/api/cart',{},login.token)).total,343);
  await s.call('PUT','/api/profile',{...body,diet:'jain'},token);
  assert.equal((await s.call('GET','/api/cart',{},token)).total,0);
  await s.call('POST','/api/logout',{},token);
  await assert.rejects(s.call('GET','/api/profile',{},token),/Sign in/);
});
test('HTTP eval bearer round trip',{skip:process.env.SKIP_HTTP==='1'},async t=>{
  const {service}=fixture(t);
  const app=server(service);
  await new Promise((resolve,reject)=>app.once('error',reject).listen(0,'127.0.0.1',resolve));
  t.after(()=>app.close());
  const base='http://127.0.0.1:'+app.address().port;
  const response=await fetch(base+'/api/eval/token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(profile)});
  assert.equal(response.status,200);
  const {token}=await response.json();
  assert.equal((await fetch(base+'/api/cart')).status,401);
  const cart=await fetch(base+'/api/cart',{headers:{Authorization:'Bearer '+token}});
  assert.equal((await cart.json()).total,0);
});
test('closed restaurant and Jain restrictions hold on direct cart writes',async t=>{
  const {user,add,call}=fixture(t);
  const a=await user({diet:'jain',budget:5000});
  await assert.rejects(add(a,1,'D0301'),/unavailable/);
  await assert.rejects(add(a),/Diet conflict/);
  assert.equal((await call(a,'cart',{},'GET')).total,0);
});
