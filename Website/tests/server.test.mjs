import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {setTimeout as delay} from 'node:timers/promises';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');

async function startServer(directory){
 const child=spawn(process.execPath,['server.mjs'],{
  cwd:root,
  env:{...process.env,PORT:'0',AQUAWATCH_DATA_DIR:directory,AQUAWATCH_TEST_MODE:'1'},
  stdio:['ignore','pipe','pipe'],windowsHide:true
 });
 let stderr='',output='';
 child.stderr.on('data',chunk=>{stderr+=chunk;});
 const exit=new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',(code,signal)=>resolve({code,signal}));});
 const ready=new Promise((resolve,reject)=>{
  const timeout=setTimeout(()=>reject(Error('Local server startup timed out. '+stderr)),10000);
  child.stdout.on('data',chunk=>{
   output+=chunk;
   for(const line of output.split(/\r?\n/)){
    try{const value=JSON.parse(line);if(value.app==='aquawatch-local'&&value.port>0){clearTimeout(timeout);resolve(value);return;}}catch{}
   }
  });
  child.once('error',error=>{clearTimeout(timeout);reject(error);});
  child.once('exit',()=>{clearTimeout(timeout);reject(Error('Local server exited before startup. '+stderr));});
 });
 try{
  const info=await ready;
  const origin=`http://127.0.0.1:${info.port}`;
  function request(route,method='GET',body,headers={}){
   const payload=body===undefined?undefined:typeof body==='string'?body:JSON.stringify(body);
   const requestHeaders={Host:`127.0.0.1:${info.port}`,...(method!=='GET'&&method!=='HEAD'?{Origin:origin}:{}),...(payload!==undefined?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(payload)}:{}),...headers};
   return new Promise((resolve,reject)=>{
    const req=http.request({hostname:'127.0.0.1',port:info.port,path:route,method,headers:requestHeaders,agent:false},res=>{
     const chunks=[];res.on('data',chunk=>chunks.push(chunk));res.once('error',reject);
     res.once('end',()=>{const text=Buffer.concat(chunks).toString('utf8');let json;try{json=JSON.parse(text);}catch{}resolve({status:res.statusCode,headers:res.headers,text,json});});
    });
    req.once('error',reject);req.setTimeout(5000,()=>req.destroy(Error('Local test request timed out.')));req.end(payload);
   });
  }
  async function stop(){
   if(child.exitCode!==null)return;
   const response=await request('/api/shutdown','POST',{});
   assert.equal(response.status,200);
   const result=await Promise.race([exit,delay(5000).then(()=>{throw Error('Local server did not stop.');})]);
   assert.equal(result.code,0,stderr);
  }
  return {child,info,origin,request,stop,exit};
 }catch(error){child.kill();await exit.catch(()=>{});throw error;}
}

test('local server preserves data and enforces local-only access',async t=>{
 const temp=await fs.mkdtemp(path.join(os.tmpdir(),'aquawatch-server-test-'));
 let app;
 let recipientId;
 const settings={name:'Integration test tank',location:'Local test only',low:20,high:90,cooldown:30};
 try{
  app=await startServer(temp);
  await t.test('serves an offline dashboard without sign-in and reports its local identity',async()=>{
   const health=await app.request('/api/health');assert.equal(health.status,200);assert.equal(health.json.app,'aquawatch-local');assert.equal(health.json.localOnly,true);
   assert.match(health.json.instance,/^[a-f0-9]{16}$/);
   const html=await app.request('/');assert.equal(html.status,200);assert.match(html.headers['content-type'],/text\/html/);assert.match(html.text,/AquaWatch/i);assert.doesNotMatch(html.text,/signin-with-chatgpt/);
   const state=await app.request('/api/state');assert.equal(state.status,200);assert.equal(state.json.isOwner,true);assert.equal(state.json.emailReady,false);assert.equal(state.json.latest,null);assert.deepEqual(state.json.recipients,[]);
  });
  await t.test('rejects foreign hosts, origins and cross-site requests',async()=>{
   assert.equal((await app.request('/api/state','GET',undefined,{Host:`attacker.example:${app.info.port}`})).status,403);
   assert.equal((await app.request('/api/state','GET',undefined,{Origin:'https://example.com'})).status,403);
   assert.equal((await app.request('/api/state','GET',undefined,{'Sec-Fetch-Site':'cross-site'})).status,403);
   assert.equal((await app.request('/api/settings','POST',settings,{Origin:''})).status,403);
   assert.equal((await app.request('/api/settings','POST',settings,{Origin:'null'})).status,403);
   assert.equal((await app.request('/api/health','GET',undefined,{Host:`localhost:${app.info.port}`})).status,200);
   assert.equal((await app.request('/api/state','OPTIONS')).status,405);
  });
  await t.test('never serves configuration, database or files outside the asset directory',async()=>{
   for(const route of ['/.env','/%2eenv','/data/aquawatch.sqlite','/server.mjs','/../server.mjs','/%2e%2e%2fserver.mjs','/%5c..%5cserver.mjs']){
    assert.equal((await app.request(route)).status,404,route);
   }
  });
  await t.test('validates settings and JSON before saving',async()=>{
   assert.equal((await app.request('/api/settings','POST',{...settings,low:95,high:20})).status,400);
   assert.equal((await app.request('/api/settings','POST','not-json')).status,400);
   assert.equal((await app.request('/api/settings','POST',null)).status,400);
   assert.equal((await app.request('/api/settings','POST',{})).status,400);
   assert.equal((await app.request('/api/settings','POST','x'.repeat(9000))).status,413);
   assert.equal((await app.request('/api/settings','POST',settings)).status,200);
   assert.equal((await app.request('/api/state')).json.settings.name,settings.name);
  });
  await t.test('creates, deduplicates and enables/disables email recipients without sending',async()=>{
   const person={name:'Integration test person',email:'aquawatch-test@example.com',role:'Test only'};
   assert.equal((await app.request('/api/recipients','POST',{...person,email:'invalid'})).status,400);
   assert.equal((await app.request('/api/recipients','POST',person)).status,200);
   assert.equal((await app.request('/api/recipients','POST',{...person,email:person.email.toUpperCase()})).status,409);
   let people=(await app.request('/api/state')).json.recipients;assert.equal(people.length,1);recipientId=people[0].id;
   assert.equal((await app.request('/api/recipients/'+recipientId,'PATCH',{enabled:false})).status,200);
   people=(await app.request('/api/state')).json.recipients;assert.equal(people[0].enabled,0);
   assert.equal((await app.request('/api/recipients/'+recipientId,'PATCH',{enabled:true})).status,200);
   assert.equal((await app.request('/api/test-email','POST',{id:recipientId})).status,409);
  });
  await t.test('records zero correctly and separates invalid and disconnected readings',async()=>{
   assert.equal((await app.request('/api/readings','POST',{quality:'valid',distance:30,percent:101})).status,400);
   assert.equal((await app.request('/api/readings','POST',{quality:'valid',distance:0,percent:0})).status,400);
   const low=await app.request('/api/readings','POST',{quality:'valid',distance:30,percent:0});assert.equal(low.status,200);assert.equal(low.json.status,'low');
   let state=(await app.request('/api/state')).json;assert.equal(state.latest.percent,0);assert.equal(state.latest.quality,'valid');assert.equal(state.events[0].kind,'low');assert.equal(state.events[0].email_status,'not_configured');assert.equal(state.events[0].recipient_count,0);
   await delay(900);
   assert.equal((await app.request('/api/readings','POST',{quality:'invalid'})).status,200);
   state=(await app.request('/api/state')).json;assert.equal(state.latest.percent,null);assert.equal(state.latest.distance,null);assert.equal(state.latest.quality,'invalid');assert.equal(state.events[0].kind,'sensor_error');
   assert.equal((await app.request('/api/readings','POST',{quality:'disconnected'})).status,200);
   state=(await app.request('/api/state')).json;assert.equal(state.latest.quality,'disconnected');assert.equal(state.latest.percent,null);assert.equal(state.events[0].kind,'offline');
   const csv=await app.request('/api/export');assert.equal(csv.status,200);assert.match(csv.headers['content-type'],/text\/csv/);assert.match(csv.text,/timestamp_utc,distance_cm,water_percent,quality/);assert.match(csv.text,/,30,0,valid/);assert.match(csv.text,/,disconnected/);
  });
  await t.test('persists settings, recipients and measurements after shutdown and restart',async()=>{
   const instance=(await app.request('/api/health')).json.instance;
   await app.stop();
   app=await startServer(temp);
   const health=(await app.request('/api/health')).json;assert.equal(health.instance,instance);
   const state=(await app.request('/api/state')).json;
   assert.equal(state.settings.name,settings.name);assert.equal(state.settings.location,settings.location);assert.equal(state.recipients.length,1);assert.equal(state.recipients[0].id,recipientId);assert.equal(state.latest.quality,'disconnected');assert.equal(state.events.length,3);assert.ok(state.history.length>0);
   assert.equal((await app.request('/api/recipients/'+recipientId,'DELETE')).status,200);
   assert.deepEqual((await app.request('/api/state')).json.recipients,[]);
   assert.ok((await fs.stat(path.join(temp,'aquawatch.sqlite'))).size>0);
  });
 }finally{
  if(app&&app.child.exitCode===null){try{await app.stop();}catch{app.child.kill();await app.exit.catch(()=>{});}}
  // Only this mkdtemp-created, verified test directory is disposable.
  const resolved=path.resolve(temp),base=path.resolve(os.tmpdir())+path.sep;
  assert.ok(resolved.startsWith(base)&&path.basename(resolved).startsWith('aquawatch-server-test-'));
  await fs.rm(resolved,{recursive:true,force:true});
 }
});
