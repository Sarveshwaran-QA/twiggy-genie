import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { readFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
await import('./build.mjs');
const {default:worker}=await import('../dist/server/index.js');
const db=new DatabaseSync(process.env.DATABASE_PATH||'twiggy.sqlite');
db.exec(await readFile(new URL('../drizzle/0000_schema.sql',import.meta.url),'utf8'));
const env={...process.env,DB:{prepare(sql){let params=[];return {bind(...values){params=values;return this;},async first(){return db.prepare(sql).get(...params)??null;},async run(){let r=db.prepare(sql).run(...params);return {meta:{changes:Number(r.changes)}};}};}}};
const server=http.createServer(async(req,res)=>{
 try{
  const origin='http://'+(req.headers.host||'localhost:3000');
  const request=new Request(origin+req.url,{method:req.method,headers:req.headers,body:['GET','HEAD'].includes(req.method)?undefined:Readable.toWeb(req),duplex:'half'});
  const result=await worker.fetch(request,env,{});
  res.writeHead(result.status,Object.fromEntries(result.headers));
  if(result.body) Readable.fromWeb(result.body).pipe(res); else res.end();
 }catch(e){console.error(e);res.writeHead(500);res.end('Internal error');}
});
server.listen(Number(process.env.PORT||3000),'0.0.0.0',()=>console.log('Genie listening on port '+(process.env.PORT||3000)));
