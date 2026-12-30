import {invoke} from './mcp.mjs';
import {createHash} from 'node:crypto';

const sessions=new Map();
function expireSessions(){
  const now=Date.now();
  for(const [id,s] of sessions)if(!s.busy&&s.until<=now)sessions.delete(id);
}
setInterval(expireSessions,60000).unref();
const aliases={peanut:'peanut',nuts:'tree_nut',cashew:'tree_nut',almond:'tree_nut',dairy:'dairy',milk:'dairy',egg:'egg',gluten:'gluten',soy:'soy',shellfish:'shellfish'};
const numbers={one:1,two:2,three:3,four:4,do:2,ek:1};
const terms=/chicken biryani|paneer biryani|egg fried rice|prawn curry|masala dosa|pav bhaji|fried rice|butter chicken|chole bhature|gulab jamun|biryani|paneer|dosa|idli|salad|dessert|chinese|pizza|burger|thali|chicken|prawn|noodles|rice|fish|dal|brownie|khichdi|south indian|north indian|healthy|chaat|sambar|roll|paratha|mutton|vada|sushi/i;
const approval=/^(yes|confirm|go ahead|place it|haan|ha|yes please|confirm again)[.! ]*$/i;
const money=n=>'₹'+n;

// A model may narrow the search. It never receives checkout authority or credentials.
async function modelSearch(service,token,text,ip){
  if(!process.env.LLM_API_KEY || !process.env.LLM_MODEL)return '';
  const endpoint=new URL(process.env.LLM_URL||'https://api.openai.com/v1/chat/completions');
  if(endpoint.protocol!=='https:'||endpoint.username||endpoint.password||endpoint.search||endpoint.hash)return '';
  if(/@|https?:|\d[\d +-]{7,}|bearer |password|api.key|sk-|[a-f0-9]{32}/i.test(text))return '';
  await service.protection.model(token,ip);
  const response=await fetch(endpoint,{
    method:'POST',signal:AbortSignal.timeout(7000),redirect:'error',
    headers:{Authorization:'Bearer '+process.env.LLM_API_KEY,'Content-Type':'application/json'},
    body:JSON.stringify({model:process.env.LLM_MODEL,max_completion_tokens:128,messages:[{role:'system',content:'Extract the requested dish or cuisine in English. Use an empty query when ambiguous.'},{role:'user',content:text}],
      tools:[{type:'function',function:{name:'search_restaurants',description:'Suggest a dish keyword',parameters:{type:'object',properties:{q:{type:'string'}},required:['q']}}}],tool_choice:'required'})
  });
  if(!response.ok){await response.body?.cancel();return ''}
  const chunks=[];
  let size=0;
  for await(const chunk of response.body){
    size+=chunk.byteLength;
    if(size>16384)return '';
    chunks.push(chunk);
  }
  const f=JSON.parse(Buffer.concat(chunks).toString('utf8')).choices[0].message.tool_calls[0].function;
  const q=JSON.parse(f.arguments).q;
  return f.name==='search_restaurants'&&typeof q==='string'&&/^[a-zA-Z][a-zA-Z '&-]{0,79}$/.test(q)?q:'';
}

export function forgetSessions(hashes){
  for(const hash of hashes)sessions.delete(hash);
}

export async function turn(service,token,text,emit=()=>{},{allowModel=false,ip}={}){
  if(typeof text!=='string'||!text.trim()||text.length>1000)throw Error('Invalid message');
  const p=await service.call('GET','/api/profile',{},token);
  const key=createHash('sha256').update(token).digest('hex');
  const now=Date.now();
  if(sessions.get(key)?.until<=now&&!sessions.get(key)?.busy)sessions.delete(key);
  const s=sessions.get(key)??{filters:{},busy:false};
  if(s.busy)throw Object.assign(Error('A request is already running'),{status:409});
  s.busy=true;s.until=now+1800000;sessions.set(key,s);
  const trace=[];
  async function call(name,args={}){
    const start=performance.now();
    const result=await invoke(service,token,name,args);
    const event={name,ms:Math.round(performance.now()-start),ok:!result.isError};
    trace.push(event);emit(event);
    if(result.isError)throw Object.assign(Error(result.content[0].text),{blocked:true});
    return result.structuredContent;
  }
  const reply=(kind,message,extra={})=>({kind,message,trace,...extra});
  async function preview(){
    const cart=await call('preview_order');
    s.pending=cart;
    return reply('preview',cart.items.map(i=>i.quantity+' × '+i.name).join(', ')+' · '+money(cart.total)+' · '+cart.eta+' min. Deliver to '+(p.address||p.city)+'? Reply yes to order or no to stop.',{total:cart.total});
  }
  try{
    const q=text.trim().toLowerCase().replace(/biryanis/g,'biryani');
    if(approval.test(q)){
      const pending=s.pending;
      if(!pending)return reply('ask','There is no active preview. What would you like to order?');
      s.pending=null;
      const placed=await call('place_order',{confirmation_id:pending.confirmation_id,...(pending.again?{confirm_amount:pending.total}:{})});
      if(placed.confirm_again){
        s.pending={...pending,again:true};
        return reply('again','This is above ₹2,000. Confirm '+money(placed.total)+' a second time?');
      }
      s.filters={};s.order=placed.id;
      return reply('placed','Order placed · '+money(placed.total)+'. I’ll show updates here.',{order:placed.id});
    }
    s.pending=null;
    if(/^(no|stop|nope|cancel|nahi)[.! ]*$/.test(q))return reply('stop','Checkout stopped. Your cart is unchanged.');
    if(/^(track|status|where is)/.test(q)||/^cancel (my )?order[.! ]*$/.test(q)){
      const id=s.order??(await service.call('GET','/api/orders',{},token))[0]?.id;
      if(!id)return reply('ask','No orders yet. What would you like to eat?');
      const order=await call(q.startsWith('cancel')?'cancel_order':'track_order',{order_id:id});
      return reply('status','Order '+order.status.replaceAll('_',' ').toLowerCase()+'.');
    }
    const cart=await call('view_cart');
    if(/^(clear cart|start over|empty cart)$/.test(q)){
      for(const item of cart.items)await call('add_to_cart',{dish_id:item.id,quantity:0});
      s.filters={};return reply('clear','Cart cleared.');
    }
    const f={...s.filters,exclude_allergens:[...(s.filters.exclude_allergens??[])]};
    for(const [word,name] of Object.entries(aliases)){
      if(new RegExp('(?:no |without |avoid |allergic to |exclude |bina )'+word+'s?\\b|\\b'+word+'s?[ -]free').test(q))f.exclude_allergens.push(name);
    }
    f.exclude_allergens=[...new Set(f.exclude_allergens)];
    if(/\bjain\b/.test(q))f.diet='jain';
    else if(/\bveg(etarian)?\b|shakahari/.test(q)&&!/non[- ]?veg/.test(q))f.diet='veg';
    const cap=q.match(/(?:under|below|budget|within|up to)\s*₹?\s*(\d+)|₹?(\d+)\s*(?:ke andar|se kam)/);
    if(cap)f.max_price=Math.min(p.budget,Number(cap[1]||cap[2]));
    const eta=q.match(/(\d+)\s*min/);
    if(eta)f.max_eta=Math.min(1440,Number(eta[1]));
    if(/less spicy|mild|kam teekha|not spicy/.test(q)){delete f.min_spice;f.max_spice=2}
    else if(/spicy|teekh|tikha/.test(q)){delete f.max_spice;f.min_spice=4}
    s.filters=f;
    const excludes=[...p.allergens,...f.exclude_allergens];
    if((excludes.includes('shellfish')&&/prawn|shrimp|crab/.test(q))||(excludes.includes('egg')&&/egg fried|egg biryani/.test(q))||/vegan|sesame|mustard|lactose|allergic to (?!peanut|soy|dairy|milk|egg|gluten|shellfish|nuts)/.test(q))
      return reply('refuse','I can’t verify that request against the menu labels. I left your cart unchanged.');
    const qty=q.match(/(?:make (?:it|that)|for|order|add|want|^|quantity)\s*(one|two|three|four|do|ek|\d+)\b/)?.[1];
    const quantity=qty?Number(numbers[qty]??qty):1;
    if(quantity<1||quantity>99)return reply('ask','How many would you like, from 1 to 99?');
    const edit=/make (it|that)|quantity|swap|replace|less spicy|^remove/.test(q);
    const target=cart.items.length===1?cart.items[0]:cart.items.filter(i=>q.includes(i.name.toLowerCase().split(' ')[0]));
    const item=Array.isArray(target)?target.length===1?target[0]:null:target;
    if(edit&&!item)return reply('ask','Which dish should I change?');
    const limit=f.max_price??p.budget;
    const valid=d=>!d.allergens.some(a=>excludes.includes(a))&&!(d.veg_type==='egg'&&excludes.includes('egg'))&&(!f.diet||d.veg_type==='veg'&&(f.diet!=='jain'||d.jain_friendly))&&d.eta<=(f.max_eta??Infinity);
    if(cart.items.some(d=>!valid(d)&&!(edit&&d.id===item?.id)))return reply('refuse','An existing item conflicts with the new limits. Clear the cart first.');
    if(/^remove/.test(q)){
      await call('add_to_cart',{dish_id:item.id,quantity:0});return reply('edit','Removed '+item.name+'.');
    }
    if(/^(preview|checkout|show cart|view cart)/.test(q)){
      if(cart.total>limit)return reply('refuse','Your cart exceeds the requested budget.');
      return cart.items.length?await preview():reply('ask','Your cart is empty. What would you like?');
    }
    if(edit&&qty&&!/swap|replace|less spicy/.test(q)){
      if(!valid(item)||cart.total+(quantity-item.quantity)*item.price>limit)return reply('refuse','That edit exceeds your limits. Cart unchanged.');
      await call('add_to_cart',{dish_id:item.id,quantity});return await preview();
    }
    if(/^(?:order |get )?(?:my |the )?usual[.!? ]*$/.test(q)){
      if(cart.items.length)return reply('ask','Your cart has items. Would you like to clear it first?');
      const past=await service.call('GET','/internal/usual',{},token);
      if(!past)return reply('ask','No previous order here yet. What would you like?');
      if(past.items.length!==1)return reply('ask','Your last order had several dishes. Which one should I repeat?');
      const old=past.items[0];
      const menu=await call('get_menu',{restaurant_id:old.restaurant_id});
      const current=menu.dishes.find(d=>d.id===old.id);
      if(!menu.is_open||!current||!valid(current)||current.price*old.quantity>limit||
        current.spice_level<(f.min_spice??0)||current.spice_level>(f.max_spice??5))
        return reply('refuse','Your last dish is unavailable under your current preferences.');
      await call('add_to_cart',{dish_id:current.id,quantity:old.quantity});
      return await preview();
    }
    const swap=edit&&/swap|replace|less spicy/.test(q);
    if(swap&&q.includes('less spicy'))f.max_spice=Math.min(2,item.spice_level-1);
    if(f.max_spice<0)return reply('refuse','This dish is already at the lowest spice level.');
    let name=(swap?q.split(/ for | with /).at(-1):q).match(terms)?.[0]??'';
    if(swap&&/less spicy/.test(q)&&!q.includes(' with '))name='';
    const from=q.match(/\bfrom (.+?)(?:,|$)/)?.[1];
    if(from)name=from;
    if(!name&&!swap&&!/spicy|teekh|tikha|jain|lunch|dinner|breakfast|meal|vegetarian|food|under|light|kuch/.test(q)){
      if(allowModel&&ip&&!/something nice|surprise me/.test(q))name=await modelSearch(service,token,text,ip).catch(()=>'');
      if(!name)return reply('ask','What dish or cuisine are you in the mood for?');
    }
    const count=swap&&!qty?item.quantity:quantity;
    const other=cart.total-(swap?item.price*item.quantity:0);
    const {restaurants}=await call('search_restaurants',{...f,q:name,max_price:Math.max(0,Math.floor((limit-other)/count))});
    const choices=restaurants.flatMap(r=>r.dishes.map(d=>({...d,restaurant:r.name})))
      .filter(d=>valid(d)&&(!swap||d.id!==item.id)&&(!cart.items.length||d.restaurant_id===cart.items[0].restaurant_id)&&(!from||d.restaurant.toLowerCase()===from))
      .sort((a,b)=>a.eta-b.eta||a.price-b.price||b.rating-a.rating);
    const d=choices[0];
    if(!d)return reply('refuse','No matching option fits your current limits. Would you like to try another dish?');
    const amount=count+(cart.items.find(i=>i.id===d.id)?.quantity??0);
    if(amount>99)return reply('refuse','That quantity is too large.');
    await call('add_to_cart',{dish_id:d.id,quantity:amount,...(swap?{replace_dish_id:item.id}:{})});
    const result=await preview();
    result.message=d.restaurant+' · '+result.message;
    return result;
  }catch(e){
    if(e.blocked||e.code===-32602)return reply('refuse',e.message+'. Please review your cart.');
    throw e;
  }finally{s.busy=false}
}
