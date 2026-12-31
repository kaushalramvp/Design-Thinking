import {spawn} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.dirname(fileURLToPath(import.meta.url));
const url='http://localhost:8765/';
const api='http://127.0.0.1:8765';
const args=process.argv.slice(2),action=args[0]||'start';
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function health(){
 try {const r=await fetch(api+'/api/health',{signal:AbortSignal.timeout(1200)});if(!r.ok)return {other:true};const j=await r.json();return j.app==='aquawatch-local'?j:{other:true};}
 catch(e){if(e.name==='SyntaxError')return {other:true};return null;}
}
async function openBrowser(){
 if(args.includes('--no-open'))return;
 const script=String.raw`$target='http://localhost:8765/'; $x86=[Environment]::GetEnvironmentVariable('ProgramFiles(x86)'); $apps=@("$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "$x86\Google\Chrome\Application\chrome.exe", "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe", "$x86\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe"); $chosen=$apps | Where-Object {Test-Path -LiteralPath $_} | Select-Object -First 1; if ($chosen) {Start-Process -FilePath $chosen -ArgumentList $target} else {Start-Process $target}`;
 await new Promise((resolve,reject)=>{const child=spawn('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{windowsHide:true,stdio:'ignore'});child.once('error',reject);child.once('exit',code=>code===0?resolve():reject(Error('Open '+url+' in Chrome or Edge.')));});
}
try {
 let current=await health();
 if(current?.other)throw Error('Port 8765 is being used by another application. AquaWatch did not close or change it.');
 if(action==='stop'){
  if(!current){console.log('AquaWatch is already stopped.');process.exit(0);}
  const r=await fetch(api+'/api/shutdown',{method:'POST',headers:{Origin:api,'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(5000)});
  if(!r.ok)throw Error('Could not stop AquaWatch. Close its server window if you started it manually.');
  console.log('AquaWatch stopped. Your saved readings are kept.');
 } else if(action==='start'){
  if(!current){
   if(!fs.existsSync(path.join(root,'dist','index.html')))throw Error('The dashboard files are missing. Keep the complete AquaWatch folder together.');
   fs.mkdirSync(path.join(root,'data'),{recursive:true});
   const logfile=path.join(root,'data','server.log');
   if(fs.existsSync(logfile)&&fs.statSync(logfile).size>2_000_000)fs.renameSync(logfile,path.join(root,'data','previous-server.log'));
   const fd=fs.openSync(logfile,'a');
   const child=spawn(process.execPath,[path.join(root,'server.mjs')],{cwd:root,detached:true,windowsHide:true,stdio:['ignore',fd,fd],env:{...process.env,PORT:'8765'}});
   child.unref();fs.closeSync(fd);
   for(let i=0;i<40;i++){await pause(250);current=await health();if(current&&!current.other)break;}
   if(!current||current.other)throw Error('AquaWatch could not start. Details are in data/server.log.');
  }
  await openBrowser();
  console.log('AquaWatch is running on this laptop at '+url);
  console.log('Use Stop AquaWatch.cmd to stop it.');
 } else throw Error('Use start or stop.');
} catch(error){console.error(error.message);process.exitCode=1;}
