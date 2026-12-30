import { postgres } from './storage.mjs';
import { turn,forgetSessions } from './agent.mjs';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { commerce } from './commerce.mjs';
import { handleMcp } from './mcp.mjs';
import { check,originAllowed,validate,clientIP } from './guard.mjs';

async function input(req,url){
  if(req.method==='GET'){
    const params=Object.fromEntries(url.searchParams);
    check(Object.keys(params).length===url.searchParams.size,'Duplicate parameter');
    return params;
  }
  check(!url.search,'Unexpected query');
  check(/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type']||''),'Use application/json',415);
  const chunks=[];
  let size=0;
  for await(const chunk of req){
    size+=chunk.length;
    check(size<=16384,'Too large',413);
    chunks.push(chunk);
  }
  try{return JSON.parse(new TextDecoder('utf8',{fatal:true}).decode(Buffer.concat(chunks))||'{}')}
  catch{check(false,'Invalid JSON')}
}

function watchOrders(service,res,token,uid,streams){
  check((streams.get(uid)??0)<2,'Too many streams',429);
  check(!res.destroyed,'Disconnected',400);
  streams.set(uid,(streams.get(uid)??0)+1);
  let timer,previous='';
  const deadline=setTimeout(()=>res.end(),5*60000);
  res.once('close',()=>{
    clearTimeout(timer);
    clearTimeout(deadline);
    if(streams.get(uid)===1)streams.delete(uid);
    else streams.set(uid,streams.get(uid)-1);
  });
  res.setHeader('Content-Type','text/event-stream');
  res.setHeader('X-Accel-Buffering','no');
  async function update(){
    try{
      const rows=await service.call('GET','/api/orders',{},token);
      if(res.destroyed||res.writableEnded)return;
      const data=JSON.stringify(rows);
      const ok=res.write(data===previous?': ping\n\n':'data: '+data+'\n\n');
      previous=data;
      if(!ok)return res.end();
      const active=rows.some(o=>!['CANCELLED','DELIVERED'].includes(o.status));
      timer=setTimeout(update,active?5000:20000);
    }catch{res.end()}
  }
  void update();
}

export function server(service) {
  const streams=new Map();
  return createServer({requestTimeout:15000,headersTimeout:10000},async (req,res)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Type','application/json');
    let path;
    try {
      let url;
      try{url=new URL(req.url,'http://localhost')}catch{check(false,'Invalid URL')}
      path=url.pathname;
      if(req.method==='GET'&&path==='/health')return res.end('{"ok":true}');
      if(req.method==='GET' && (path==='/' || /^\/assets\/[\w.-]+\.(css|js)$/.test(path))) {
        const file=path==='/'?'/index.html':path;
        const bytes=await readFile('dist'+file).catch(()=>null);
        check(bytes,'Not found',404);
        res.setHeader('Content-Type',({'.js':'text/javascript','.css':'text/css','.html':'text/html'})[extname(file)]);
        return res.end(bytes);
      }
      check(originAllowed(req.headers.origin),'Origin not allowed',403);
      const route=req.method+' '+path;
      const body=await input(req,url);
      if(path!=='/mcp')validate(route,body);
      if(path==='/api/restaurants')body.limit??=50;
      const token=/^Bearer ([a-f0-9]{64})$/i.exec(req.headers.authorization??'')?.[1];
      const ip=clientIP(req);
      const uid=await service.protection.admit(ip,path,body,token);
      if(path==='/api/signup-challenge')return res.end(JSON.stringify(await service.protection.challenge()));
      if(path==='/api/signup')await service.protection.verify(body.challenge);
      if(path==='/api/order-events')return watchOrders(service,res,token,uid,streams);
      if(path==='/api/chat'){
        res.setHeader('Content-Type','application/x-ndjson');
        const send=value=>res.write(JSON.stringify(value)+'\n');
        try{
          const result=await turn(service,token,body.text,tool=>send({tool}),{allowModel:body.allow_model,ip});
          for(const part of result.message.match(/\S+\s*/g)??[]){
            if(res.destroyed)break;
            send({part});await new Promise(resolve=>setTimeout(resolve,18));
          }
          if(!res.destroyed)send({kind:result.kind});
        }catch{if(!res.destroyed)send({part:'Could not finish this turn. Check your cart before trying again.'})}
        return res.end();
      }
      if(path==='/mcp')return await handleMcp(service,req,res,body,token);
      const data=await service.call(req.method,path,body,token);
      if(path==='/api/logout')forgetSessions([createHash('sha256').update(token).digest('hex')]);
      if(path==='/api/account'){
        forgetSessions(data.revoked);
        console.info('account_deleted');
        return res.end('{"ok":true}');
      }
      res.end(JSON.stringify(data));
    } catch(e) {
      if(res.headersSent)return res.end();
      res.statusCode=e.status??500;
      if(e.status===429)res.setHeader('Retry-After',String(e.retry??60));
      if(e.status===401&&path==='/mcp')res.setHeader('WWW-Authenticate','Bearer');
      if(path==='/api/login'&&e.status===401)console.warn('login_failed');
      if(path==='/api/account'&&e.status===403)console.warn('account_verification_failed');
      if(!e.status)console.error('request_failed');
      res.end(JSON.stringify({error:e.status?e.message:'Server error'}));
    }
  });
}
if(import.meta.main) {
  try{
    process.umask(0o077);
    const database=process.env.DATABASE_URL ? await postgres(process.env.DATABASE_URL) : undefined;
    const service=commerce(database||process.env.DB_PATH||'twiggy.sqlite',process.env.DATA_DIR||'data/raw/twiggy_genie_v1');
    server(service).listen(Number(process.env.PORT||3000),process.env.HOST||'127.0.0.1',()=>console.log('Twiggy listening'));
  }catch{
    console.error('Startup failed. Check database settings and catalogue availability.');
    process.exit(1);
  }
}
