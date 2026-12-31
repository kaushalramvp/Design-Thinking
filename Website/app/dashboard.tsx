"use client";
import { useState, useEffect, useRef, useCallback } from "react";
import { Droplets, LayoutDashboard, Activity, Users, Settings, Plug, Unplug, Download, Plus, Bell, Info, MapPin, Clock, Usb, WifiOff, Check, CheckCircle2, X, Trash2, Mail, ShieldCheck, Waves, SlidersHorizontal, Menu, CircleHelp, RefreshCw, FlaskConical } from "lucide-react";
import { parseSerialLine, displayStatus } from "../lib/tank.mjs";

type SettingsData={name:string;location:string;low:number;high:number;cooldown:number};
type Reading={id?:string;distance:number|null;percent:number|null;quality:string;recorded_at:number};
type EventRow={id:string;kind:string;message:string;percent:number|null;email_status:string;recipient_count:number;created_at:number};
type Recipient={id:string;name:string;email:string;role:string;enabled:number};
type Data={settings:SettingsData;latest:Reading|null;history:{timestamp:number;percent:number}[];events:EventRow[];recipients:Recipient[];isOwner:boolean;emailReady:boolean;serverTime:number};
const initial:Data={settings:{name:"Overhead tank",location:"Apartment rooftop",low:20,high:90,cooldown:30},latest:null,history:[],events:[],recipients:[],isOwner:false,emailReady:false,serverTime:0};
const statusNames:Record<string,string>={waiting:"Awaiting readings",normal:"Normal level",low:"Low water",high:"Near full",offline:"Connection lost",sensor_error:"Sensor error",test:"Test notification"};
const deliveryNames:Record<string,string>={not_configured:"Email not configured",no_recipients:"No active recipients",pending:"Sending email",accepted:"Accepted by email service",failed:"Email failed",not_applicable:"Dashboard event"};
const fmtTime=(time:number)=>new Date(time).toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit"});
const fmtDate=(time:number)=>new Date(time).toLocaleString("en-IN",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"});
const ago=(time:number|null|undefined,now:number)=>!time?"No readings yet":Math.max(0,Math.floor((now-time)/1000))<60?Math.max(0,Math.floor((now-time)/1000))+"s ago":Math.floor((now-time)/60000)<60?Math.floor((now-time)/60000)+"m ago":fmtDate(time);
async function api(url:string,method="GET",payload?:unknown) {
 const response=await fetch("/api/"+url,{method,headers:payload?{"Content-Type":"application/json"}:undefined,body:payload?JSON.stringify(payload):undefined,cache:"no-store"});
 const value:any=await response.json();
 if(!response.ok) throw Error(value.error||"Something went wrong. Please try again.");
 return value;
}
function Pill({kind,children}:{kind:string;children:React.ReactNode}) { return <span className={"pill "+kind}><span className="status-dot"/>{children}</span>; }
function Modal({title,children,onClose}:{title:string;children:React.ReactNode;onClose:()=>void}) {
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{ref.current?.showModal();},[]);
 return <dialog ref={ref} className="modal" aria-label={title} onCancel={e=>{e.preventDefault();onClose();}}><div className="modal-head"><h2>{title}</h2><button className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={20}/></button></div>{children}</dialog>;
}
function TankGraphic({percent,status}:{percent:number|null;status:string}) {
 const p=percent??0,y=265-p*2.02, color=status==="low"?"#f59e42":status==="high"?"#6366f1":"#2588ed";
 return <svg className="tank-svg" viewBox="0 0 330 325" role="img" aria-label={percent===null?"Tank illustration, no reading yet":"Tank water level "+percent+" percent"}>
 <defs><linearGradient id="water" x1="0" y1="0" x2="1" y2="1"><stop stopColor={color}/><stop offset="1" stopColor="#71d4f2"/></linearGradient><linearGradient id="shell"><stop stopColor="#ffffff" stopOpacity=".8"/><stop offset=".5" stopColor="#e4efff" stopOpacity=".2"/><stop offset="1" stopColor="#c0d9f4" stopOpacity=".6"/></linearGradient><clipPath id="tankclip"><path d="M72 68Q72 48 158 48Q244 48 244 68V265Q244 288 158 288Q72 288 72 265Z"/></clipPath></defs>
 <ellipse cx="158" cy="294" rx="106" ry="13" fill="#204b85" opacity=".06"/>
 <path d="M72 68Q72 48 158 48Q244 48 244 68V265Q244 288 158 288Q72 288 72 265Z" fill="url(#shell)" stroke="#a7bfd9" strokeWidth="2"/>
 {percent!==null&&<g clipPath="url(#tankclip)"><path d={"M65 "+y+" Q110 "+(y-12)+" 158 "+y+" T250 "+y+" V300 H65Z"} fill="url(#water)" opacity=".9"/><path d={"M65 "+(y+5)+" Q115 "+(y+17)+" 161 "+(y+5)+" T250 "+(y+5)} fill="none" stroke="white" opacity=".45" strokeWidth="2"/></g>}
 <ellipse cx="158" cy="68" rx="86" ry="21" fill="#f4f8fe" stroke="#a7bfd9" strokeWidth="2"/><ellipse cx="158" cy="66" rx="62" ry="12" fill="none" stroke="#d4e3f3"/>
 <rect x="131" y="39" width="54" height="11" rx="5" fill="#adc5df"/><rect x="139" y="35" width="38" height="7" rx="3" fill="#d1e1f0"/>
 <path d="M86 100V242" stroke="white" strokeWidth="6" strokeLinecap="round" opacity=".7"/>
 {[0,25,50,75,100].map(v=><g key={v}><path d={"M254 "+(265-v*2.02)+"h9"} stroke="#a8bacd"/><text x="273" y={270-v*2.02} fill="#71839b" fontSize="13" fontFamily="Arial">{v}%</text></g>)}
 <path d="M116 286v13M201 286v13" stroke="#a7bfd9" strokeWidth="8" strokeLinecap="round"/>
 {percent===null&&<g><circle cx="158" cy="170" r="23" fill="white" stroke="#cbdced"/><path d="M158 158v13m0 7v1" stroke="#6c87a5" strokeWidth="3" strokeLinecap="round"/></g>}
 </svg>;
}
function HistoryChart({history,hours,now}:{history:Data["history"];hours:number;now:number}) {
 const start=now-hours*3600000, points=history.filter(p=>p.timestamp>=start);
 const x=(t:number)=>48+Math.max(0,Math.min(1,(t-start)/(now-start)))*652;
 const y=(p:number)=>190-p*1.55;
 const line=points.map((p,i)=>(i?"L":"M")+x(p.timestamp)+","+y(p.percent)).join(" ");
 return <div className="chart-wrap"><svg viewBox="0 0 735 235" role="img" aria-label={points.length?"Water level history over the past "+hours+" hours":"No readings recorded for this time range"}>
 <defs><linearGradient id="chartfill" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#398cf2" stopOpacity=".2"/><stop offset="1" stopColor="#398cf2" stopOpacity="0"/></linearGradient></defs>
 {[0,25,50,75,100].map(v=><g key={v}><text x="4" y={y(v)+4} fill="#7b889b" fontSize="12">{v}%</text><line x1="45" x2="705" y1={y(v)} y2={y(v)} stroke="#e8edf4" strokeDasharray="4 5"/></g>)}
 {points.length>1&&<><path d={line+" L"+x(points[points.length-1].timestamp)+",190 L"+x(points[0].timestamp)+",190Z"} fill="url(#chartfill)"/><path d={line} fill="none" stroke="#2781ea" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/></>}
 {points.length>0&&<circle cx={x(points[points.length-1].timestamp)} cy={y(points[points.length-1].percent)} r="4" fill="#2781ea" stroke="white" strokeWidth="2"/>}
 {[0,1,2,3,4].map(i=><text key={i} x={48+i*163} y="220" textAnchor={i===0?"start":i===4?"end":"middle"} fill="#7b889b" fontSize="12">{fmtTime(start+(now-start)*i/4)}</text>)}
 </svg>{!points.length&&<div className="chart-empty"><Activity size={24}/><strong>Your tank's story starts here</strong><span>Recorded readings will build this chart automatically.</span></div>}</div>;
}
function SettingsForm({settings,onSave}:{settings:SettingsData;onSave:(s:SettingsData)=>Promise<void>}) {
 const [form,setForm]=useState(settings),[saving,setSaving]=useState(false),[error,setError]=useState("");
 const field=(key:keyof SettingsData,value:string|number)=>setForm({...form,[key]:value});
 return <form className="settings-form" onSubmit={async e=>{e.preventDefault();setSaving(true);setError("");try{await onSave(form);}catch(err){setError((err as Error).message);}finally{setSaving(false);}}}>
 <div className="form-section"><div><h3>Tank details</h3><p>Give your tank a name your team recognises.</p></div><div className="fields"><label>Tank name<input required maxLength={80} value={form.name} onChange={e=>field("name",e.target.value)}/></label><label>Location<input maxLength={120} value={form.location} onChange={e=>field("location",e.target.value)}/></label></div></div>
 <div className="form-section"><div><h3>Alert thresholds</h3><p>These thresholds control the website and email alerts.</p></div><div className="fields"><div className="field-pair"><label>Low water below (%)<input type="number" required min="1" max="99" value={form.low} onChange={e=>field("low",Number(e.target.value))}/></label><label>Near full at (%)<input type="number" required min="2" max="100" value={form.high} onChange={e=>field("high",Number(e.target.value))}/></label></div><label>Repeat warning after (minutes)<input type="number" required min="1" max="1440" value={form.cooldown} onChange={e=>field("cooldown",Number(e.target.value))}/></label><p className="field-note">A warning is sent when first detected, then at this interval if it persists. A different critical condition can trigger a new warning.</p></div></div>
 <div className="note"><Info size={19}/><p>Container calibration stays in your Arduino sketch. Update <code>EMPTY_DISTANCE_CM</code> and <code>FULL_DISTANCE_CM</code> when you change containers. The percentage is based on usable water height.</p></div>
 {error&&<p className="error-text" role="alert">{error}</p>}
 <div className="form-footer"><button className="button primary" disabled={saving}>{saving?"Saving…":"Save changes"}</button></div>
 </form>;
}
export default function Dashboard({userName}:{userName:string}) {
 const [data,setData]=useState<Data>(initial),[loaded,setLoaded]=useState(false),[error,setError]=useState(""),[toast,setToast]=useState("");
 const [page,setPage]=useState("overview"),[now,setNow]=useState(Date.now()),[hours,setHours]=useState(24);
 const [demo,setDemo]=useState(false),[demoValue,setDemoValue]=useState(68),[modal,setModal]=useState<string|null>(null);
 const [connected,setConnected]=useState(false),[connecting,setConnecting]=useState(false),[serialError,setSerialError]=useState(""),[rawLine,setRawLine]=useState("");
 const [serialSupported,setSerialSupported]=useState(false),[notifyEnabled,setNotifyEnabled]=useState(false);
 const [busy,setBusy]=useState(false),[formError,setFormError]=useState(""),[deleteTarget,setDeleteTarget]=useState<Recipient|null>(null);
 const [mobileNav,setMobileNav]=useState(false);
 const serial=useRef<any>(null), seen=useRef<Set<string>|null>(null), refreshBusy=useRef(false), toastTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const say=useCallback((text:string)=>{setToast(text);if(toastTimer.current)clearTimeout(toastTimer.current);toastTimer.current=setTimeout(()=>setToast(""),6000);},[]);
 const refresh=useCallback(async()=>{
  if(refreshBusy.current)return;
  refreshBusy.current=true;
  try{
   const result=await api("state") as Data;
   setData(result);setLoaded(true);setError("");
   if(seen.current&&typeof Notification!=="undefined"&&Notification.permission==="granted") {
    for(const event of result.events.slice().reverse()) if(!seen.current.has(event.id)&&["low","high"].includes(event.kind)&&Date.now()-event.created_at<60000) {
     try { const reg=await navigator.serviceWorker.getRegistration(); if(reg) await reg.showNotification("AquaWatch · "+statusNames[event.kind],{body:event.message,tag:event.id,icon:"/favicon.svg"}); } catch {}
    }
   }
   seen.current=new Set(result.events.map(e=>e.id));
  }catch(err){setError((err as Error).message);}finally{refreshBusy.current=false;}
 },[]);
 useEffect(()=>{refresh();const poll=setInterval(refresh,5000),clock=setInterval(()=>setNow(Date.now()),1000);
  setSerialSupported("serial" in navigator);setNotifyEnabled(typeof Notification!=="undefined"&&Notification.permission==="granted");
  const syncHash=()=>{const hash=location.hash.slice(1);if(["overview","activity","team","settings"].includes(hash))setPage(hash);};
  syncHash();window.addEventListener("hashchange",syncHash);
  return()=>{clearInterval(poll);clearInterval(clock);window.removeEventListener("hashchange",syncHash);if(serial.current){serial.current.stop=true;serial.current.reader?.cancel().catch(()=>{});}};
 },[refresh]);
 function navigate(next:string){setPage(next);location.hash=next;setMobileNav(false);}
 async function enableNotifications(){
  try{
   if(!("Notification" in window)||!("serviceWorker" in navigator))throw Error("This browser does not support device notifications. Use email alerts instead.");
   await navigator.serviceWorker.register("/notifications-sw.js");
   const permission=await Notification.requestPermission();
   setNotifyEnabled(permission==="granted");
   say(permission==="granted"?"Device alerts enabled while this dashboard stays open.":"Notifications were not enabled. You can change this in your browser settings.");
  }catch(err){say((err as Error).message);}
 }
 async function connect(){
  if(!serialSupported){setSerialError("Open this website in desktop Chrome or Edge to connect over USB.");setModal("connect");return;}
  setConnecting(true);setSerialError("");setDemo(false);
  try{
   const port=await (navigator as any).serial.requestPort();
   await port.open({baudRate:115200});
   const session={port,reader:null as any,stop:false};serial.current=session;
   setConnected(true);setConnecting(false);setModal(null);say("Arduino connected. Waiting for its readings…");
   const decoder=new TextDecoder();let buffer="",lastUpload=0;
   try {
    const reader=port.readable.getReader();session.reader=reader;
    while(!session.stop){
     const {value,done}=await reader.read();if(done)break;
     buffer+=decoder.decode(value,{stream:true});
     const lines=buffer.split("\n");buffer=(lines.pop()||"").slice(-4096);
     let sample=null;
     for(const line of lines){const parsed=parseSerialLine(line);if(parsed){sample=parsed;setRawLine(line.trim());}}
     if(sample&&Date.now()-lastUpload>=2000){
      lastUpload=Date.now();
      try{await api("readings","POST",sample);await refresh();setSerialError("");}
      catch(err){setSerialError("Arduino is connected, but readings could not be saved locally. "+(err as Error).message);}
     }
    }
   }finally{
    try{session.reader?.releaseLock();}catch{}
    try{await port.close();}catch{}
    serial.current=null;setConnected(false);
    try{await api("readings","POST",{quality:"disconnected"});await refresh();}catch{}
   }
  }catch(err){
   const e=err as Error;if(e.name!=="NotFoundError"){setSerialError("Couldn't connect. Close Arduino IDE Serial Monitor and any other tab using the board, then try again. "+e.message);setModal("connect");}
  }finally{setConnecting(false);}
 }
 async function disconnect(){if(serial.current){serial.current.stop=true;try{await serial.current.reader?.cancel();}catch{}}}
 const latest:Reading|null=demo?{percent:demoValue,distance:Number((30-demoValue*.25).toFixed(1)),quality:"valid",recorded_at:now}:data.latest;
 const status=displayStatus(latest,now,data.settings.low,data.settings.high);
 const percent=latest?.quality==="valid"?latest.percent:null;
 const active=data.recipients.filter(r=>r.enabled);
 const demoHistory=Array.from({length:49},(_,i)=>({timestamp:now-86400000+i*1800000,percent:Math.min(100,Math.max(0,demoValue+Math.sin(i*.25)*8+(48-i)*.35))}));
 const history=demo?demoHistory:data.history;
 const nav=[{id:"overview",label:"Overview",icon:LayoutDashboard},{id:"activity",label:"Activity",icon:Activity},{id:"team",label:"Alert team",icon:Users},{id:"settings",label:"Tank settings",icon:Settings}];
 const titles:Record<string,[string,string]>={overview:["Tank overview","Your water tank, live on this laptop. No internet needed for monitoring."],activity:["Reading history","Follow your tank's levels and the alerts that matter."],team:["Your alert team","Keep the right people informed when water needs attention."],settings:["Tank settings","Make AquaWatch fit your tank and your team."]};
 const subtitle=status==="waiting"?"Connect your Arduino to see the current water level.":status==="offline"?"This is the last recorded level. Fresh readings have stopped.":status==="sensor_error"?"A valid reading is unavailable. Check the sensor.":status==="low"?"Water is running low. Let your maintenance team know.":status==="high"?"The tank is almost full. Check the pump in time.":"Your water level is within the configured range.";
 function eventList(limit=50){const list=data.events.slice(0,limit);return list.length?<div className="event-list">{list.map(e=><div className="event-row" key={e.id}><span className={"event-icon "+e.kind}>{e.kind==="normal"?<CheckCircle2 size={18}/>:e.kind==="offline"?<WifiOff size={18}/>:<Bell size={18}/>}</span><div className="event-copy"><strong>{statusNames[e.kind]||e.kind}</strong><p>{e.message}</p><span className="delivery">{deliveryNames[e.email_status]||e.email_status}{e.recipient_count>0?" · "+e.recipient_count+" recipient"+(e.recipient_count>1?"s":""):""}</span></div><time dateTime={new Date(e.created_at).toISOString()}>{fmtDate(e.created_at)}</time></div>)}</div>:<div className="empty-state"><Bell size={29}/><h3>No events yet</h3><p>Real status changes and notification results will appear here.</p></div>;}
 return <div className="app-shell">
 <aside className={"sidebar "+(mobileNav?"open":"")}><a className="brand" href="#overview" onClick={()=>navigate("overview")}><span className="brand-mark"><Droplets size={25}/></span><span>AquaWatch<small>WATER, UNDERSTOOD.</small></span></a>
 <div className="workspace-label">YOUR WORKSPACE</div><nav aria-label="Main navigation">{nav.filter(n=>data.isOwner||n.id==="overview"||n.id==="activity").map(n=><button key={n.id} className={"nav-item "+(page===n.id?"active":"")} onClick={()=>navigate(n.id)} aria-current={page===n.id?"page":undefined}><n.icon size={20}/>{n.label}{n.id==="team"&&active.length>0&&<span className="nav-count">{active.length}</span>}</button>)}</nav>
 <div className="sidebar-bottom"><div className="sidebar-tip"><span className="tip-icon"><Usb size={22}/></span><strong>A little connection.<br/>A clearer picture.</strong><p>Your Arduino sends readings directly to this laptop.</p><button onClick={()=>setModal("connect")}>Connection guide</button></div><div className="project-tag"><span className="project-logo">A</span><div><strong>ARKK Project</strong><small>Smart Water Tank</small></div><ShieldCheck size={17}/></div></div></aside>
 <div className="main-shell"><header className="topbar"><div className="breadcrumbs"><button className="icon-button mobile-menu" aria-label="Toggle navigation" onClick={()=>setMobileNav(!mobileNav)}><Menu size={22}/></button><span>Water management</span><span className="slash">/</span><strong>{nav.find(n=>n.id===page)?.label}</strong></div><div className="topbar-actions"><span className="private-label"><ShieldCheck size={15}/> On this laptop</span><button className="icon-button" aria-label="Open connection guide" onClick={()=>setModal("connect")}><CircleHelp size={20}/></button><span className="avatar" title={userName}>{userName.trim().slice(0,2).toUpperCase()}</span></div></header>
 <main><div className="page-heading"><div><p className="eyebrow">SMART WATER MANAGEMENT</p><h1>{titles[page][0]}</h1><p>{titles[page][1]}</p></div><div className="heading-actions">{!connected&&<button className="button secondary" onClick={()=>{setDemo(!demo);navigate("overview");}}><FlaskConical size={17}/>{demo?"Exit demo":"Try demo"}</button>}{data.isOwner&&<button className={"button "+(connected?"secondary":"primary")} disabled={connecting} onClick={()=>connected?disconnect():setModal("connect")}>{connected?<Unplug size={18}/>:<Plug size={18}/>} {connecting?"Connecting…":connected?"Disconnect":"Connect Arduino"}</button>}</div></div>
 {error&&<div className="banner error" role="alert"><Info size={19}/><span>{error}</span><button onClick={refresh}>Retry</button></div>}
 {!loaded&&!error&&<div className="banner"><RefreshCw size={18}/><span>Loading your local dashboard…</span></div>}
 {serialError&&<div className="banner warning" role="alert"><Info size={19}/><span>{serialError}</span></div>}
 {demo&&<div className="demo-banner"><FlaskConical size={19}/><div><strong>Demo preview</strong><span>Sample water readings only. No sample readings or alerts are saved.</span></div><label className="demo-control">Water level <input aria-label="Demo water percentage" type="range" min="0" max="100" value={demoValue} onChange={e=>setDemoValue(Number(e.target.value))}/><b>{demoValue}%</b></label><button className="icon-button" aria-label="Exit demo" onClick={()=>setDemo(false)}><X size={19}/></button></div>}
 {page==="overview"&&<>
 <section className="overview-grid"><div className={"card tank-card "+status}><div className="card-top"><div><span className="overline">YOUR TANK</span><h2>{data.settings.name}</h2><p className="location"><MapPin size={15}/>{data.settings.location||"Location not set"}</p></div><Pill kind={status}>{demo?"Demo · ":""}{statusNames[status]}</Pill></div><div className="tank-content"><div className="level-copy"><span className="level-label">{status==="offline"?"Last known level":"Water level"}</span><div className={"level-number "+(percent===null?"unknown":"")}>{percent===null?"—":percent}<span>%</span></div><p className="level-description">{subtitle}</p><div className="reading-stamp"><Clock size={14}/>{demo?"Simulated reading":latest?"Updated "+ago(latest.recorded_at,now):"Waiting for your first reading"}</div></div><TankGraphic percent={percent} status={status}/></div><div className="tank-footer"><span><Waves size={16}/> Usable water height</span><span>Low &lt; {data.settings.low}% <i/> Near full ≥ {data.settings.high}%</span></div></div>
 <div className="side-stack"><div className="card connection-card"><div className="section-heading"><h3>Device connection</h3><Usb size={20}/></div><div className={"connection-state "+(connected?"is-connected":"")}><span className="connection-orbit"><Plug size={27}/></span><div><strong>{demo?"Demo mode":connected?"Arduino connected":status==="waiting"?"Ready when you are":status==="offline"?"Readings paused":"Receiving readings"}</strong><p>{connected?"Keep this tab and laptop running.":demo?"Connect your board for live data.":"Connect over USB to start monitoring."}</p></div></div><div className="device-details"><span>Controller<strong>UNO R4 Minima</strong></span><span>Sensor<strong>HC-SR04</strong></span><span>Last update<strong>{demo?"Sample":ago(latest?.recorded_at,now)}</strong></span></div><button className="button full secondary" onClick={()=>setModal("connect")}>View connection steps</button></div>
 <div className="card insight-card"><div className="insight-symbol"><Droplets size={22}/></div><div><h3>Small readings. Better decisions.</h3><p>See when to check your water supply, without a trip to the rooftop.</p></div></div></div></section>
 <div className="stat-grid"><div className="stat-card"><span><Waves size={17}/> Sensor distance</span><strong>{latest?.quality==="valid"?latest.distance?.toFixed(1):"—"}<small>cm</small></strong><p>{status==="offline"?"Last recorded sensor gap":"Sensor to water surface"}</p></div><div className="stat-card"><span><Bell size={17}/> Alert thresholds</span><strong>{data.settings.low}<small>%</small><em>/</em>{data.settings.high}<small>%</small></strong><p>Low water / near full</p></div><div className="stat-card"><span><Users size={17}/> Alert recipients</span><strong>{active.length}<small>active</small></strong><p>{active.length?"Your team is on the list":"Add your maintenance team"}</p></div><div className="stat-card"><span><Mail size={17}/> Email delivery</span><strong className="text-stat">{data.emailReady?"Configured":"Setup needed"}</strong><p>{data.emailReady?"See event history for send results":"Connect a sending account"}</p></div></div>
 <section className="lower-grid"><div className="card chart-card"><div className="section-heading"><div><h3>Water level over time</h3><p>{demo?"Illustrative sample history":"Recorded readings · 15-minute averages"}</p></div><div className="segmented" aria-label="Chart time range">{[1,6,24].map(h=><button key={h} className={hours===h?"selected":""} onClick={()=>setHours(h)}>{h}h</button>)}</div></div><HistoryChart history={history} hours={hours} now={now}/></div><div className="card team-summary"><div className="section-heading"><h3>Keep your team in the loop</h3><Users size={21}/></div><div className="team-art"><span><Mail size={24}/></span><i/><span><Users size={24}/></span></div><p>Add an employee's email to send low-water and near-full warnings.</p><button className="button secondary full" onClick={()=>navigate("team")}>Manage alert team</button><small>Delivery requires an email sending account.</small></div></section>
 <section className="card recent-card"><div className="section-heading"><h3>Recent activity</h3><button className="text-button" onClick={()=>navigate("activity")}>View all activity</button></div>{eventList(3)}</section>
 </>}
 {page==="activity"&&<><section className="card chart-card"><div className="section-heading"><div><h3>Water level history</h3><p>Last 24 hours · 15-minute averages{demo?" · demo preview":""}</p></div><a className="button secondary" href="/api/export" download><Download size={17}/>Export readings</a></div><HistoryChart history={history} hours={24} now={now}/></section><section className="card activity-card"><div className="section-heading"><div><h3>Event timeline</h3><p>Latest 50 events · email acceptance is not a delivery receipt</p></div><Activity size={21}/></div>{eventList()}</section></>}
 {page==="team"&&<><div className={"banner "+(data.emailReady?"success":"warning")}><Mail size={21}/><div><strong>{data.emailReady?"Email delivery is configured":"Email delivery needs one final setup"}</strong><p>{data.emailReady?"Add recipients, then send a test to confirm delivery.":"Your recipients will be saved. Emails won't send until a sending account is connected."}</p></div><button onClick={()=>setModal("email")}>Setup details</button></div><section className="card"><div className="section-heading"><div><h3>Employee recipients <span className="count-badge">{data.recipients.length}</span></h3><p>People who should know when this tank needs attention.</p></div>{data.isOwner&&<button className="button primary" onClick={()=>{setFormError("");setModal("recipient");}}><Plus size={18}/>Add employee</button>}</div>{data.recipients.length?<div className="table-scroll"><table><thead><tr><th>Employee</th><th>Email address</th><th>Alerts</th><th>Actions</th></tr></thead><tbody>{data.recipients.map(r=><tr key={r.id}><td><div className="employee"><span className="employee-avatar">{r.name.slice(0,2).toUpperCase()}</span><div><strong>{r.name}</strong><small>{r.role}</small></div></div></td><td>{r.email}</td><td><button className={"toggle "+(r.enabled?"on":"")} role="switch" aria-checked={!!r.enabled} aria-label={"Alerts for "+r.name} onClick={async()=>{try{await api("recipients/"+r.id,"PATCH",{enabled:!r.enabled});await refresh();}catch(e){say((e as Error).message);}}}><span/></button></td><td><div className="row-actions"><button className="text-button" disabled={!data.emailReady||!r.enabled||busy} title={!data.emailReady?"Configure email delivery first":""} onClick={async()=>{setBusy(true);try{const result=await api("test-email","POST",{id:r.id});say(result.status==="accepted"?"Test accepted by the email service. Check the recipient's inbox.":"Test failed. Check the sending account configuration.");await refresh();}catch(e){say((e as Error).message);}finally{setBusy(false);}}}>Send test</button><button className="icon-button delete" aria-label={"Remove "+r.name} onClick={()=>setDeleteTarget(r)}><Trash2 size={17}/></button></div></td></tr>)}</tbody></table></div>:<div className="empty-state large"><span className="empty-circle"><Users size={32}/></span><h3>A well-informed team starts here</h3><p>Add your maintenance employee or apartment manager.<br/>Email addresses are shared with the sending service only when sending alerts.</p><button className="button secondary" onClick={()=>{setFormError("");setModal("recipient");}}><Plus size={17}/>Add your first employee</button></div>}</section><section className="card device-notification"><div className="round-icon"><Bell size={25}/></div><div><h3>Notifications on this device</h3><p>Receive system notifications while this dashboard remains open. Email alerts can reach your team without their dashboard open.</p></div><button className="button secondary" onClick={enableNotifications}>{notifyEnabled?<Check size={17}/>:<Bell size={17}/>} {notifyEnabled?"Enabled on this browser":"Enable device alerts"}</button></section></>}
 {page==="settings"&&data.isOwner&&<section className="card"><div className="section-heading"><div><h3>Your tank, your preferences</h3><p>Changes are saved to this laptop.</p></div><SlidersHorizontal size={22}/></div><SettingsForm settings={data.settings} onSave={async value=>{await api("settings","POST",value);await refresh();say("Tank settings saved.");}}/></section>}
 <footer className="page-footer"><span><Droplets size={15}/> AquaWatch · Built for the ARKK water-tank project</span><span>Stored on this laptop · Pump operation remains manual</span></footer>
 </main></div>
 {toast&&<div className="toast" role="status"><CheckCircle2 size={19}/><span>{toast}</span><button className="icon-button" aria-label="Dismiss message" onClick={()=>setToast("")}><X size={16}/></button></div>}
 {modal==="connect"&&<Modal title="Connect your tank" onClose={()=>setModal(null)}><p className="modal-intro">Use your current Arduino sketch. No extra Wi-Fi board is needed for this laptop-connected prototype.</p><ol className="connect-steps"><li><span>1</span><div><strong>Plug in your Arduino</strong><p>Connect the UNO R4 Minima to this laptop with its USB data cable. Keep your sensor and LCD wiring in place.</p></div></li><li><span>2</span><div><strong>Close Serial Monitor</strong><p>Close Arduino IDE's Serial Monitor and Serial Plotter. Only one program can use the board's serial port at a time.</p></div></li><li><span>3</span><div><strong>Choose your board</strong><p>Open this local dashboard in desktop Chrome or Edge. Click Connect and select the Arduino port. The connection uses 115200 baud.</p></div></li></ol><div className="note"><Info size={19}/><p>Keep this tab open and the laptop awake. Monitoring works offline; internet is needed only for email delivery.</p></div>{rawLine&&<div className="serial-preview"><span>Last line received</span><code>{rawLine}</code></div>}{serialError&&<p className="error-text" role="alert">{serialError}</p>}{!serialSupported&&<p className="error-text">USB connection isn't supported in this browser. Open this local dashboard's address in desktop Chrome or Edge.</p>}<div className="modal-footer"><button className="button secondary" disabled={connected||connecting} onClick={()=>{setModal(null);setDemo(true);navigate("overview");}}>Explore demo</button><button className="button primary" disabled={!serialSupported||connecting||connected} onClick={connect}><Plug size={18}/>{connected?"Already connected":connecting?"Connecting…":"Connect Arduino"}</button></div></Modal>}
 {modal==="recipient"&&<Modal title="Add an employee" onClose={()=>setModal(null)}><p className="modal-intro">Add someone who should receive this tank's low-water and near-full email alerts.</p><form onSubmit={async e=>{e.preventDefault();const form=new FormData(e.currentTarget);setBusy(true);setFormError("");try{await api("recipients","POST",{name:form.get("name"),email:form.get("email"),role:form.get("role")});await refresh();setModal(null);say("Employee added. "+(data.emailReady?"Send a test to confirm delivery.":"Configure email delivery to start sending alerts."));}catch(err){setFormError((err as Error).message);}finally{setBusy(false);}}}><div className="fields"><label>Full name<input name="name" placeholder="Employee's name" required maxLength={80}/></label><label>Email address<input name="email" type="email" placeholder="name@example.com" required maxLength={254}/></label><label>Role<input name="role" defaultValue="Maintenance" maxLength={80}/></label></div>{formError&&<p className="error-text" role="alert">{formError}</p>}<div className="modal-footer"><button type="button" className="button secondary" onClick={()=>setModal(null)}>Cancel</button><button className="button primary" disabled={busy}>{busy?"Adding…":"Add employee"}</button></div></form></Modal>}
 {modal==="email"&&<Modal title="Set up real email alerts" onClose={()=>setModal(null)}><p className="modal-intro">AquaWatch has a ready-to-use Resend integration. A sending account is needed before real emails can leave this dashboard.</p><ol className="plain-steps"><li>Create or use a Resend account and verify a sending domain.</li><li>Copy <code>.env.example</code> to <code>.env</code> in the AquaWatch folder. Set <code>RESEND_API_KEY</code> and <code>ALERT_FROM</code>, then stop and restart AquaWatch. Keep the key out of chat and presentations.</li><li>Add an employee and use <strong>Send test</strong> to confirm the email arrives.</li></ol><div className="note"><Info size={19}/><p>Accounts in testing mode may restrict recipients. Provider limits and charges depend on your account. A result marked “Accepted” means the email provider accepted the request; check the inbox to confirm delivery.</p></div><div className="modal-footer"><a className="button secondary" href="https://resend.com/docs/dashboard/domains/introduction" target="_blank" rel="noreferrer">Sending account guide</a><button className="button primary" onClick={()=>setModal(null)}>Got it</button></div></Modal>}
 {deleteTarget&&<Modal title="Remove employee?" onClose={()=>setDeleteTarget(null)}><p className="modal-intro">{deleteTarget.name} will be removed from this tank's email recipient list.</p><div className="modal-footer"><button className="button secondary" onClick={()=>setDeleteTarget(null)}>Keep employee</button><button className="button danger" disabled={busy} onClick={async()=>{setBusy(true);try{await api("recipients/"+deleteTarget.id,"DELETE");await refresh();setDeleteTarget(null);say("Employee removed.");}catch(e){say((e as Error).message);}finally{setBusy(false);}}}>Remove employee</button></div></Modal>}
 </div>;
}
