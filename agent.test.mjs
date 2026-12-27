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
