import {useEffect,useRef,useState} from 'react';
import {ArrowUp, Sparkles, Check, X} from 'lucide-react';
type Trace={name:string;ok:boolean;ms:number};
type Message={query:string;answer:string;tools:Trace[];kind?:string};
export default function Chat({refresh,busy,setBusy,status}:{refresh:()=>Promise<void>;busy:boolean;setBusy:(b:boolean)=>void;status:string}){
 const [messages,setMessages]=useState<Message[]>([]);
 const [draft,setDraft]=useState('');
 const [allowModel,setAllowModel]=useState(false);
 const list=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(list.current)list.current.scrollTop=list.current.scrollHeight},[messages,status]);
 async function send(query:string){
   if(busy||!query.trim())return;
   setBusy(true);setDraft('');
   let next:Message={query,answer:'',tools:[]};
   setMessages(old=>[...old,next]);
   const update=(patch:Partial<Message>)=>{next={...next,...patch};const snapshot=next;setMessages(old=>[...old.slice(0,-1),snapshot])};
   try{
     const response=await fetch('/api/chat',{method:'POST',headers:{Authorization:'Bearer '+sessionStorage.getItem('twiggy'),'Content-Type':'application/json'},body:JSON.stringify({text:query,allow_model:allowModel})});
     if(!response.ok||!response.body)throw Error('Chat unavailable');
     const reader=response.body.pipeThrough(new TextDecoderStream()).getReader();
     let buffer='';
     while(true){
       const {done,value}=await reader.read();if(done)break;
       buffer+=value;const lines=buffer.split('\n');buffer=lines.pop()??'';
       for(const line of lines){
         const event=JSON.parse(line);
         if(event.tool)update({tools:[...next.tools,event.tool]});
         if(event.part)update({answer:next.answer+event.part});
         if(event.kind)update({kind:event.kind});
       }
     }
     await refresh();
   }catch{update({answer:'Connection interrupted. Review your cart and orders before retrying.',kind:'error'})}
   finally{setBusy(false)}
 }
 return <section className="rounded-3xl border bg-white overflow-hidden shadow-sm">
   <div className="p-6 bg-[#173F32] text-white">
     <p className="flex items-center gap-2 text-[#E6D6A9]"><Sparkles size={16}/> Genie</p>
     <h2 className="font-serif text-4xl mt-2">What are you craving?</h2>
   </div>
   <div className="max-h-[42vh] overflow-y-auto p-5 space-y-4" ref={list} aria-live="polite">
     {!messages.length&&<div className="flex gap-2 flex-wrap">{['Something spicy under ₹300','A light Jain lunch','Kuch teekha 350 ke andar'].map(q=><button key={q} disabled={busy} className="rounded-full border px-3 py-2 hover:bg-emerald-50 text-left" onClick={()=>send(q)}>{q}</button>)}</div>}
     {messages.map((m,i)=><div key={i} className="space-y-3">
       <p className="ml-auto w-fit max-w-[88%] bg-[#E8F1EC] text-[#163F31] rounded-2xl rounded-br-sm p-3">{m.query}</p>
       {!!m.tools.length&&<details className="text-xs text-stone-500"><summary className="cursor-pointer">{m.tools.length} tool calls · {m.tools.reduce((n,t)=>n+t.ms,0)} ms</summary>
       {m.tools.map((t,j)=><div className="flex items-center gap-2 my-2 font-mono" key={j}>{t.ok?<Check size={14}/>:<X size={14}/>} {t.name} · {t.ms} ms</div>)}</details>}
       <p className="leading-relaxed">{m.answer||'Checking…'}</p>
       {i===messages.length-1&&['preview','again'].includes(m.kind??'')&&<div className="flex gap-3"><button className="bg-[#1B4332] px-4 py-2 rounded-full text-white" disabled={busy} onClick={()=>send('yes')}>{m.kind==='again'?'Confirm again':'Yes, order'}</button><button disabled={busy} onClick={()=>send('no')}>No, stop</button></div>}
     </div>)}
     {status&&<p className="text-xs font-medium text-emerald-800">Latest order · {status.replaceAll('_',' ')}</p>}
   </div>
   <label className="block px-4 pb-3 text-xs text-stone-600">
     <input type="checkbox" checked={allowModel} onChange={event=>setAllowModel(event.target.checked)}/> Allow external AI keyword search for unmatched messages in this chat, if enabled. Use sample data only.
   </label>
   <form className="flex items-center gap-2 p-3 border-t" onSubmit={e=>{e.preventDefault();void send(draft)}}>
     <input maxLength={1000} aria-label="Message Genie" className="outline-none flex-1 min-w-0 p-2" placeholder="Ask Genie or edit your order…" value={draft} onChange={e=>setDraft(e.target.value)}/>
     <button aria-label="Send" className="rounded-full p-3 text-white bg-[#C85A2B] disabled:opacity-50" disabled={busy||!draft.trim()}><ArrowUp size={18}/></button>
   </form>
 </section>
}
