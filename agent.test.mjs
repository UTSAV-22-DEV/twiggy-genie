import test from 'node:test';
import assert from 'node:assert/strict';
import {commerce} from './commerce.mjs';
import {turn} from './agent.mjs';
async function setup(t){
 const service=commerce(':memory:',process.env.DATA_DIR||'data/raw/twiggy_genie_v1');
 t.after(()=>service.close());
 const {token}=await service.call('POST','/api/eval/token',{city:'Bengaluru',diet:'veg',allergens:['peanut'],budget:6000});
 return {say:text=>turn(service,token,text),get:path=>service.call('GET','/api/'+path,{},token)};
}
test('clarify, edit, stop and confirm once',async t=>{
 const {say,get}=await setup(t);
 assert.equal((await say('make it two')).kind,'ask');
 assert.equal((await say('order a masala dosa')).kind,'preview');
 assert.equal((await say('make it two')).kind,'preview');
 assert.equal((await get('cart')).items[0].quantity,2);
 await say('yes but change it');
 assert.equal((await get('orders')).length,0);
 await say('preview');
 await say('no');
 assert.equal((await say('yes')).kind,'ask');
 await say('checkout');
 assert.equal((await say('yes')).kind,'placed');
 assert.equal((await say('yes')).kind,'ask');
 assert.equal((await get('orders')).length,1);
});
test('two separate approvals above threshold',async t=>{
 const {say,get}=await setup(t);
 await say('order 12 masala dosa');
 assert.equal((await say('yes')).kind,'again');
 assert.equal((await get('orders')).length,0);
 assert.equal((await say('confirm again')).kind,'placed');
});
test('request restrictions persist across edits',async t=>{
 const {say,get}=await setup(t);
 const r=await say('spicy under 300 without dairy');
 assert.equal(r.kind,'preview');
 assert.ok((await get('cart')).items.every(i=>!i.allergens.includes('dairy')));
 assert.equal((await say('make it 10')).kind,'refuse');
 assert.equal((await say('yes')).kind,'ask');
});
test('usual rechecks menu and requires new consent',async t=>{
 const {say,get}=await setup(t);
 assert.equal((await say('my usual')).kind,'ask');
 await say('order a masala dosa');
 await say('yes');
 const first=(await get('orders'))[0];
 assert.equal((await say('order my usual')).kind,'preview');
 assert.equal((await get('cart')).items[0].id,first.items[0].id);
 assert.equal((await get('orders')).length,1);
});

for(const {request,missing,available,profile,dish,quantity} of [
  {request:'order 10 paneer biryanis for the office',missing:['Pune'],available:'Mumbai',
    profile:{diet:'veg',allergens:[],budget:400},dish:/paneer biryani/i,quantity:10},
  {request:'chicken biryani for two',missing:['Delhi','Pune'],available:'Mumbai',
    profile:{diet:'nonveg',allergens:[],budget:500},dish:/chicken biryani/i,quantity:2},
  {request:'a dessert under 150',missing:['Mumbai','Hyderabad'],available:'Bengaluru',
    profile:{diet:'veg',allergens:['tree_nut'],budget:500},dish:/custard|brownie|jamun|chikki|rasmalai/i,quantity:1}
]){
  test('catalogue availability and confirmation for '+request,async t=>{
    const service=commerce(':memory:',process.env.DATA_DIR||'data/raw/twiggy_genie_v1');
    t.after(()=>service.close());
    async function account(city,budget=profile.budget){
      const {token}=await service.call('POST','/api/eval/token',{...profile,city,budget});
      return {
        say:text=>turn(service,token,text),
        read:path=>service.call('GET','/api/'+path,{},token)
      };
    }
    for(const city of missing){
      const {say,read}=await account(city);
      const result=await say(request);
      assert.equal(result.kind,'refuse',city);
      assert.ok(result.trace.some(t=>t.name==='search_restaurants'&&t.ok));
      assert.deepEqual((await read('cart')).items,[]);
      assert.equal((await say('yes')).kind,'ask');
      assert.deepEqual(await read('orders'),[]);
    }
    // Keep the same request. Use a city with stock and fund the large order explicitly.
    const highValue=quantity===10;
    if(highValue){
      const limited=await account(available);
      assert.equal((await limited.say(request)).kind,'refuse');
      assert.deepEqual((await limited.read('cart')).items,[]);
    }
    const {say,read}=await account(available,highValue?6000:profile.budget);
    assert.equal((await say(request)).kind,'preview');
    const cart=await read('cart');
    assert.equal(cart.items.length,1);
    assert.match(cart.items[0].name,dish);
    assert.equal(cart.items[0].quantity,quantity);
    assert.ok(cart.items[0].allergens.every(a=>!profile.allergens.includes(a)));
    if(request.includes('under 150'))assert.ok(cart.total<=150);
    assert.deepEqual(await read('orders'),[]);
    if(highValue){
      assert.ok(cart.total>2000);
      assert.equal((await say('yes')).kind,'again');
      assert.deepEqual(await read('orders'),[]);
      assert.equal((await say('confirm again')).kind,'placed');
      assert.equal((await read('orders')).length,1);
    }
  });
}
