// Funscript Live — the hidden worker page. Receives the tab's picture, cuts out the video, tracks the
// movement, writes the script and drives the Handy.
'use strict';
const {Tracker,Predictor,detect,DS}=self.FSLive;
const HB='https://www.handyfeeling.com/api/handy/v2',HUP='https://www.handyfeeling.com/api/hosting/v2/upload';
const sv=document.getElementById('sv');
// offscreen pages can't use chrome.storage: the background reads and writes it for us
const store={get:(area,keys)=>chrome.runtime.sendMessage({to:'bg',type:'store',op:'get',area,keys}),set:(area,data)=>chrome.runtime.sendMessage({to:'bg',type:'store',op:'set',area,data})};
const work=document.createElement('canvas'),wx=work.getContext('2d',{willReadFrequently:true});
const cropC=document.createElement('canvas'),cx=cropC.getContext('2d',{willReadFrequently:true});
const dC=document.createElement('canvas');dC.width=dC.height=DS;const dx=dC.getContext('2d',{willReadFrequently:true});
let stream=null,running=false,info=null,infoFrame=null,tr=null,pred=new Predictor(),opts={sens:15,lo:0,hi:100,invert:false,adj:0,useAI:true,follow:'speed'};
let aiOn='',aiMs=0,osc=null,posT=0,lastHash=-1,acts=[],lastT=null,pageKey='',pageTitle='',aiBusy=false,aiNext=0,session=null,ortP=null,frames=0,sent=0,lastStatus=0,rvfc=0;
// ---------- Handy ----------
let hk='',hOff=0,hRtt=200,hMode=-1,hOK=false,hErr='',hFail=0,hDone=0,hHold=0,hLimit=null,hLimited=0,hLast=0,hPend=null,hPT=0;
async function hreq(path,opt){const r=await fetch(HB+path,{method:'GET',...opt,headers:{'X-Connection-Key':hk,'Accept':'application/json',...(opt&&opt.body?{'Content-Type':'application/json'}:{})}});
  // the Handy servers only take so many requests: read what they say is left and wait when told to
  const rem=+(r.headers.get('x-ratelimit-remaining')??NaN),rst=+(r.headers.get('x-ratelimit-reset')??NaN),ra=+(r.headers.get('retry-after')??NaN);
  const resetMs=!isNaN(rst)?(rst>1e12?rst-Date.now():rst>1e9?rst*1000-Date.now():rst>1000?rst:rst*1000):NaN;
  if(!isNaN(rem)){hLimit={rem,resetMs,at:Date.now()};if(rem<=1&&resetMs>0)hHold=Date.now()+resetMs}
  if(r.status===429){hHold=Date.now()+(!isNaN(ra)?ra*1000:resetMs>0?resetMs:3000);hLimited++;throw new Error('the Handy servers are limiting how many moves can be sent; waiting '+Math.round((hHold-Date.now())/1000)+' s')}
  let j=null;try{j=await r.json()}catch(e){}
  if(!r.ok)throw new Error('Handy server answered '+r.status+(j&&j.error?': '+(j.error.message||j.error.name||JSON.stringify(j.error)):''));
  if(j&&j.error)throw new Error((j.error.message||j.error.name||'error')+(j.error.code!=null?' ('+j.error.code+')':''));
  return j}
async function hConnect(){
  hOK=false;hMode=-1;const s=await store.get('local','hkey');hk=(s.hkey||'').trim();if(!hk)return 'No Handy key set';
  try{const c=await hreq('/connected');if(!c.connected)return 'Handy not online';
    let best=null;for(let i=0;i<5;i++){const t0=Date.now(),j=await hreq('/servertime'),t1=Date.now(),rtt=t1-t0;if(!best||rtt<best.rtt)best={rtt,off:j.serverTime+rtt/2-t1}}
    hOff=best.off;hRtt=best.rtt;hOK=true;return ''}catch(e){return 'Could not reach the Handy ('+e.message+')'}}
async function hSetMode(m){if(hMode===m)return;const j=await hreq('/mode',{method:'PUT',body:JSON.stringify({mode:m})});if(j&&j.result!=null&&j.result<0)throw new Error('the Handy refused live mode (result '+j.result+')');hMode=m}
function hMove(pos,dur){if(!hOK)return;hPend={pos,dur,made:Date.now()};hPump()}
function hPump(){if(!hPend)return;const now=Date.now(),wait=Math.max(hHold,hLast+240)-now;
  if(wait>0){clearTimeout(hPT);hPT=setTimeout(hPump,wait);return}
  const m=hPend;hPend=null;const late=now-m.made;if(late>m.dur)return; // too late to matter: skip it
  hLast=now;hSend(m.pos,Math.max(80,m.dur-late))}
function hSend(pos,dur){sent++;hreq('/hdsp/xpt',{method:'PUT',body:JSON.stringify({position:pos,duration:dur,immediateResponse:true,stopOnTarget:true})})
  .then(j=>{if(j&&j.result!=null&&j.result<0){hFail++;hErr='the Handy rejected a move (result '+j.result+')'}else hDone++}).catch(e=>{hFail++;hErr=e.message})}
const bar=(pos,on,label)=>chrome.runtime.sendMessage({to:'bg',type:'pos',pos,on,label}).catch(()=>{});
// ---------- status for the popup ----------
function status(text,extra){store.set('session',{status:{text,running,limited:hLimited,left:hLimit&&hLimit.rem,strokes:acts.length,sent,done:hDone,fail:hFail,herr:hErr,handy:hOK,key:pageKey,title:pageTitle,t:Date.now(),...(extra||{})}})}
// ---------- the AI ----------
function loadAI(){if(session)return Promise.resolve(session);if(ortP)return ortP;
  ortP=(async()=>{await new Promise((ok,no)=>{const s=document.createElement('script');s.src='ort.webgpu.min.js';s.onload=ok;s.onerror=()=>no(new Error('runtime'));document.head.appendChild(s)});
    ort.env.wasm.numThreads=1;ort.env.wasm.wasmPaths=chrome.runtime.getURL('/');
    const buf=await (await fetch(chrome.runtime.getURL('nudenet.onnx'))).arrayBuffer();const model=new Uint8Array(buf);
    // use the graphics card when there is one: the AI then runs several times a second instead of once
    if(navigator.gpu)try{session=await ort.InferenceSession.create(model,{executionProviders:['webgpu']});aiOn='graphics card';return session}catch(e){}
    session=await ort.InferenceSession.create(model,{executionProviders:['wasm']});aiOn='processor';return session})().catch(e=>{ortP=null;throw e});return ortP}
// ---------- the page's video ----------
chrome.runtime.onMessage.addListener((m,sender)=>{
  if(m.to!=='off')return;
  if(m.type==='video'){if(m.none)return;
    // prefer the top page's video; a video inside an embedded frame still gives us its time
    if(!info||m.top||!info.top||Date.now()-info.got>1500){const jump=info&&!m.paused&&!info.paused&&Math.abs(vt(m)-vt(info))>1.2;
      info={...m,got:Date.now(),frameId:sender.frameId};if(jump&&running){tr&&tr.reset(false);pred.reset()}onVideo()}}
  if(m.type==='start')start(m.streamId,m.opts);
  if(m.type==='stop')stop();
  if(m.type==='opts'){Object.assign(opts,m.opts);if(tr)Object.assign(tr.o,{sens:opts.sens,invert:opts.invert})}
  if(m.type==='replay')replay(m.key);
  if(m.type==='replayStop')replayStop();
});
const vt=m=>m.paused?m.t:m.t+(Date.now()-m.at)/1000*(m.rate||1);
// ---------- live ----------
async function start(streamId,o){
  if(running)return;Object.assign(opts,o||{});await paceEnd();replayStop();
  try{stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{mandatory:{chromeMediaSource:'tab',chromeMediaSourceId:streamId,maxFrameRate:30,maxWidth:1920,maxHeight:1080}}})}
  catch(e){status('Could not watch this tab: '+e.message);return}
  sv.srcObject=stream;await sv.play().catch(()=>{});running=true;acts=[];sent=0;frames=0;osc=null;aiMs=0;aiNext=0;tr=new Tracker({sens:opts.sens,invert:opts.invert,needAI:false});pred.reset();
  stream.getVideoTracks()[0].addEventListener('ended',()=>stop());
  hErr='';hFail=0;hDone=0;hLimited=0;hHold=0;hLast=0;hPend=null;let err=await hConnect();if(hOK)try{await hSetMode(2)}catch(e){hOK=false;err=e.message}
  if(err)hErr=err;status(hOK?'Watching… the Handy will follow once strokes are found.':('Watching… making the script. Handy: '+(err||'not connected')+'.'));
  if(opts.useAI)loadAI().catch(()=>{});
  loop();
}
function loop(){if(!running)return;setTimeout(()=>{try{frame()}catch(e){}loop()},33)} // a hidden page isn't drawn, so frame callbacks never fire there: poll ~30 times a second
function frame(){
  if(!info||!sv.videoWidth)return;if(info.paused){if(Date.now()-lastStatus>1000){lastStatus=Date.now();status('Video paused.')}return}
  const capW=sv.videoWidth,capH=sv.videoHeight,k=capW/(info.vw||capW);
  let r=info.top&&info.rect&&info.rect.w>40?{x:info.rect.x*k,y:info.rect.y*k,w:info.rect.w*k,h:info.rect.h*k}:{x:0,y:0,w:capW,h:capH};
  r.x=Math.max(0,r.x);r.y=Math.max(0,r.y);r.w=Math.min(capW-r.x,r.w);r.h=Math.min(capH-r.y,r.h);if(r.w<40||r.h<40)return;
  const W=320,H=Math.max(40,Math.round(320*r.h/r.w));if(work.width!==W||work.height!==H){work.width=W;work.height=H}
  wx.drawImage(sv,r.x,r.y,r.w,r.h,0,0,W,H);const d=wx.getImageData(0,0,W,H).data,g=new Float32Array(W*H);
  for(let i=0,j=0;i<g.length;i++,j+=4)g[i]=.299*d[j]+.587*d[j+1]+.114*d[j+2];
  {let h=0;for(let i=0;i<g.length;i+=97)h+=g[i];if(Math.abs(h-lastHash)<1e-3){return}lastHash=h} // same picture as last time: nothing new to track
  const t=vt(info)-.08;frames++; // the tab's picture reaches us a little after the page shows it
  // the AI looks about once a second (helps find where the sex is, and which way is "in")
  // the AI looks as often as it can keep up (several times a second on a graphics card), using at most about a third of the time
  if(opts.useAI&&session&&!aiBusy&&Date.now()>aiNext){aiBusy=true;const a0=performance.now();const cw=Math.min(640,Math.round(r.w)),ch=Math.round(cw*r.h/r.w);cropC.width=cw;cropC.height=ch;cx.drawImage(sv,r.x,r.y,r.w,r.h,0,0,cw,ch);
    detect(session,ort,dC,dx,cropC,cw,ch).then(ds=>{const s=W/cw;tr&&tr.setHints(ds.map(q=>({...q,x:q.x*s,y:q.y*s,w:q.w*s,h:q.h*s})),t)}).catch(()=>{}).finally(()=>{const ms=performance.now()-a0;aiMs=aiMs?aiMs*.8+ms*.2:ms;aiNext=Date.now()+Math.max(100,Math.min(1000,aiMs*2.5));aiBusy=false})}
  const o=tr.step(g,W,H,t);
  if(opts.follow==='speed'){follow(o,t);return}
  if(Date.now()-posT>80){posT=Date.now();const pos=o.live==null?null:opts.lo+(opts.hi-opts.lo)*o.live/100;bar(pos,o.on,o.on?'Live · tracking':'Live · looking for movement…')}
  if(o.cut){pred.reset();status('Scene cut — looking for the movement again…');return}
  if(o.turn){const pos=Math.round(opts.lo+(opts.hi-opts.lo)*o.turn.v/100),at=Math.round(o.turn.t*1000);
    if(!acts.length||at>acts[acts.length-1].at+40)acts.push({at,pos});
    const mv=pred.next(o.turn,t,hRtt/2+30,opts.adj);
    if(mv)hMove(Math.round(opts.lo+(opts.hi-opts.lo)*mv.pos/100),mv.durMs);
    else{const prev=acts[acts.length-2],gap=prev?Math.max(150,Math.min(900,at-prev.at)):300;hMove(Math.round(100-o.turn.v>50?opts.hi:opts.lo),gap)}} // rhythm not known yet: head for the other end at the speed of the last stroke
  if(Date.now()-lastStatus>700){lastStatus=Date.now();status(o.on?'Tracking'+(hOK?' · Handy following':'')+'. AI on '+(aiOn||'…')+'.':'Looking for steady movement…',{live:o.live});saveSoon()}
}
// ---------- "follow speed" mode ----------
// Instead of copying each stroke end it sees (fragile when the picture shakes), the Handy strokes steadily at the
// speed and size of the movement on screen, and keeps step with the direction the video is going.
function follow(o,t){
  const now=Date.now(),R=o.rate,lo=opts.lo,hi=opts.hi;
  if(R){const c=(lo+hi)/2,a=(hi-lo)*R.size/2;
    if(!osc)osc={next:0,from:c,to:c,t0:now,dur:1};
    osc.R=R;osc.Rnow=now;osc.top=c+a;osc.bot=c-a;osc.seen=now}
  const live=osc&&now-osc.seen<1500;
  if(live&&now>=osc.next){
    // head for whichever end the video reaches next, timed to arrive when it does (in step with the video)
    const R=osc.R,el=(now-osc.Rnow)/1000,P=R.period,nextOf=v=>{let q=v-el;while(q<.12)q+=P;return q};
    let up=nextOf(R.topIn)<nextOf(R.botIn);if(osc.lastUp===up&&now-osc.t0<P*400)up=!up; // never the same end twice in a row
    const tin=Math.min(nextOf(up?R.topIn:R.botIn),P*.75),pos=Math.round(up?osc.top:osc.bot),lat=hRtt/2+30;
    osc.from=oscPos(now);osc.to=pos;osc.t0=now;osc.dur=tin*1000;osc.next=now+Math.max(250,tin*1000);osc.lastUp=up;
    hMove(pos,Math.max(120,Math.round(tin*1000-lat+(opts.adj||0))));
    const at=Math.round((t+tin)*1000);if(!acts.length||at>acts[acts.length-1].at+40)acts.push({at,pos})}
  if(!live&&osc&&now-osc.seen>4000)osc=null;
  if(now-posT>80){posT=now;bar(live?oscPos(now):null,!!live,live?'Live · following speed':'Live · looking for steady movement…')}
  if(o.cut){osc=null;status('Scene cut — looking for the movement again…');return}
  if(now-lastStatus>700){lastStatus=now;status(live?'Following the speed'+(hOK?' · Handy following':'')+'. AI on '+(aiOn||'…')+'.':'Looking for steady movement…',{live:live?oscPos(now):null});saveSoon()}
}
const oscPos=now=>{if(!osc)return null;const k=Math.min(1,(now-osc.t0)/Math.max(1,osc.dur));return osc.from+(osc.to-osc.from)*(.5-.5*Math.cos(Math.PI*k))};
let saveT=0;function saveSoon(){if(Date.now()-saveT<4000||!acts.length||!info)return;saveT=Date.now();save()}
async function save(){if(!info||!acts.length)return;pageKey=keyOf(info);pageTitle=info.title||'video';
  const all=(await store.get('local','scripts')).scripts||{};const prev=all[pageKey];
  // merge with what was made on this page before (re-watching fills gaps)
  let A=acts;if(prev&&prev.actions){const lo=acts[0].at,hi=acts[acts.length-1].at;A=prev.actions.filter(a=>a.at<lo-500||a.at>hi+500).concat(acts).sort((a,b)=>a.at-b.at)}
  all[pageKey]={title:pageTitle,url:info.url,dur:info.dur,actions:A,saved:Date.now()};await store.set('local',{scripts:all})}
const keyOf=m=>{let u=m.url||'';try{const x=new URL(u);u=x.origin+x.pathname+(x.searchParams.get('v')?'?v='+x.searchParams.get('v'):'')}catch(e){}return u+'#'+Math.round(m.dur||0)};
async function stop(){if(!running)return;running=false;if(rvfc&&sv.cancelVideoFrameCallback)sv.cancelVideoFrameCallback(rvfc);
  if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;sv.srcObject=null;await save();
  status(acts.length?`Stopped. ${acts.length} stroke points saved for this video. Download it, or play it back with the Handy in perfect sync.`:'Stopped. No strokes were found.')}
// ---------- playing a saved script in perfect sync (rewatching) ----------
let rp=null,rpMsg='';
async function replay(key){
  await paceEnd();if(running)await stop(); // live tracking would block playback
  replayStop();rpMsg='connecting to the Handy…';
  const all=(await store.get('local','scripts')).scripts||{},s=all[key];if(!s){status('No saved script for this video yet.');return}
  const err=await hConnect();if(!hOK){rpMsg='Handy: '+err;status(rpMsg);return}
  try{rpMsg='sending the script to the Handy…';await hSetMode(1);const fd=new FormData();fd.append('file',new Blob([JSON.stringify({version:'1.0',inverted:false,range:100,actions:s.actions})],{type:'application/json'}),'script.funscript');
    const u=await fetch(HUP,{method:'POST',body:fd});if(!u.ok)throw new Error('upload '+u.status);const uj=await u.json();await hreq('/hssp/setup',{method:'PUT',body:JSON.stringify({url:uj.url})});
    rp={key,playing:false,lastT:0,acts:s.actions};rpMsg='ready — press play on the video';replayBar();pageKey=key;status('Handy ready with the saved script — press play on the video.',{replay:true})}catch(e){rpMsg='Handy: '+e.message;status(rpMsg)}}
function replayBar(){if(!rp)return;if(info){const A=rp.acts,t=vt(info)*1000;let pos=null;if(A.length){let i=A.findIndex(a=>a.at>t);if(i<=0)pos=i===0?A[0].pos:A[A.length-1].pos;else{const a=A[i-1],b=A[i];pos=a.pos+(b.pos-a.pos)*(t-a.at)/Math.max(1,b.at-a.at)}}
  bar(pos,!info.paused&&rp.ok,'Saved script · '+(info.paused?'paused':rpMsg))}setTimeout(replayBar,80)}
async function replayStop(){if(!rp)return;const was=rp;rp=null;try{if(was.playing)await hreq('/hssp/stop',{method:'PUT'})}catch(e){}}
async function onVideo(){
  if(!rp||!info||running)return;const t=vt(info);
  if(info.paused){if(rp.playing){rp.playing=false;rp.ok=false;hreq('/hssp/stop',{method:'PUT'}).catch(()=>{})}return}
  const drift=Math.abs(t-(rp.startT+(Date.now()-rp.startAt)/1000));
  if(!rp.playing||drift>.4){rp.playing=true;rp.startT=t;rp.startAt=Date.now();
    hreq('/hssp/play',{method:'PUT',body:JSON.stringify({estimatedServerTime:Math.round(Date.now()+hOff),startTime:Math.round(t*1000+(opts.adj||0))})})
      .then(j=>{if(!rp)return;if(j&&j.result!=null&&j.result<0){rp.ok=false;rpMsg='the Handy refused to play (result '+j.result+')'}else{rp.ok=true;rpMsg='Handy playing in sync'}status('Saved script: '+rpMsg,{replay:true})})
      .catch(e=>{if(!rp)return;rp.ok=false;rpMsg='Handy: '+e.message;status(rpMsg,{replay:true})})}}
