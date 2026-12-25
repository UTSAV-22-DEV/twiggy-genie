// Run with the official SDK installed; use the same client against localhost or a public URL.
import assert from 'node:assert/strict';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {server} from './server.mjs';
import {commerce} from './commerce.mjs';

let app,service;
try{
  let base=process.env.TWIGGY_URL;
  if(!base){
    service=commerce(':memory:',process.env.DATA_DIR||'data/raw/twiggy_genie_v1');
    app=server(service);
    await new Promise((resolve,reject)=>app.once('error',reject).listen(0,'127.0.0.1',resolve));
    base='http://127.0.0.1:'+app.address().port;
  }
  const res=await fetch(new URL('/api/eval/token',base),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({diet:'veg',allergens:['peanut'],city:'Bengaluru',budget:500})});
  assert.equal(res.status,200);
  const {token}=await res.json();
  const client=new Client({name:'twiggy-smoke',version:'1.0.0'});
  try{
    await client.connect(new StreamableHTTPClientTransport(new URL('/mcp',base),{requestInit:{headers:{Authorization:'Bearer '+token}}}));
    const {tools}=await client.listTools();
    assert.equal(tools.length,8);
    const call=(name,args={})=>client.callTool({name,arguments:args});
    const menu=await call('get_menu',{restaurant_id:'R001'});
    assert.ok(menu.structuredContent.dishes.some(d=>d.id==='D0001'));
    assert.equal((await call('add_to_cart',{dish_id:'D0010'})).isError,true);
    await call('add_to_cart',{dish_id:'D0001'});
    const {confirmation_id}= (await call('preview_order')).structuredContent;
    const placed=await call('place_order',{confirmation_id});
    assert.equal(placed.structuredContent.status,'PLACED');
    assert.equal((await call('place_order',{confirmation_id})).isError,true);
    assert.equal((await call('cancel_order',{order_id:placed.structuredContent.id})).structuredContent.status,'CANCELLED');
    console.log('Official MCP SDK client: listing, menu, allergy rejection, preview, order, replay rejection and cancellation passed');
  }finally{await client.close()}
}finally{
  if(app)await new Promise(resolve=>app.close(resolve));
  service?.close();
}
