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
      if(path==='/mcp')return await handleMcp(service,req,res,body,token);
      res.end(JSON.stringify(await service.call(req.method,path,body,token)));
    } catch(e) {
      res.statusCode=e.status??500;
      res.end(JSON.stringify({error:e.status?e.message:'Server error'}));
    }
  });
}
if(import.meta.main) {
  const service=commerce(process.env.DB_PATH||'twiggy.sqlite',process.env.DATA_DIR||'data/raw/twiggy_genie_v1');
  server(service).listen(Number(process.env.PORT||3000),process.env.HOST||'127.0.0.1',()=>console.log('Twiggy listening'));
}
