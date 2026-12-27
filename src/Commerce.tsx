import Chat from './Chat';
import { useEffect, useState } from 'react';
import { ShoppingBag, Leaf, ArrowRight } from 'lucide-react';

const cities=['Bengaluru','Mumbai','Pune','Hyderabad','Chennai','Delhi'];
const diets=['veg','jain','eggetarian','nonveg'];
const allergens=['peanut','tree_nut','soy','dairy','egg','gluten','shellfish'];
const initial={city:cities[0],diet:diets[0],address:'',allergens:[] as string[],budget:500};
type Dish={id:string;name:string;price:number;eta:number;spice_level:number;veg_type:string;allergens:string[]};
type Restaurant={id:string;name:string;rating:number;cuisine:string;dishes:Dish[]};
type Cart={items:(Dish & {quantity:number})[];total:number;eta:number};
type Order=Cart & {id:string;status:string};
type Preview=Cart & {confirmation_id:string;confirm_again?:boolean};
const input='border border-stone-300 rounded-xl p-2 w-full bg-white';
const primary='bg-[#1B4332] text-white rounded-xl py-2 px-4 disabled:opacity-50 cursor-pointer';
const panel='rounded-2xl bg-white p-5 border border-stone-200 space-y-3';

async function api<T>(path:string,body?:object,method=body?'POST':'GET'):Promise<T>{
  const response=await fetch('/api/'+path,{method,headers:{
    'Content-Type':'application/json',Authorization:'Bearer '+(sessionStorage.getItem('twiggy')??'')
  },body:body?JSON.stringify(body):undefined});
  if(response.status===401 && sessionStorage.getItem('twiggy')){
    sessionStorage.removeItem('twiggy');
    location.reload();
  }
  if(!response.headers.get('Content-Type')?.includes('application/json'))throw Error('Start the commerce server with npm start.');
  const data=await response.json();
  if(!response.ok)throw Error(data.error);
  return data;
}
export default function Commerce(){
  const [signed,setSigned]=useState(Boolean(sessionStorage.getItem('twiggy')));
  const [edit,setEdit]=useState(false);
  const [register,setRegister]=useState(true);
  const [profile,setProfile]=useState(initial);
  const [restaurants,setRestaurants]=useState<Restaurant[]>([]);
  const [orders,setOrders]=useState<Order[]>([]);
  const [cart,setCart]=useState<Cart>({items:[],total:0,eta:0});
  const [preview,setPreview]=useState<Preview|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [mcpOpen,setMcpOpen]=useState(false);
  const [mcpNames,setMcpNames]=useState<string[]>([]);
  const [copied,setCopied]=useState(false);
  async function discoverMcp(){
    const response=await fetch('/mcp',{method:'POST',headers:{
      'Content-Type':'application/json',Accept:'application/json, text/event-stream',Authorization:'Bearer '+sessionStorage.getItem('twiggy')
    },body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list'})});
    const data=await response.json();
    if(!response.ok||data.error)throw Error('MCP connection failed');
    setMcpNames(data.result.tools.map((t:{name:string})=>t.name));
  }
  async function act(fn:()=>Promise<void>){
    setBusy(true);setError('');
    try{await fn()}catch(e){setError(e instanceof Error?e.message:'Request failed')}
    finally{setBusy(false)}
  }
  async function refresh(){
    const [p,r,c,o]=await Promise.all([api<typeof initial>('profile'),api<Restaurant[]>('restaurants'),api<Cart>('cart'),api<Order[]>('orders')]);
    setProfile(p);setRestaurants(r);setCart(c);setOrders(o);setPreview(null);
  }
  useEffect(()=>{
    if(!signed)return;
    void act(refresh);
    const controller=new AbortController();
    let timer:number|undefined;
    async function subscribe(){
      const r=await fetch('/api/order-events',{headers:{Authorization:'Bearer '+sessionStorage.getItem('twiggy')},signal:controller.signal});
      if(!r.ok||!r.body)throw Error('No stream');
      const stream=r.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer='';
      while(true){
        const {done,value}=await stream.read();
        if(done)throw Error('Disconnected');
        buffer+=value;
        const events=buffer.split('\n\n');buffer=events.pop()??'';
        for(const event of events)if(event.startsWith('data: '))setOrders(JSON.parse(event.slice(6)));
      }
    }
    void subscribe().catch(()=>{
      if(!controller.signal.aborted)timer=window.setInterval(()=>void api<Order[]>('orders').then(setOrders).catch(()=>setError('Order sync failed')),5000);
    });
    return ()=>{controller.abort();window.clearInterval(timer)};
  },[signed]);
  function change(dish_id:string,quantity:number){
    void act(async()=>{setCart(await api<Cart>('cart',{dish_id,quantity},'PUT'));setPreview(null)});
  }
  const fields=(<>
    <label className="block">Delivery city<select className={input} value={profile.city} onChange={e=>setProfile({...profile,city:e.target.value})}>{cities.map(c=><option key={c}>{c}</option>)}</select></label>
    <label className="block">Delivery address<input required className={input} value={profile.address} onChange={e=>setProfile({...profile,address:e.target.value})}/></label>
    <label className="block">Diet<select className={input} value={profile.diet} onChange={e=>setProfile({...profile,diet:e.target.value})}>{diets.map(d=><option key={d}>{d}</option>)}</select></label>
    <label className="block">Budget (₹)<input required type="number" min={1} className={input} value={profile.budget||''} onChange={e=>setProfile({...profile,budget:Number(e.target.value)})}/></label>
    <fieldset className="flex gap-3 flex-wrap"><legend>Exclude allergens</legend>{allergens.map(a=><label key={a}><input type="checkbox" checked={profile.allergens.includes(a)} onChange={e=>setProfile({...profile,allergens:e.target.checked?[...profile.allergens,a]:profile.allergens.filter(x=>x!==a)})}/> {a.replace('_',' ')}</label>)}</fieldset>
  </>);
  return <div className="h-screen overflow-y-auto bg-[#FAF8F4] text-stone-900 text-sm">
    <header className="flex flex-wrap items-center justify-between gap-4 p-5 border-b border-stone-200">
      <h1 className="font-serif text-3xl text-[#1B4332]">Twiggy Genie</h1>
      {!signed&&<button className={primary} disabled={busy} onClick={()=>void act(async()=>{
        const {token}=await api<{token:string}>('eval/token',{...initial,address:'Demo address',allergens:['peanut']});
        sessionStorage.setItem('twiggy',token);setSigned(true)
      })}>Try as guest →</button>}
      {signed&&<><button onClick={()=>{setMcpOpen(!mcpOpen);setCopied(false)}}>MCP connection</button><button disabled={busy} onClick={()=>void act(async()=>{await refresh();setEdit(!edit)})}>{edit?'Back to menu':'Edit profile'}</button>
      <button onClick={()=>void act(async()=>{await api('logout',{});sessionStorage.removeItem('twiggy');location.reload()})}>Log out</button></>}
    </header>
    {signed&&mcpOpen&&<section className="max-w-3xl mx-auto my-4 rounded-2xl border border-stone-200 bg-white p-5 space-y-3">
      <h2 className="font-serif text-2xl">Connect an MCP client</h2>
      <p>Use Streamable HTTP and your bearer token. Keep the token private.</p>
      <code className="block break-all">{location.origin}/mcp</code>
      <button className={primary} onClick={()=>void act(async()=>{await navigator.clipboard.writeText(sessionStorage.getItem('twiggy')??'');setCopied(true)})}>{copied?'Copied':'Copy bearer token'}</button>
      <button className="ml-3 underline" onClick={()=>void act(discoverMcp)}>Discover live tools</button>
      {!!mcpNames.length&&<ul className="grid grid-cols-2 gap-2">{mcpNames.map(n=><li key={n} className="font-mono text-xs">{n}</li>)}</ul>}
    </section>}
    {error&&<div role="alert" className="sticky top-0 bg-red-100 p-3 text-center text-red-900">{error}</div>}
    {(!signed||edit)?<div className="max-w-5xl mx-auto my-8 grid md:grid-cols-2 items-center gap-8 px-5"><div className="rounded-[32px] bg-[#163F31] text-[#FAF8F4] p-8 md:p-12">
      <Leaf size={36} className="text-[#E9BA8B]"/>
      <h2 className="font-serif text-5xl md:text-7xl leading-none my-6">Dinner, in your own words.</h2>
      <p className="text-lg text-[#E6D6A9] leading-relaxed">“Something spicy under ₹300, vegetarian, no peanuts.”</p>
      <p className="mt-8 leading-relaxed">Explore 120 restaurants across six cities. Review every order before it goes through.</p>
    </div><form className={panel+' shadow-sm'} onSubmit={e=>{
      e.preventDefault();const body=Object.fromEntries(new FormData(e.currentTarget));
      void act(async()=>{
        if(edit){await api('profile',profile,'PUT');await refresh();setEdit(false)}
        else{const data=await api<{token:string}>(register?'signup':'login',{...profile,...body});sessionStorage.setItem('twiggy',data.token);setSigned(true)}
      });
    }}>
      <h2 className="text-3xl font-serif">{edit?'Your preferences':register?'Create your account':'Welcome back'}</h2>
      <p>Competition sandbox · simulated deliveries. Use a sample address.</p>
      {!edit&&<><input className={input} type="email" name="email" placeholder="Email" required/><input className={input} type="password" name="password" placeholder="Password · 10+ characters" minLength={10} required/></>}
      {(edit||register)&&fields}
      <button disabled={busy} className={primary}>{edit?'Save and clear cart':register?'Sign up':'Log in'}</button>
      {!edit&&<button className="ml-4 underline" type="button" onClick={()=>setRegister(!register)}>{register?'Log in instead':'Create account'}</button>}
    </form></div>:<main className="max-w-6xl mx-auto p-5 grid gap-5 md:grid-cols-[1fr_340px]">
      <section className="space-y-4 min-w-0">
        <Chat refresh={refresh} busy={busy} setBusy={setBusy} status={orders[0]?.status??''}/>
        <h2 className="font-serif text-3xl pt-4">Browse nearby</h2>
        <h2 className="font-serif text-xl">{profile.city} · {profile.diet} · ₹{profile.budget}</h2>
        <p>ETA uses the city centre. Allergen filters rely on catalogue labels.</p>
        <form className="flex gap-2" onSubmit={e=>{e.preventDefault();const q=new FormData(e.currentTarget).get('q');void act(async()=>setRestaurants(await api('restaurants?q='+encodeURIComponent(String(q)))))}}>
          <input className={input} name="q" placeholder="Dish, cuisine or restaurant"/><button className={primary} disabled={busy}>Search</button>
        </form>
        {!busy&&!restaurants.length&&<p>No matching dishes. Try another search.</p>}
        {restaurants.map(r=><details key={r.id} className={panel}>
          <summary className="cursor-pointer"><strong>{r.name}</strong> · {r.cuisine} · ★ {r.rating} · {r.dishes.length} dishes</summary>
          {r.dishes.map(d=><div className="flex gap-3 justify-between items-center border-t border-stone-100 pt-3" key={d.id}>
            <div>{d.veg_type==='veg'&&<Leaf className="inline text-green-700" size={14}/>} {d.name} · ₹{d.price}
              <p className="text-xs text-stone-600">{d.veg_type} · {d.eta} min · spice {d.spice_level}/5 · {d.allergens.join(', ')||'No listed allergens'}</p></div>
            <button className={primary} disabled={busy} onClick={()=>change(d.id,1+(cart.items.find(i=>i.id===d.id)?.quantity??0))}>Add</button>
          </div>)}
        </details>)}
      </section>
      <aside className="space-y-4 md:sticky md:top-6 self-start md:max-h-[90vh] md:overflow-auto">
        <div className={panel}><h2 className="text-xl font-serif"><ShoppingBag className="inline" size={18}/> Your cart</h2>
          {cart.items.map(i=><div key={i.id}>{i.name} · ₹{i.price*i.quantity}
            <div><button disabled={busy} className="p-2" onClick={()=>change(i.id,i.quantity-1)}>−</button>{i.quantity}<button disabled={busy} className="p-2" onClick={()=>change(i.id,i.quantity+1)}>+</button></div></div>)}
          <p>Total ₹{cart.total} {cart.total>0&&' · '+cart.eta+' min'}</p>
          {!preview?<button className={primary} disabled={busy||!cart.total} onClick={()=>void act(async()=>{const p=await api<Preview>('preview',{});setPreview(p);setCart(p)})}>Preview order <ArrowRight className="inline" size={16}/></button>:
          <><p>{preview.confirm_again?'Above ₹2,000. Confirm again.':'Review before ordering.'} Deliver to {profile.address}, {profile.city}</p>
          <button className={primary} disabled={busy} onClick={()=>void act(async()=>{
            const result=await api<{confirm_again?:boolean}>('orders',{confirmation_id:preview.confirmation_id,confirm_amount:preview.confirm_again?preview.total:undefined});
            if(result.confirm_again)setPreview({...preview,confirm_again:true});
            else{setPreview(null);await refresh()}
          })}>{preview.confirm_again?'Confirm again':'Yes, place order'} · ₹{preview.total}</button>
          <button className="ml-3" onClick={()=>setPreview(null)}>Back</button></>}
        </div>
        {orders.map(o=><div key={o.id} className={panel}><strong>{o.status.replaceAll('_',' ')} · ₹{o.total}</strong>
          <p>{o.items.map(i=>i.quantity+' × '+i.name).join(', ')}</p>
          {['PLACED','ACCEPTED'].includes(o.status)&&<button className="underline" disabled={busy} onClick={()=>void act(async()=>{await api('cancel',{order_id:o.id});await refresh()})}>Cancel order</button>}
        </div>)}
      </aside>
    </main>}
  </div>
}
