import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {postgres} from './storage.mjs';
import {commerce} from './commerce.mjs';

test('Postgres survives reconnect and only one checkout wins', {skip:!process.env.TEST_DATABASE_URL}, async t=>{
  const open=async()=>commerce(await postgres(process.env.TEST_DATABASE_URL),'data/raw/twiggy_genie_v1');
  let store=await open();
  t.after(()=>store.close());
  const account={email:randomUUID()+'@example.invalid',password:randomUUID(),diet:'veg',allergens:['peanut'],city:'Bengaluru',address:'Test',budget:500};
  const {token}=await store.call('POST','/api/signup',account);
  await store.call('PUT','/api/cart',{dish_id:'D0001',quantity:1},token);
  await store.close();
  store=await open();
  const login=await store.call('POST','/api/login',account);
  assert.equal((await store.call('GET','/api/cart',{},login.token)).total,343);
  const {confirmation_id}=await store.call('POST','/api/preview',{},token);
  const results=await Promise.allSettled([token,login.token].map(key=>store.call('POST','/api/orders',{confirmation_id},key)));
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(results.find(r=>r.status==='rejected').reason.status,409);
  assert.equal((await store.call('GET','/api/orders',{},token)).length,1);
});

test('Postgres enforces request quotas, repeat lookup and account removal', {skip:!process.env.TEST_DATABASE_URL},async t=>{
  const service=commerce(await postgres(process.env.TEST_DATABASE_URL),'data/raw/twiggy_genie_v1');
  t.after(()=>service.close());
  const {token}=await service.call('POST','/api/eval/token',{diet:'veg',allergens:[],city:'Bengaluru',budget:500});
  const ip=randomUUID();
  const {challenge}=await service.protection.challenge();
  assert.ok(challenge);
  await service.protection.admit(ip,'/api/cart',{},token);
  for(let i=0;i<10;i++)await service.protection.model(token,ip);
  await assert.rejects(service.protection.model(token,ip),{status:429});
  await service.call('PUT','/api/cart',{dish_id:'D0001',quantity:1},token);
  const {confirmation_id}=await service.call('POST','/api/preview',{},token);
  await service.call('POST','/api/orders',{confirmation_id},token);
  const usual=await service.call('GET','/internal/usual',{},token);
  assert.equal(usual.items[0].id,'D0001');
  await service.call('DELETE','/api/account',{confirm:'DELETE'},token);
  await assert.rejects(service.call('GET','/api/profile',{},token),{status:401});
});
