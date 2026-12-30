import {guard} from './guard.mjs';
import {sqlite} from './storage.mjs';
import { readFileSync } from 'node:fs';
import { randomBytes, createHash, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const id = () => randomBytes(32).toString('hex');
const digest = value => createHash('sha256').update(value).digest('hex');
const derive = (password, salt) => promisify(scrypt)(password, salt, 64,
  { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });
const cities = new Map(Object.entries({
  Bengaluru:[12.9716,77.5946], Mumbai:[19.076,72.8777], Delhi:[28.6139,77.209],
  Hyderabad:[17.385,78.4867], Pune:[18.5204,73.8567], Chennai:[13.0827,80.2707]
}));
function requireThat(ok, message, status = 400) {
  if (!ok) throw Object.assign(new Error(message), {status});
}
function profile(input) {
  const {diet, allergens, budget, address = '', lat, lng} = input;
  const city = input.city === 'Delhi NCR' ? 'Delhi' : input.city;
  requireThat(cities.has(city) && ['veg','nonveg','jain','eggetarian'].includes(diet), 'Invalid city or diet');
  requireThat(Number.isSafeInteger(budget) && budget > 0 && budget <= 1000000, 'Invalid budget');
  requireThat(typeof address === 'string' && address.length <= 300, 'Invalid address');
  requireThat(Array.isArray(allergens) && allergens.length <= 20, 'Invalid allergens');
  const normalized = allergens.map(a => a === 'peanuts' ? 'peanut' : a === 'tree_nuts' ? 'tree_nut' : a);
  requireThat(normalized.every(a => ['egg','dairy','soy','peanut','tree_nut','gluten','shellfish'].includes(a)), 'Unsupported allergen');
  if (lat !== undefined || lng !== undefined) {
    requireThat(Number.isFinite(lat) && Math.abs(lat)<=90 && Number.isFinite(lng) && Math.abs(lng)<=180,'Invalid coordinates');
  }
  return {diet, allergens:[...new Set(normalized)], budget, city, address:address.trim(), lat, lng};
}
export function restriction(p,d) {
  if (d.allergens.some(a=>p.allergens.includes(a)) || (d.veg_type==='egg' && p.allergens.includes('egg'))) return 'Allergen conflict';
  if (p.diet==='nonveg' || (p.diet==='eggetarian' && d.veg_type!=='nonveg')) return;
  if (d.veg_type!=='veg' || (p.diet==='jain' && !d.jain_friendly)) return 'Diet conflict';
}
function travel(p,r) {
  const [lat,lng] = p.lat===undefined ? cities.get(p.city) : [p.lat,p.lng];
  const rad = Math.PI/180;
  const a = Math.sin((lat-r.lat)*rad/2)**2 + Math.cos(lat*rad)*Math.cos(r.lat*rad)*Math.sin((lng-r.lng)*rad/2)**2;
  return Math.ceil(2*6371*Math.asin(Math.min(1,Math.sqrt(a))) * 60/22);
}
export function commerce(file,dir,now=Date.now) {
  const db = typeof file==='string' ? sqlite(file) : file;
  const protection=guard(db,now);
  const read=name=>JSON.parse(readFileSync(dir+'/'+name+'.json','utf8'));
  const restaurants = new Map(read('restaurants').map(({id,name,city,cuisine,lat,lng,rating,open_hours,is_open,price_band})=>
    [id,{id,name,city,cuisine,lat,lng,rating,open_hours,is_open,price_band}]));
  const dishes = new Map(read('dishes').map(({id,restaurant_id,name,veg_type,jain_friendly,spice_level,allergens,price,prep_minutes,rating})=>
    [id,{id,restaurant_id,name,veg_type,jain_friendly,spice_level,allergens,price,prep_minutes,rating}]));
  requireThat(restaurants.size===120 && dishes.size===3000,'Incomplete catalogue');
  const statuses=['PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED'];
  const order=row=>({id:row.id,...JSON.parse(row.snapshot),placed:Number(row.placed),
    status:row.cancelled?'CANCELLED':statuses[Math.min(4,Math.floor((now()-row.placed)/30000))]});
  async function call(method,path,b={},token='') {
    return db.transaction(queries=>execute(queries,method,path,b,token));
  }
  async function execute({get,run,all,lock},method,path,b,token) {
    const route=method+' '+path;
    requireThat(b && typeof b==='object' && !Array.isArray(b),'Expected object');
    if (['POST /api/eval/token','POST /api/signup','POST /api/login'].includes(route)) {
      const evaluation=path==='/api/eval/token';
      let owner=id(),email=null,salt=null,hash=null;
      if (!evaluation) {
        requireThat(typeof b.email==='string' && b.email.length<=254 && /^\S+@\S+\.\S+$/.test(b.email),'Invalid email');
        requireThat(typeof b.password==='string' && b.password.length>=10 && b.password.length<=128,'Use 10–128 password characters');
        email=b.email.trim().toLowerCase();
        const old=await get('SELECT * FROM users WHERE email=?',email);
        salt=old?.salt??id();
        hash=await derive(b.password,salt);
        if(path==='/api/login') {
          requireThat(old && timingSafeEqual(hash,old.hash),'Invalid credentials',401);
          owner=old.id;
        }
      }
      if(path!=='/api/login') {
        const p=profile(b);
        requireThat(evaluation || p.address,'Address required');
        const result=await run('INSERT INTO users VALUES(?,?,?,?,?) ON CONFLICT(email) DO NOTHING',owner,email,salt,hash,JSON.stringify(p));
        requireThat(result.changes,'Email already registered',409);
      }
      if(evaluation){
        // Only guests issued under this policy are eligible. Existing accounts are untouched.
        const expired=await all('SELECT owner FROM guest_expiry WHERE expires<=? ORDER BY expires LIMIT 25',now());
        for(const {owner:guest} of expired){
          await clearOwner(guest);
          await run('DELETE FROM users WHERE id=? AND email IS NULL',guest);
        }
        await run('INSERT INTO guest_expiry VALUES(?,?)',owner,now()+86400000);
      }
      if(!evaluation)await run('DELETE FROM sessions WHERE owner=? AND expires<=?',owner,now());
      const fresh=id();
      await run('INSERT INTO sessions VALUES(?,?,?)',digest(fresh),owner,now()+86400000);
      return {token:fresh};
    }
    const user=await get('SELECT users.* FROM sessions JOIN users ON users.id=sessions.owner WHERE sessions.hash=? AND expires>?'+lock,digest(token),now());
    requireThat(user,'Sign in required',401);
    const uid=user.id,p=JSON.parse(user.profile);
    async function clearOwner(owner){
      await run('DELETE FROM previews WHERE owner=?',owner);
      await run('DELETE FROM carts WHERE owner=?',owner);
      await run('DELETE FROM orders WHERE owner=?',owner);
      await run('DELETE FROM sessions WHERE owner=?',owner);
    }
    const cart=await get('SELECT * FROM carts WHERE owner=?',uid)??{version:0,lines:'[]'};
    const lines=JSON.parse(cart.lines);
    async function save(items) {
      await run('INSERT INTO carts VALUES(?,?,?) ON CONFLICT(owner) DO UPDATE SET lines=excluded.lines,version=excluded.version',uid,JSON.stringify(items),cart.version+1);
      await run('DELETE FROM previews WHERE owner=?',uid);
    }
    function quote(items) {
      const rows=items.map(({dish_id,quantity})=>{
        const d=dishes.get(dish_id),r=restaurants.get(d.restaurant_id);
        requireThat(r.is_open && r.city===p.city,'Restaurant unavailable',409);
        const reason=restriction(p,d);
        requireThat(!reason,reason,409);
        return {...d,quantity,eta:d.prep_minutes+travel(p,r)};
      });
      const total=rows.reduce((n,d)=>n+d.price*d.quantity,0);
      requireThat(total<=p.budget,'Over budget. Change your profile budget first.',409);
      return {items:rows,total,eta:Math.max(0,...rows.map(d=>d.eta))};
    }
    switch(route) {
      case 'DELETE /api/account': {
        requireThat(b.confirm==='DELETE','Deletion must be confirmed');
        if(user.hash){
          requireThat(typeof b.password==='string'&&b.password.length>=10&&b.password.length<=128&&
            timingSafeEqual(await derive(b.password,user.salt),user.hash),'Invalid password',403);
        }
        const sessions=await all('SELECT hash FROM sessions WHERE owner=?',uid);
        await clearOwner(uid);
        await run('DELETE FROM users WHERE id=?',uid);
        return {revoked:sessions.map(s=>s.hash)};
      }
      case 'POST /api/logout':
        await run('DELETE FROM sessions WHERE hash=?',digest(token));return {ok:true};
      case 'GET /api/profile': return p;
      case 'PUT /api/profile': {
        const next=profile(b);
        requireThat(next.address,'Address required');
        await run('UPDATE users SET profile=? WHERE id=?',JSON.stringify(next),uid);
        await save([]); return next;
      }
      case 'GET /api/restaurants':
      case 'GET /api/menu': {
        const menu=path==='/api/menu';
        if(menu) requireThat(restaurants.has(b.restaurant_id),'Unknown restaurant',404);
        const results=[];
        for(const r of restaurants.values()) {
          if(r.city!==p.city || (menu && r.id!==b.restaurant_id))continue;
          if(!menu && (!r.is_open || (b.cuisine && r.cuisine.toLowerCase()!==b.cuisine.toLowerCase()) || r.rating<Number(b.min_rating??0))) continue;
          const minutes=travel(p,r);
          const options=[];
          for(const d of dishes.values()) {
            if(d.restaurant_id!==r.id || restriction(p,d)) continue;
            if(b.diet && restriction({...p,diet:b.diet},d))continue;
            if(Array.isArray(b.exclude_allergens) && restriction({...p,diet:'nonveg',allergens:b.exclude_allergens.map(a=>a==='peanuts'?'peanut':a==='tree_nuts'?'tree_nut':a)},d))continue;
            const eta=minutes+d.prep_minutes;
            if(!menu && (d.price>Math.min(p.budget,Number(b.max_price??Infinity)) || eta>Number(b.max_eta??Infinity) ||
              (b.veg==='true' && d.veg_type!=='veg') || d.spice_level<Number(b.min_spice??0) || d.spice_level>Number(b.max_spice??5) ||
              ![r.name,r.cuisine,d.name].join(' ').toLowerCase().includes((b.q??'').toLowerCase())))continue;
            options.push({...d,eta});
          }
          if(options.length || menu)results.push({...r,dishes:options});
        }
        if(menu)requireThat(results.length,'Restaurant outside delivery city',404);
        const start=b.offset??0;
        return menu?results[0]:results.slice(start,start+(b.limit??120));
      }
      case 'GET /api/cart':return quote(lines);
      case 'PUT /api/cart': {
        const {dish_id,quantity}=b;
        const dish=dishes.get(dish_id);
        requireThat(dish && Number.isInteger(quantity) && quantity>=0 && quantity<=99,'Invalid dish or quantity');
        if(b.replace_dish_id!==undefined)requireThat(lines.some(l=>l.dish_id===b.replace_dish_id),'No dish to replace',409);
        const updated=lines.filter(l=>l.dish_id!==dish_id && l.dish_id!==b.replace_dish_id);
        if(quantity) {
          requireThat(updated.every(l=>dishes.get(l.dish_id).restaurant_id===dish.restaurant_id),'Clear cart before switching restaurants',409);
          updated.push({dish_id,quantity});
        }
        const result=quote(updated);
        await save(updated);return result;
      }
      case 'POST /api/preview': {
        requireThat(lines.length,'Empty cart');
        const result=quote(lines),confirmation_id=id(),expires=now()+300000;
        await run('DELETE FROM previews WHERE owner=?',uid);
        await run('INSERT INTO previews VALUES(?,?,?,?,0)',digest(confirmation_id),uid,cart.version,expires);
        return {...result,confirmation_id,expires};
      }
      case 'POST /api/orders': {
        requireThat(typeof b.confirmation_id==='string','Missing confirmation');
        const key=digest(b.confirmation_id);
        const preview=await get('SELECT * FROM previews WHERE hash=? AND owner=? AND version=? AND expires>?',key,uid,cart.version,now());
        requireThat(preview && lines.length,'Expired or invalid preview',409);
        const result=quote(lines);
        if(result.total>2000 && !preview.stage) {
          await run('UPDATE previews SET stage=1 WHERE hash=?',key);
          return {confirm_again:true,total:result.total};
        }
        if(result.total>2000)requireThat(b.confirm_amount===result.total,'Confirm the exact amount');
        const oid=id();
        requireThat((await run('DELETE FROM previews WHERE hash=? AND owner=?',key,uid)).changes,'Already used',409);
        await run('INSERT INTO orders(id,owner,snapshot,placed) VALUES(?,?,?,?)',oid,uid,JSON.stringify({...result,address:p.address,city:p.city}),now());
        await save([]);
        return order(await get('SELECT * FROM orders WHERE owner=? AND id=?',uid,oid));
      }
      case 'GET /api/orders': {
        const rows=await all('SELECT * FROM orders WHERE owner=? ORDER BY placed DESC,id DESC LIMIT ? OFFSET ?',uid,b.limit??50,b.offset??0);
        return rows.map(row=>{const {address,...summary}=order(row);return summary});
      }
      case 'GET /internal/usual': {
        // Kept internal so paging the history cannot change repeat-order semantics.
        const rows=await all('SELECT snapshot FROM orders WHERE owner=? AND cancelled=0 AND '+(lock?"snapshot::jsonb->>'city'":"json_extract(snapshot,'$.city')")+'=? ORDER BY placed DESC,id DESC LIMIT 1',uid,p.city);
        return rows[0] && JSON.parse(rows[0].snapshot);
      }
      case 'POST /api/cancel':
      case 'GET /api/track': {
        requireThat(typeof b.order_id==='string','Missing order ID');
        const row=await get('SELECT * FROM orders WHERE owner=? AND id=?',uid,b.order_id);
        requireThat(row,'Order not found',404);
        if(path==='/api/cancel') {
          requireThat(['PLACED','ACCEPTED'].includes(order(row).status),'Too late to cancel',409);
          await run('UPDATE orders SET cancelled=1 WHERE id=? AND owner=?',row.id,uid);
          row.cancelled=1;
        }
        return order(row);
      }
      default:requireThat(false,'Missing route',404);
    }
  }
  return {call,protection,close:()=>db.close()};
}
