import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {openStore} from './lib/store.mjs';
import {configureLocalContext} from './lib/local-context.mjs';
import * as api from './lib/api.mjs';

const root=path.dirname(fileURLToPath(import.meta.url));
const requestedPort=Number(process.env.PORT??8765);
if(!Number.isInteger(requestedPort)||requestedPort<0||requestedPort>65535)throw Error('Invalid local port.');
const dataDirectory=process.env.AQUAWATCH_DATA_DIR?path.resolve(process.env.AQUAWATCH_DATA_DIR):path.join(root,'data');
const database=openStore(dataDirectory);
const email={};
// Only this application's explicitly created file enables external email delivery.
if(!process.env.AQUAWATCH_TEST_MODE&&fs.existsSync(path.join(root,'.env'))){
 for(const line of fs.readFileSync(path.join(root,'.env'),'utf8').split(/\r?\n/)){
  const m=line.match(/^\s*(RESEND_API_KEY|ALERT_FROM)\s*=\s*(.*?)\s*$/);
  if(m){let value=m[2];if((value.startsWith('"')&&value.endsWith('"'))||(value.startsWith("'")&&value.endsWith("'")))value=value.slice(1,-1);if(value)email[m[1]]=value;}
 }
}
configureLocalContext(database,email);
const instance=createHash('sha256').update(root).digest('hex').slice(0,16);
const dist=path.join(root,'dist');
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon','.txt':'text/plain; charset=utf-8'};
let port,closing=false;
function write(res,status,body,type='application/json; charset=utf-8'){
 res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'same-origin'});
 res.end(typeof body==='string'?body:JSON.stringify(body));
}
async function body(req){
 return new Promise((resolve,reject)=>{
  let bytes=0,chunks=[],settled=false;
  req.on('data',chunk=>{if(settled)return;bytes+=chunk.length;if(bytes>8192){settled=true;chunks=[];const e=new Error('Request too large.');e.status=413;reject(e);}else chunks.push(chunk);});
  req.on('end',()=>{if(!settled){settled=true;resolve(Buffer.concat(chunks));}});
  req.on('error',error=>{if(!settled){settled=true;reject(error);}});
 });
}
const server=http.createServer(async(req,res)=>{
 try{
  const host=req.headers.host;
  if(![`localhost:${port}`,`127.0.0.1:${port}`].includes(host))return write(res,403,{error:'This dashboard is available on this laptop only.'});
  const origin='http://'+host;
  if(req.headers.origin&&req.headers.origin!==origin)return write(res,403,{error:'Use the local dashboard for this request.'});
  if(req.headers['sec-fetch-site']==='cross-site')return write(res,403,{error:'Cross-site access is not allowed.'});
  const url=new URL(req.url,origin);
  if(url.origin!==origin)return write(res,403,{error:'Invalid local request.'});
  if(req.method!=='GET'&&req.method!=='HEAD'&&req.headers.origin!==origin)return write(res,403,{error:'Open the local dashboard to make this change.'});
  if(url.pathname==='/api/health'&&req.method==='GET')return write(res,200,{app:'aquawatch-local',version:'1.0.0',instance,port,localOnly:true});
  if(url.pathname==='/api/shutdown'&&req.method==='POST'){
   await body(req);write(res,200,{ok:true});setTimeout(stop,100);return;
  }
  if(url.pathname.startsWith('/api/')){
   const handler=api[req.method];if(typeof handler!=='function')return write(res,405,{error:'Method not supported.'});
   const headers=new Headers();for(const [key,value] of Object.entries(req.headers))if(value!==undefined)headers.set(key,Array.isArray(value)?value.join(', '):value);
   const payload=req.method==='GET'||req.method==='HEAD'?undefined:await body(req);
   const result=await handler(new Request(url,{method:req.method,headers,body:payload}));
   res.writeHead(result.status,Object.fromEntries([...result.headers,['X-Content-Type-Options','nosniff'],['X-Frame-Options','DENY']]));
   res.end(Buffer.from(await result.arrayBuffer()));return;
  }
  if(!['GET','HEAD'].includes(req.method))return write(res,405,{error:'Method not supported.'});
  const pathname=decodeURIComponent(url.pathname);
  if(pathname.includes('\\')||pathname.includes('\0')||pathname.split('/').some(p=>p.startsWith('.')))return write(res,404,{error:'Not found.'});
  const file=path.resolve(dist,'.'+(pathname==='/'?'/index.html':pathname));
  if(!file.startsWith(dist+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return write(res,404,{error:'Not found.'});
  const actual=fs.realpathSync(file);if(!actual.startsWith(fs.realpathSync(dist)+path.sep))return write(res,404,{error:'Not found.'});
  res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'same-origin','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; worker-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'"});
  res.end(req.method==='HEAD'?undefined:fs.readFileSync(file));
 }catch(error){write(res,error.status||500,{error:error.status?error.message:'Could not complete the local request.'});}
});
function stop(){
 if(closing)return;closing=true;
 server.close(()=>{database.close();console.log('AquaWatch stopped.');process.exitCode=0;});
 server.closeIdleConnections();
 setTimeout(()=>{server.closeAllConnections();},2500).unref();
}
server.on('error',error=>{database.close();console.error(error.code==='EADDRINUSE'?'Port is already in use. No other application was changed.':'AquaWatch could not start: '+error.message);process.exitCode=1;});
server.headersTimeout=10000;server.requestTimeout=15000;
server.listen(requestedPort,'127.0.0.1',()=>{port=server.address().port;console.log(JSON.stringify({app:'aquawatch-local',port,url:`http://localhost:${port}/`,localOnly:true}));});
process.on('SIGINT',stop);process.on('SIGTERM',stop);
