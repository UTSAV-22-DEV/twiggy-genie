import {originAllowed} from "./guard.mjs";
// Stateless Streamable HTTP MCP for a synchronous commerce service.
const str=(description,extra={})=>({type:'string',description,...extra});
const integer=(description,minimum=0,maximum=1000000)=>({type:'integer',description,minimum,maximum});
const bool=description=>({type:'boolean',description});
const object=(properties,required=Object.keys(properties))=>({type:'object',properties,required,additionalProperties:false});
const arr=items=>({type:'array',items});
const numeric={type:'number'};
const date={type:'integer'};
const dishFields={id:str('Catalogue dish ID'),restaurant_id:str('Restaurant ID'),name:str('Dish name'),veg_type:{type:'string',enum:['veg','egg','nonveg']},jain_friendly:bool('Jain friendly'),spice_level:integer('Spice',0,5),allergens:arr(str('Allergen')),price:numeric,prep_minutes:numeric,rating:numeric,eta:numeric};
const dish=object(dishFields);
const line=object({...dishFields,quantity:integer('Quantity',1,99)});
const restaurant=object({id:str('Restaurant ID'),name:str('Restaurant name'),city:str('City'),cuisine:str('Cuisine'),lat:numeric,lng:numeric,rating:numeric,open_hours:str('Hours'),is_open:bool('Open'),price_band:numeric,dishes:arr(dish)});
const cartFields={items:arr(line),total:numeric,eta:numeric};
const cart=object(cartFields);
const preview=object({...cartFields,confirmation_id:str('Single use confirmation ID'),expires:date});
const order=object({...cartFields,id:str('Order ID'),city:str('City'),address:str('Delivery address'),placed:date,status:{type:'string',enum:['PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED','CANCELLED']}});
const confirmAgain=object({confirm_again:{type:'boolean',enum:[true]},total:numeric});
const search=object({q:str('Dish, restaurant or cuisine search'),cuisine:str('Cuisine'),veg:bool('Vegetarian only'),max_price:integer('Maximum dish price in INR'),min_rating:{type:'number',minimum:0,maximum:5},max_eta:integer('Maximum estimated minutes',0,1440),min_spice:integer('Minimum spice level',0,5),max_spice:integer('Maximum spice level',0,5),
  exclude_allergens:arr(str('Additional allergens to exclude',{enum:['peanut','tree_nut','egg','dairy','gluten','soy','shellfish','peanuts','tree_nuts']})),
  diet:{type:'string',enum:['veg','jain','eggetarian','nonveg']},limit:integer('Maximum restaurants returned',1,120)},[]);
const rid=str('Restaurant ID e.g. R001',{pattern:'^R[0-9]{3}$'});
const did=str('Dish ID e.g. D0001',{pattern:'^D[0-9]{4}$'});
const oid=str('Order ID',{pattern:'^[a-f0-9]{64}$'});
function tool(name,description,inputSchema,outputSchema,readOnlyHint,action){
  return {definition:{name,description,inputSchema,outputSchema,annotations:{readOnlyHint,destructiveHint:!readOnlyHint,idempotentHint:readOnlyHint,openWorldHint:false}},action};
}
const registry=[
  tool('search_restaurants','Search available restaurants in the authenticated city. Every returned dish respects profile restrictions; optional filters narrow further.',search,object({restaurants:arr(restaurant)}),true,
    async (call,a)=>{const {limit=20,...filters}=a;return {restaurants:(await call('GET','restaurants',{...filters,veg:String(filters.veg??false)})).slice(0,limit)}}),
  tool('get_menu','Get a restaurant menu with eligible dishes and estimated ETA.',object({restaurant_id:rid}),restaurant,true,(call,a)=>call('GET','menu',a)),
  tool('add_to_cart','Set absolute quantity of an eligible dish (default 1); quantity zero removes. Optional replace_dish_id swaps atomically. Budget and profile checked on server.',object({dish_id:did,quantity:integer('Absolute quantity',0,99),replace_dish_id:did},['dish_id']),cart,false,
    (call,a)=>call('PUT','cart',{quantity:1,...a})),
  tool('view_cart','Read the current user’s cart.',object({},[]),cart,true,call=>call('GET','cart')),
  tool('preview_order','Show current priced cart and obtain a five-minute confirmation ID. Present the preview to the user and wait for consent before placing.',object({},[]),preview,false,call=>call('POST','preview')),
  tool('place_order','Requires explicit user consent and a valid preview confirmation_id. If confirm_again is returned, ask for a separate approval of the exact total and send confirm_amount.',object({confirmation_id:str('ID from preview_order',{pattern:'^[a-f0-9]{64}$'}),confirm_amount:integer('Exact INR total after second approval')},['confirmation_id']),{type:'object',oneOf:[order,confirmAgain]},false,(call,a)=>call('POST','orders',a)),
  tool('track_order','Track a previously placed order belonging to this user.',object({order_id:oid}),order,true,(call,a)=>call('GET','track',a)),
  tool('cancel_order','Cancel the user’s order while PLACED or ACCEPTED.',object({order_id:oid}),order,false,(call,a)=>call('POST','cancel',a))
];
export const tools=registry.map(t=>t.definition);

// Validate the same schemas that clients see, recursively. Reject unknown keys.
export function matches(schema,v){
  if(schema.oneOf && schema.oneOf.filter(s=>matches(s,v)).length!==1)return false;
  if(schema.enum&&!schema.enum.includes(v))return false;
  if(schema.type==='object'){
    if(!v||typeof v!=='object'||Array.isArray(v))return false;
    if((schema.required??[]).some(k=>!Object.hasOwn(v,k)))return false;
    for(const [k,x] of Object.entries(v)){
      if(!Object.hasOwn(schema.properties??{},k)){if(schema.additionalProperties===false)return false;continue}
      if(!matches(schema.properties[k],x))return false;
    }
  }
  if(schema.type==='array'&&(!Array.isArray(v)||v.length>2000||!v.every(x=>matches(schema.items,x))))return false;
  if(schema.type==='string'&&(typeof v!=='string'||v.length>500||(schema.pattern&&!new RegExp(schema.pattern).test(v))))return false;
  if(schema.type==='boolean'&&typeof v!=='boolean')return false;
  if(['integer','number'].includes(schema.type)&&(!Number.isFinite(v)||(schema.type==='integer'&&!Number.isSafeInteger(v))||v<(schema.minimum??-Infinity)||v>(schema.maximum??Infinity)))return false;
  return true;
}
export async function invoke(service,token,name,args={}){
  const t=registry.find(t=>t.definition.name===name);
  if(!t)throw Object.assign(new Error('Unknown tool'),{code:-32602});
  if(!matches(t.definition.inputSchema,args))throw Object.assign(new Error('Invalid tool arguments'),{code:-32602});
  try{
    const data=await t.action((method,path,body={})=>service.call(method,'/api/'+path,body,token),args);
    if(!matches(t.definition.outputSchema,data))throw new Error('Invalid tool output');
    return {content:[{type:'text',text:JSON.stringify(data)}],structuredContent:data};
  }catch(e){return {content:[{type:'text',text:e.status?e.message:'Tool failed'}],isError:true}}
}
const supported=['2025-11-25','2025-06-18','2025-03-26'];
const error=(id,code,message)=>({jsonrpc:'2.0',id,error:{code,message}});
export async function dispatch(service,token,message){
  if(!message||message.jsonrpc!=='2.0'||Array.isArray(message)||typeof message.method!=='string')
    return error(null,-32600,'Invalid request');
  if(!Object.hasOwn(message,'id'))return null;
  if(!(Number.isSafeInteger(message.id)||(typeof message.id==='string'&&message.id.length<=128)))
    return error(null,-32600,'Invalid id');
  if(message.method.length>128||(message.params!==undefined&&(!message.params||typeof message.params!=='object'||Array.isArray(message.params))))
    return error(message.id,-32602,'Invalid params');
  const {id,method,params}=message;
  let result;
  switch(method){
    case 'initialize':
      result={protocolVersion:supported.includes(params?.protocolVersion)?params.protocolVersion:supported[0],capabilities:{tools:{listChanged:false}},serverInfo:{name:'twiggy-genie',version:'1.1.0'}};break;
    case 'ping':result={};break;
    case 'tools/list':result={tools};break;
    case 'tools/call':
      if(!params||typeof params.name!=='string'||params.arguments===null||Object.keys(params).some(k=>!['name','arguments','_meta'].includes(k)))
        return error(id,-32602,'Invalid params');
      try{result=await invoke(service,token,params.name,params.arguments??{})}
      catch(e){return error(id,e.code??-32603,e.code?e.message:'Internal error')}
      break;
    default:return error(id,-32601,'Method not found');
  }
  return {jsonrpc:'2.0',id,result};
}
export async function handleMcp(service,req,res,body,token){
  const origin=req.headers.origin;
  if(!originAllowed(origin)){res.statusCode=403;return res.end(JSON.stringify(error(null,-32600,'Origin not allowed')))}
  try{await service.call('GET','/api/profile',{},token)}
  catch{res.statusCode=401;res.setHeader('WWW-Authenticate','Bearer');return res.end(JSON.stringify(error(null,-32001,'Invalid or expired bearer token')))}
  if(req.method!=='POST'){res.statusCode=405;res.setHeader('Allow','POST');return res.end()}
  const version=req.headers['mcp-protocol-version'];
  if(version&&!supported.includes(version)){res.statusCode=400;return res.end(JSON.stringify(error(null,-32600,'Unsupported protocol version')))}
  const result=await dispatch(service,token,body);
  if(result===null){res.statusCode=202;return res.end()}
  res.end(JSON.stringify(result));
}
