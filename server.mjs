import {postgres} from "./storage.mjs";
import { turn } from './agent.mjs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { commerce } from './commerce.mjs';
import { handleMcp } from './mcp.mjs';

export function server(service) {
  const limits=new Map();
  return createServer(async (req,res)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Type','application/json');
    try {
      const url=new URL(req.url,'http://localhost');
      const path=url.pathname;
      if(path==='/health')return res.end('{"ok":true}');
      if(req.method==='GET' && (path==='/' || /^\/assets\/[\w.-]+\.(css|js)$/.test(path))) {
        const file=path==='/'?'/index.html':path;
        const bytes=await readFile('dist'+file);
        res.setHeader('Content-Type',({'.js':'text/javascript','.css':'text/css','.html':'text/html'})[extname(file)]);
        return res.end(bytes);
      }
      if(['/api/signup','/api/login','/api/eval/token'].includes(path)) {
        const now=Date.now(),ip=req.socket.remoteAddress;
        for(const [key,value] of limits)if(now>=value.until)limits.delete(key);
        const record=limits.get(ip)??{until:now+60000,count:0};
        limits.set(ip,record);
        if(++record.count>100){res.statusCode=429;return res.end('{"error":"Try again later"}')}
      }
      let body=Object.fromEntries(url.searchParams);
      if(req.method!=='GET') {
        let raw='';
        req.setEncoding('utf8');
        for await(const chunk of req) {
          raw+=chunk;
          if(raw.length>16384){res.statusCode=413;return res.end('{"error":"Too large"}')}
        }
        try{body=JSON.parse(raw||'{}')}catch{res.statusCode=400;return res.end('{"error":"Invalid JSON"}')}
      }
      const token=/^Bearer ([a-f0-9]{64})$/i.exec(req.headers.authorization??'')?.[1];
      if(path==='/api/order-events' && req.method==='GET'){
        const read=()=>service.call('GET','/api/orders',{},token);
        const initial=await read();
        res.setHeader('Content-Type','text/event-stream');
        res.setHeader('X-Accel-Buffering','no');
        let previous='';
        function push(rows){
          const data=JSON.stringify(rows);
          if(data!==previous){res.write('data: '+data+'\n\n');previous=data}
        }
        push(initial);
        const timer=setInterval(()=>read().then(push).catch(()=>res.end()),2000);
        const heartbeat=setInterval(()=>res.write(': ping\n\n'),15000);
        res.on('close',()=>{clearInterval(timer);clearInterval(heartbeat)});
        return;
      }
      if(path==='/api/chat' && req.method==='POST'){
        await service.call('GET','/api/profile',{},token);
        if(typeof body?.text!=='string'||!body.text.trim()||body.text.length>1000){res.statusCode=400;return res.end('{"error":"Invalid message"}')}
        res.setHeader('Content-Type','application/x-ndjson');
        const send=value=>res.write(JSON.stringify(value)+'\n');
        try{
          const result=await turn(service,token,body.text,tool=>send({tool}));
          for(const part of result.message.match(/\S+\s*/g)??[]){
            send({part});await new Promise(resolve=>setTimeout(resolve,18));
          }
          send({kind:result.kind});
        }catch{send({part:'Could not finish this turn. Check your cart before trying again.'})}
        return res.end();
      }
      if(path==='/mcp')return await handleMcp(service,req,res,body,token);
      res.end(JSON.stringify(await service.call(req.method,path,body,token)));
    } catch(e) {
      res.statusCode=e.status??500;
      res.end(JSON.stringify({error:e.status?e.message:'Server error'}));
    }
  });
}
if(import.meta.main) {
  const database=process.env.DATABASE_URL ? await postgres(process.env.DATABASE_URL) : undefined;
  const service=commerce(database||process.env.DB_PATH||'twiggy.sqlite',process.env.DATA_DIR||'data/raw/twiggy_genie_v1');
  server(service).listen(Number(process.env.PORT||3000),process.env.HOST||'127.0.0.1',()=>console.log('Twiggy listening'));
}
