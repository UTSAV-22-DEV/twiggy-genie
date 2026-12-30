import {createHash,randomBytes} from 'node:crypto';
import {isIP} from 'node:net';

const digest=value=>createHash('sha256').update(value).digest('hex');
const minute=60000;
const day=1440*minute;

export function check(condition,message='Invalid request',status=400) {
  if(!condition) throw Object.assign(new Error(message),{status});
}

export function originAllowed(origin,env=process.env) {
  if(origin===undefined)return true; // CLI/SDK clients do not send Origin.
  const origins=[env.RENDER_EXTERNAL_URL,...(env.MCP_ALLOWED_ORIGINS||'').split(',')];
  if(env.NODE_ENV!=='production'&&!env.RENDER){
    origins.push(...['localhost','127.0.0.1'].flatMap(h=>[3000,5173].map(p=>'http://'+h+':'+p)));
  }
  try {
    const url=new URL(origin);
    return url.origin===origin && origins.some(o=>o?.trim()===origin) &&
      (url.protocol==='https:' || ['localhost','127.0.0.1'].includes(url.hostname)&&url.protocol==='http:');
  } catch {return false}
}

export function clientIP(req,env=process.env){
  // Only opt in when the configured number of trusted proxies is unavoidable.
  const hops=Number(env.TRUST_PROXY_HOPS||0);
  const chain=(req.headers['x-forwarded-for']||'').split(',');
  const address=Number.isSafeInteger(hops)&&hops>0?chain.at(-hops)?.trim():null;
  const ip=address&&isIP(address)?address:req.socket.remoteAddress;
  return isIP(ip)===6 ? new URL('http://['+ip+']/').hostname : ip;
}

const profile='city diet allergens budget lat lng address';
const routes=new Map(Object.entries({
  'GET /api/signup-challenge':'',
  'POST /api/signup':profile+' email password challenge website',
  'POST /api/login':'email password',
  'POST /api/eval/token':profile,
  'POST /api/logout':'',
  'DELETE /api/account':'confirm password',
  'GET /api/profile':'','PUT /api/profile':profile,
  'GET /api/cart':'','PUT /api/cart':'dish_id quantity replace_dish_id',
  'GET /api/menu':'restaurant_id',
  'GET /api/restaurants':'q cuisine veg min_rating min_spice max_spice max_eta max_price diet exclude_allergens limit offset',
  'POST /api/preview':'','POST /api/orders':'confirmation_id confirm_amount',
  'GET /api/orders':'limit offset','GET /api/order-events':'',
  'GET /api/track':'order_id','POST /api/cancel':'order_id',
  'POST /api/chat':'text allow_model'
}));
const bounds={min_rating:5,min_spice:5,max_spice:5,max_eta:1440,max_price:1000000,limit:50,offset:1000000};

export function validate(route,b){
  const fields=routes.get(route);
  check(fields!==undefined,'Missing route',404);
  check(b&&typeof b==='object'&&!Array.isArray(b));
  for(const [key,value] of Object.entries(b)){
    check(key && fields.split(' ').includes(key));
    if(Object.hasOwn(bounds,key)){
      check(typeof value==='string'&&value.length<=10&&
        (key==='min_rating'?/^\d+(\.\d+)?$/:/^\d+$/).test(value)&&
        Number(value)<=bounds[key]&&(key!=='limit'||Number(value)>0));
      b[key]=Number(value);
    }
    if(['order_id','confirmation_id','challenge'].includes(key))check(typeof value==='string'&&/^[a-f0-9]{64}$/.test(value));
    if(['dish_id','replace_dish_id'].includes(key))check(typeof value==='string'&&/^D\d{4}$/.test(value));
    if(key==='confirm_amount')check(Number.isSafeInteger(value)&&value>0&&value<=1000000);
    if(key==='allow_model')check(typeof value==='boolean');
    if(key==='password')check(typeof value==='string'&&value.length>=10&&value.length<=128);
    if(key==='email')check(typeof value==='string'&&value.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value));
  }
  if(route==='GET /api/restaurants'){
    check((b.q??'').length<=160&&(b.cuisine??'').length<=80);
    check(b.veg===undefined||['true','false'].includes(b.veg));
    check(b.diet===undefined||['veg','jain','nonveg','eggetarian'].includes(b.diet));
    check((b.min_spice??0)<=(b.max_spice??5));
    if(b.exclude_allergens!==undefined){
      b.exclude_allergens=b.exclude_allergens.split(',');
      check(b.exclude_allergens.length<=20&&b.exclude_allergens.every(a=>
        ['egg','dairy','soy','peanut','peanuts','tree_nut','tree_nuts','gluten','shellfish'].includes(a)));
    }
  }
  if(route==='POST /api/chat')check(typeof b.text==='string'&&b.text.trim()&&b.text.length<=1000,'Invalid message');
  if(route==='POST /api/signup')check((b.website===undefined||b.website==='')&&typeof b.challenge==='string'&&typeof b.email==='string'&&typeof b.password==='string');
  if(route==='POST /api/login')check(typeof b.email==='string'&&typeof b.password==='string');
  if(route==='DELETE /api/account')check(b.confirm==='DELETE','Deletion must be confirmed');
}

// A fixed window is shared by every process using the same database. Only
// digests of bucket keys are stored. A rejected request never runs commerce.
export function guard(db,now){
  async function spend(keys){
    const time=now();
    await db.transaction(async({run})=>{
      await run('DELETE FROM request_limits WHERE expires<=?',time);
      for(const [key,max,period=minute] of keys){
        const bucket=digest(key);
        const result=await run(`INSERT INTO request_limits(bucket,hits,expires) VALUES(?,1,?)
          ON CONFLICT(bucket) DO UPDATE SET hits=request_limits.hits+1
          WHERE request_limits.hits<?`,bucket,time+period,max);
        if(!result.changes)throw Object.assign(new Error('Try again later'),{status:429,retry:period/1000});
      }
    });
  }
  async function identity(token){
    const row=await db.transaction(({get})=>get('SELECT owner FROM sessions WHERE hash=? AND expires>?',digest(token||''),now()));
    check(row,'Sign in required',401);
    return row.owner;
  }
  async function admit(ip,path,b,token){
    const keys=[['ip:'+ip,360]];
    if(['/api/login','/api/signup'].includes(path)){
      keys.push(['auth:'+ip,20],['email:'+path+':'+b.email.toLowerCase(),6,10*minute]);
    }else if(path==='/api/eval/token')keys.push(['guest:'+ip,50],['guest-day:'+ip,500,day]);
    else if(path==='/api/signup-challenge')keys.push(['form:'+ip,30]);
    await spend(keys);
    if(['/api/login','/api/signup','/api/eval/token','/api/signup-challenge'].includes(path))return;
    const uid=await identity(token);
    const limits=[['user:'+uid,150]];
    if(path==='/api/chat')limits.push(['chat:'+uid,15],['chat-ip:'+ip,60]);
    if(path==='/api/account')limits.push(['delete:'+uid,5,10*minute]);
    if(path==='/api/order-events')limits.push(['stream:'+uid,8],['stream-ip:'+ip,40]);
    await spend(limits);
    return uid;
  }
  async function model(token,ip){
    const uid=await identity(token);
    await spend([['model:'+uid,10,day],['model-ip:'+ip,30,day],['model-global',200,day]]);
  }
  async function challenge(){
    const challenge=randomBytes(32).toString('hex');
    await db.transaction(async({run})=>{
      await run('DELETE FROM signup_forms WHERE expires<=?',now());
      await run('INSERT INTO signup_forms VALUES(?,?)',digest(challenge),now()+10*minute);
    });
    return {challenge};
  }
  async function verify(challenge){
    const result=await db.transaction(({run})=>run('DELETE FROM signup_forms WHERE id=? AND expires>? AND expires<=?',
      digest(challenge),now(),now()+10*minute-1200));
    check(result.changes,'Refresh the sign-up form and try again',400);
  }
  return {admit,model,challenge,verify};
}
