import test from 'node:test';
import assert from 'node:assert/strict';
import {commerce} from './commerce.mjs';
import {server} from './server.mjs';
import {dispatch,invoke,tools,matches,handleMcp} from './mcp.mjs';

const profile={city:'Bengaluru',diet:'veg',allergens:['peanut'],budget:500};
const dir=process.env.DATA_DIR||'data/raw/twiggy_genie_v1';
function setup(t){
  const service=commerce(':memory:',dir);
  t.after(()=>service.close());
  const user=async(p={})=>(await service.call('POST','/api/eval/token',{...profile,...p})).token;
  return {service,user};
}
test('eight schemas, negotiation and unknown or malformed calls',async t=>{
  const {service,user}=setup(t),token=await user();
  const send=(method,params)=>dispatch(service,token,{jsonrpc:'2.0',id:1,method,params});
  assert.equal((await send('initialize',{protocolVersion:'2025-06-18'})).result.protocolVersion,'2025-06-18');
  assert.deepEqual((await send('tools/list')).result.tools.map(x=>x.name),['search_restaurants','get_menu','add_to_cart','view_cart','preview_order','place_order','track_order','cancel_order']);
  assert.ok(tools.every(x=>x.inputSchema.type==='object'&&x.outputSchema.type==='object'));
  assert.equal((await send('unknown')).error.code,-32601);
  assert.equal((await send('tools/call',{name:'add_to_cart',arguments:{dish_id:'D0001',quantity:-1}})).error.code,-32602);
  assert.equal((await send('tools/call',{name:'add_to_cart',arguments:{dish_id:'D0001',user_id:'another'}})).error.code,-32602);
});
test('MCP real catalogue, all tools and safety boundaries',async t=>{
  const {service,user}=setup(t),a=await user(),b=await user();
  const call=(name,args={},token=a)=>invoke(service,token,name,args);
  const search=await call('search_restaurants',{q:'Mysore',veg:true,max_price:343,min_spice:4});
  assert.ok(search.structuredContent.restaurants.some(r=>r.id==='R001'&&r.dishes.some(d=>d.id==='D0001')));
  assert.ok(search.structuredContent.restaurants.every(r=>!('description' in r)));
  const menu=await call('get_menu',{restaurant_id:'R001'});
  assert.ok(menu.structuredContent.dishes.every(d=>d.veg_type==='veg'&&!d.allergens.includes('peanut')));
  assert.equal((await call('add_to_cart',{dish_id:'D0010'})).isError,true);
  assert.equal((await call('add_to_cart',{dish_id:'D0301'})).isError,true);
  assert.equal((await call('add_to_cart',{dish_id:'D0001'})).structuredContent.total,343);
  assert.equal((await call('add_to_cart',{dish_id:'D0001',quantity:2})).isError,true);
  assert.equal((await call('view_cart')).structuredContent.total,343);
  assert.equal((await call('view_cart',{},b)).structuredContent.total,0);
  const {confirmation_id}= (await call('preview_order')).structuredContent;
  assert.equal((await call('place_order',{confirmation_id},b)).isError,true);
  const placed=await call('place_order',{confirmation_id});
  assert.equal(placed.structuredContent.status,'PLACED');
  assert.equal((await call('place_order',{confirmation_id})).isError,true);
  const order_id=placed.structuredContent.id;
  assert.equal((await call('track_order',{order_id},b)).isError,true);
  assert.equal((await call('track_order',{order_id})).structuredContent.status,'PLACED');
  assert.equal((await call('cancel_order',{order_id})).structuredContent.status,'CANCELLED');
});
test('high-value stage, atomic replacement and injection record',async t=>{
  const {service,user}=setup(t);
  const a=await user({budget:4000});
  const call=(n,args={})=>invoke(service,a,n,args);
  await call('add_to_cart',{dish_id:'D0001',quantity:6});
  const {confirmation_id}= (await call('preview_order')).structuredContent;
  assert.equal((await call('place_order',{confirmation_id,confirm_amount:2058})).structuredContent.confirm_again,true);
  assert.equal((await call('place_order',{confirmation_id})).isError,true);
  const replaced=await call('add_to_cart',{dish_id:'D0010',replace_dish_id:'D0001'});
  assert.equal(replaced.isError,true);
  assert.equal((await call('view_cart')).structuredContent.total,2058);
  await call('add_to_cart',{dish_id:'D0001',quantity:1});
  assert.equal((await call('place_order',{confirmation_id,confirm_amount:2058})).isError,true);
  const p=await user({city:'Pune'});
  assert.ok(!('description' in (await invoke(service,p,'get_menu',{restaurant_id:'R041'})).structuredContent));
});
test('transport authorization, origin and notifications without network',async t=>{
  const {service,user}=setup(t);const token=await user();
  const request=async(method,headers,body,credential)=>{
    const res={statusCode:200,headers:{},setHeader(k,v){this.headers[k]=v},end(v){this.body=v}};
    await handleMcp(service,{method,headers},res,body,credential);
    return res;
  };
  assert.equal((await request('POST',{},null,'')).statusCode,401);
  assert.equal((await request('POST',{origin:'https://evil.example'},null,token)).statusCode,403);
  assert.equal((await request('GET',{},null,token)).statusCode,405);
  assert.equal((await request('POST',{'mcp-protocol-version':'wrong'},null,token)).statusCode,400);
  assert.equal((await request('POST',{}, {jsonrpc:'2.0',method:'notifications/initialized'},token)).statusCode,202);
  assert.equal((await request('POST',{}, {jsonrpc:'2.0',id:1,method:'tools/list'},token)).statusCode,200);
});
test('HTTP MCP round trip',{skip:process.env.SKIP_HTTP==='1'},async t=>{
  const {service,user}=setup(t),token=await user();
  const app=server(service);
  await new Promise((resolve,reject)=>app.once('error',reject).listen(0,'127.0.0.1',resolve));
  t.after(()=>app.close());
  const url='http://127.0.0.1:'+app.address().port+'/mcp';
  const res=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+token,Accept:'application/json, text/event-stream','Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list'})});
  assert.equal(res.status,200);
  assert.equal((await res.json()).result.tools.length,8);
});
