// Comic mode voices: reads the speech bubbles on this device (Tesseract), gives each character a voice from the
// phone or computer, and speaks the lines while the comic plays. Works with comic.js through window.FSComic.
{
const $=id=>document.getElementById(id),K=window.FSComic,A=window.FSApp,S=window.speechSynthesis,cl=(v,a,b)=>v<a?a:v>b?b:v;
const say=t=>{$('vmsg').textContent=t},COL=['#a03468','#23669b','#5d6661','#1f7a4d','#7a3aa8','#9a5a10','#0f7480','#b1392f'];
// a line on the page: {x,y,w,h (page widths; y from the top of the comic), s: text, c: character id, g: guessed}. Lines live in panel.t
let cast=[],picked=null,reading=false,voices=[],rateCal=1;try{rateCal=cl(+localStorage.getItem('fs-voice-cal')||1,.4,2.5)}catch(e){}
const fresh=()=>[{id:'w',n:'Woman',v:'',p:1.15,r:1},{id:'m',n:'Man',v:'',p:.8,r:1},{id:'n',n:'Narrator',v:'',p:1,r:1}];cast=fresh();
const who=id=>cast.find(c=>c.id===id)||cast[cast.length-1],on=()=>$('von').checked,lines=()=>K.panels.flatMap(p=>p.t||[]);

// ---------- natural voices (voices/worker.js): made ahead of time, kept on this device ----------
const NAT=[['af_heart','Heart','woman, warm'],['af_bella','Bella','woman, lively'],['af_nicole','Nicole','woman, whispery'],['af_sarah','Sarah','woman, calm'],['af_kore','Kore','woman, firm'],['bf_emma','Emma','woman, British'],['am_fenrir','Fenrir','man, strong'],['am_michael','Michael','man, steady'],['am_puck','Puck','man, playful'],['am_onyx','Onyx','man, deep'],['bm_george','George','man, British'],['bm_fable','Fable','man, storyteller']];
const nat=()=>$('vkind').value==='nat',SR=24000,mem=new Map();let wk=null,wid=0,wp=null,making=false,ac=null,src=null;
const natV=c=>NAT.some(v=>v[0]===c.nv)?c.nv:c.id==='w'?'af_heart':c.id==='m'?'am_fenrir':c.id==='n'?'bm_george':NAT[(cast.indexOf(c)*5+1)%NAT.length][0];
function script(s){let t=s.replace(/\s+/g,' ').trim();const L=t.replace(/[^A-Za-z]/g,'');if(L.length>1&&L.replace(/[^A-Z]/g,'').length>L.length*.6)t=t.toLowerCase().replace(/(^|[.!?…]\s+)([a-z])/g,(m,a,b)=>a+b.toUpperCase()).replace(/\bi\b/g,'I');
  t=t.replace(/\.{2,}/g,'…').replace(/([a-z])\1{3,}/gi,'$1$1$1').replace(/([!?])\1+/g,'$1').replace(/[~*_|<>\\]/g,' ').replace(/\s+/g,' ').trim();return /[.!?…,"”]$/.test(t)?t:t+'.'}
const pit=c=>cl(c.np||1,.85,1.18),ck=l=>{const c=l.cast||who(l.c);return [natV(c),pit(c),cl(c.r,.6,1.6),script(l.s)].join('|')},clip=l=>nat()?mem.get(ck(l)):null;
let vdb=null;const vopen=()=>vdb?Promise.resolve(vdb):new Promise((ok,no)=>{const q=indexedDB.open('fs-voice',1);q.onupgradeneeded=()=>q.result.createObjectStore('clips');q.onsuccess=()=>ok(vdb=q.result);q.onerror=()=>no(q.error)});
const vtx=(m,f)=>vopen().then(d=>new Promise((ok,no)=>{const t=d.transaction('clips',m),q=f(t.objectStore('clips'));t.oncomplete=()=>ok(q.result);t.onerror=t.onabort=()=>no(t.error)}));
async function recall(){if(!nat())return;for(const l of lines()){const k=ck(l);if(mem.has(k)||!sayable(l))continue;try{const b=await vtx('readonly',s=>s.get(k));if(b)mem.set(k,new Int16Array(b))}catch(e){break}}count();if(!K.playing())K.rebuild()}
const sayable=l=>/[A-Za-z0-9]/.test(l.s),todo=()=>lines().filter(l=>sayable(l)&&!clip(l));
function count(){const n=lines().filter(sayable).length,t=nat()?todo().length:0;$('vmake').hidden=!nat()||!n;$('vmake').textContent=making?'Stop making voices':t?`Make the voices (${t} line${t===1?'':'s'})`:'All voices ready';$('vmake').disabled=!making&&!t}
function one(l,note){if(!wk){wk=new Worker('voices/worker.js?v=1',{type:'module'});wk.onmessage=e=>{const m=e.data;if(m.type==='load')say(m.p<1?`Getting the natural voices… ${Math.round(m.p*100)}% (about 100 MB, once)`:'Starting the voices…');else if(wp&&wp.id===m.id){const w=wp;wp=null;m.type==='done'?w.ok(m.pcm):w.no(Error(m.error))}};wk.onerror=()=>{const w=wp;wp=null;w&&w.no(Error('worker'))}}
  const c=l.cast||who(l.c),k=ck(l),p=pit(c),speed=cl(cl(c.r,.6,1.6)/p,.5,2);return new Promise((ok,no)=>{wp={id:++wid,ok,no};wk.postMessage({id:wid,text:script(l.s),voice:natV(c),speed})}).then(async pcm=>{mem.set(k,pcm);try{await vtx('readwrite',s=>s.put(pcm.slice().buffer,k))}catch(e){}return pcm})}
function drop(){if(wk){wk.terminate();wk=null}const w=wp;wp=null;w&&w.no(Error('stopped'))}
const flag=v=>{try{v?localStorage.setItem('fs-voice-busy','1'):localStorage.removeItem('fs-voice-busy')}catch(e){}};
async function makeAll(){if(making){making=false;drop();return}let l=todo();if(!l.length)return;making=true;count();flag(1);if(tess){tess.terminate();tess=null}let lock=null;try{lock=await navigator.wakeLock?.request('screen')}catch(e){}
  const total=l.length;let n=0,fail=0,t0=0;try{while(making&&(l=todo().filter(x=>!x.bad)).length){const x=l[0];if(n)say(`Making voices… ${n} of ${total}${n>1?`, about ${Math.max(1,Math.round((performance.now()-t0)/(n)*l.length/60000))} min left`:''}. Keep the app open. Finished lines are kept.`);
      try{await one(x);if(!n)t0=performance.now()-1;n++;count()}catch(e){if(!making)break;if(e.message==='download'||e.message==='worker'||++fail>3)throw e;Object.defineProperty(x,'bad',{value:1,configurable:true,enumerable:false})}}
    say(making?`Voices ready for ${n} line${n===1?'':'s'}. Press Play.`:'Stopped. The finished lines are kept.')}
  catch(e){say(e.message==='download'?'The voices could not be downloaded. Check your connection and try again.':'The natural voices could not run on this device. Lines without one use the phone’s voice.')}
  finally{making=false;flag(0);lock?.release?.();if(!todo().length)drop();count();K.rebuild()}}
function wake(){try{ac=ac||new (window.AudioContext||window.webkitAudioContext)();if(ac.state!=='running')ac.resume()}catch(e){}return ac}
function playClip(pcm,p,done){const a=wake(),b=a.createBuffer(1,Math.max(1,pcm.length),SR),d=b.getChannelData(0);for(let i=0;i<pcm.length;i++)d[i]=pcm[i]/32768;const n=a.createBufferSource();n.buffer=b;n.playbackRate.value=p;n.connect(a.destination);src=n;n.onended=()=>{if(src===n)src=null;done()};n.start();return pcm.length/SR/p}
function quiet(){const n=src;src=null;if(n)try{n.onended=null;n.stop()}catch(e){}}

// ---------- the device's own voices ----------
const online=v=>v.localService===false;
function loadVoices(){if(!S)return;const l=S.getVoices();if(!l.length)return;voices=[...l].sort((a,b)=>(online(a)-online(b))||(!/^en/i.test(a.lang)-!/^en/i.test(b.lang))||a.name.localeCompare(b.name));renderCast()}
function voiceFor(c){const own=voices.find(v=>v.voiceURI===c.v);if(own)return own;const l=voices.filter(v=>!online(v)&&/^en/i.test(v.lang)),re=c.id==='w'?/samantha|zira|karen|moira|tessa|hazel|susan|victoria|female|aria|jenny/i:c.id==='m'?/\bdaniel|david|\bmark\b|aaron|arthur|\balex\b|\bmale|george|james|gordon/i:/samantha|daniel|serena|\balex\b/i;return l.find(v=>re.test(v.name))||l[0]||voices.find(v=>!online(v))||null} // never picks an online voice by itself: those send the text away
function clean(s){ // comics are lettered in capitals, which voices spell out letter by letter
  let t=s.replace(/\s+/g,' ').trim();const L=t.replace(/[^A-Za-z]/g,'');if(L.length>1&&L.replace(/[^A-Z]/g,'').length>L.length*.6)t=t.toLowerCase().replace(/(^|[.!?…]\s+)([a-z])/g,(m,a,b)=>a+b.toUpperCase()).replace(/\bi\b/g,'I');
  return t.replace(/([!?])\1+/g,'$1').replace(/\.{2,}|…/g,', ').replace(/([a-z])\1{3,}/gi,'$1$1$1').replace(/[~*_|<>\\]/g,' ')}
const est=l=>{const q=clip(l);if(q)return q.length/SR/pit(who(l.c))/1.1;const c=who(l.c),n=clean(l.s).length;return (.35+n/14.5+(l.s.match(/[.,!?…]/g)||[]).length*.12)/c.r*rateCal};
const need=p=>on()&&p.t&&p.t.length?.6+p.t.reduce((s,l)=>s+est(l)*1.12+.3,0):0;
let cur=null,queue=[],tok=0,wd=0;
function speak(l,done,test){const pcm=clip(l);if(pcm){const my=++tok;let over=false;const end=()=>{if(over||my!==tok)return;over=true;clearTimeout(wd);tok++;done&&done()};clearTimeout(wd);const s=playClip(pcm,pit(l.cast||who(l.c)),end);wd=setTimeout(end,s*1000+1500);return}
  const t=clean(l.s);if(!S||!/[A-Za-z0-9]/.test(t)){done&&done();return}
  const c=l.cast||who(l.c),u=new SpeechSynthesisUtterance(t),v=voiceFor(c),my=++tok,t0=performance.now();let began=0;if(v){u.voice=v;u.lang=v.lang}else u.lang='en-US';u.pitch=cl(c.p,.1,2);u.rate=cl(c.r,.5,2);
  const end=ok=>{if(my!==tok)return;clearTimeout(wd);tok++;if(ok&&began&&t.length>12){const real=(performance.now()-began)/1000,e=est({s:l.s,c:c.id})/rateCal/1;if(real>.3){rateCal=cl(rateCal*.7+(real/e)*.3,.4,2.5);try{localStorage.setItem('fs-voice-cal',rateCal)}catch(e){}}}done&&done()};
  u.onstart=()=>{began=performance.now()};u.onend=()=>end(true);u.onerror=e=>end(false);cur=u;clearTimeout(wd);wd=setTimeout(()=>{S.cancel();end(false)},(est({s:l.s,c:c.id})*2+4)*1000);S.speak(u)}
function hush(){tok++;clearTimeout(wd);queue=[];cur=null;light(null);quiet();if(S)S.cancel()}
function next(){if(cur||!queue.length)return;const l=queue.shift();cur=l;light(l);speak(l,()=>{cur=null;light(null);setTimeout(next,180)})}
// called by the player: (panel number, seconds into it). Starts at the right line after a pause or a jump
let at=-2;
function enter(i,into){if(!on()||(!S&&!nat()))return;if(i===at)return;const p=K.panels[i],jumped=i!==at+1;at=i;if(jumped)hush();if(queue.length>2)queue=[]; // too far behind: skip ahead rather than drift
  let t=.3;for(const l of p.t||[]){if(!jumped||t+est(l)*.5>=into)queue.push(l);t+=est(l)*1.12+.3}next()}
function halt(){at=-2;hush()}
function light(l){document.querySelectorAll('.vb').forEach(b=>b.classList.toggle('talk',!!l&&b._l===l))}

// ---------- reading the bubbles ----------
let tess=null;
async function ocr(){if(tess)return tess;if(!window.Tesseract)await new Promise((ok,no)=>{const s=document.createElement('script');s.src='tess/tesseract.min.js';s.onload=ok;s.onerror=()=>no(Error('load'));document.head.append(s)});
  const base=new URL('tess/',document.baseURI).href;const w=await Tesseract.createWorker('eng',1,{workerPath:base+'worker.min.js',corePath:base.replace(/\/$/,''),langPath:base.replace(/\/$/,''),workerBlobURL:false,errorHandler:()=>{}});
  await w.setParameters({tessedit_pageseg_mode:'11',preserve_interword_spaces:'1'});return tess=w}
function bubbles(ws){ // words -> rows -> bubbles, by how close they sit
  ws=ws.filter(w=>w.c>=45&&/[A-Za-z0-9?!…]/.test(w.s)&&w.h>8&&w.h<120);const out=[];
  ws.sort((a,b)=>a.y-b.y||a.x-b.x);const rows=[];
  for(const w of ws){const r=rows.find(r=>Math.abs((r.y+r.h/2)-(w.y+w.h/2))<Math.max(r.h,w.h)*.55&&w.x-(r.x+r.w)<Math.max(r.h,w.h)*1.6&&r.x-(w.x+w.w)<Math.max(r.h,w.h)*1.6);
    if(r){r.ws.push(w);const x=Math.min(r.x,w.x),y=Math.min(r.y,w.y);r.w=Math.max(r.x+r.w,w.x+w.w)-x;r.h=Math.max(r.y+r.h,w.y+w.h)-y;r.x=x;r.y=y}else rows.push({x:w.x,y:w.y,w:w.w,h:w.h,ws:[w]})}
  rows.sort((a,b)=>a.y-b.y);
  for(const r of rows){r.lh=r.h;const b=out.find(b=>{const ox=Math.min(b.x+b.w,r.x+r.w)-Math.max(b.x,r.x);return r.y-(b.y+b.h)<Math.max(b.lh,r.lh)*1.05&&r.y>b.y&&ox>Math.min(b.w,r.w)*.35&&r.lh<b.lh*1.9&&b.lh<r.lh*1.9});
    if(b){const x=Math.min(b.x,r.x);b.w=Math.max(b.x+b.w,r.x+r.w)-x;b.h=Math.max(b.y+b.h,r.y+r.h)-b.y;b.x=x;b.rows.push(r)}else out.push({x:r.x,y:r.y,w:r.w,h:r.h,lh:r.lh,rows:[r]})}
  return out.map(b=>{const all=b.rows.flatMap(r=>r.ws),c=all.reduce((s,w)=>s+w.c*w.s.length,0)/all.reduce((s,w)=>s+w.s.length,0);let s=b.rows.map(r=>r.ws.sort((p,q)=>p.x-q.x).map(w=>w.s).join(' ')).join('\n').replace(/([A-Za-z])-\n(?=[A-Za-z])/g,'$1').replace(/\n/g,' ').replace(/\|/g,'I');return {x:b.x,y:b.y,w:b.w,h:b.h,s,c}})
    .filter(b=>{const L=b.s.replace(/[^A-Za-z]/g,'').length;return L>=2&&L/b.s.replace(/\s/g,'').length>.55&&(b.c>=70||(b.c>=58&&L>=8))})}
// find the bubbles themselves: smooth light (or black) shapes with something written inside, and cut each one out clean
function shapes(c){
  const q=document.createElement('canvas'),k=Math.min(1,300/c.width),w=q.width=Math.round(c.width*k),h=q.height=Math.max(4,Math.round(c.height*k)),x=q.getContext('2d',{willReadFrequently:true});x.drawImage(c,0,0,w,h);const d=x.getImageData(0,0,w,h).data,out=[];
  for(const dark of[false,true]){const on=new Uint8Array(w*h),seen=new Uint8Array(w*h),st=new Int32Array(w*h);for(let i=0;i<w*h;i++){const a=d[i*4],b=d[i*4+1],e=d[i*4+2],mx=Math.max(a,b,e),mn=Math.min(a,b,e);on[i]=dark?mx<48:mn>212&&mx-mn<32}
    for(let s0=0;s0<w*h;s0++){if(!on[s0]||seen[s0])continue;let n=0,top=0;st[top++]=s0;seen[s0]=1;let x0=w,x1=0,y0=h,y1=0;const px=[];
      while(top){const i=st[--top],X=i%w,Y=(i/w)|0;px.push(i);n++;if(X<x0)x0=X;if(X>x1)x1=X;if(Y<y0)y0=Y;if(Y>y1)y1=Y;if(X&&on[i-1]&&!seen[i-1]){seen[i-1]=1;st[top++]=i-1}if(X<w-1&&on[i+1]&&!seen[i+1]){seen[i+1]=1;st[top++]=i+1}if(Y&&on[i-w]&&!seen[i-w]){seen[i-w]=1;st[top++]=i-w}if(Y<h-1&&on[i+w]&&!seen[i+w]){seen[i+w]=1;st[top++]=i+w}}
      const bw=x1-x0+1,bh=y1-y0+1,edges=(x0<=1)+(x1>=w-2)+(y0<=1)+(y1>=h-2);if(bw<w*.07||bh<w*.035||bw*bh>w*w*.45||edges>1||n<bw*bh*.32)continue;
      const L=new Int32Array(bh).fill(w),R=new Int32Array(bh).fill(-1);for(const i of px){const X=i%w,Y=((i/w)|0)-y0;if(X<L[Y])L[Y]=X;if(X>R[Y])R[Y]=X}let full=0;for(let Y=0;Y<bh;Y++)full+=Math.max(0,R[Y]-L[Y]+1);const hole=1-n/full;if(full<bw*bh*.5||hole<.015||hole>.62)continue;
      out.push({x:x0/k,y:y0/k,w:bw/k,h:bh/k,dark,L,R,x0,y0,k})}}
  return out}
function cut(c,b){const z=Math.max(1,Math.min(2,60/Math.max(20,b.h/3))),q=document.createElement('canvas'),P=14;q.width=Math.round(b.w*z)+P*2;q.height=Math.round(b.h*z)+P*2;const x=q.getContext('2d',{willReadFrequently:true});x.drawImage(c,b.x,b.y,b.w,b.h,P,P,q.width-P*2,q.height-P*2);
  const im=x.getImageData(0,0,q.width,q.height),d=im.data;for(let Y=0;Y<q.height;Y++){const r=Math.floor((Y-P)/z*b.k),ok=r>=0&&r<b.L.length&&Y>=P&&Y<q.height-P,l=ok?(b.L[r]-b.x0+.8)/b.k*z+P:1e9,e=ok?(b.R[r]-b.x0+.2)/b.k*z+P:-1;for(let X=0;X<q.width;X++){const i=(Y*q.width+X)*4;let v=255;if(X>l&&X<e){v=d[i]*.3+d[i+1]*.59+d[i+2]*.11;if(b.dark)v=255-v}d[i]=d[i+1]=d[i+2]=v;d[i+3]=255}}
  x.putImageData(im,0,0);return q}
const tidy=t=>t.replace(/([A-Za-z])-\n(?=[A-Za-z])/g,'$1').replace(/\s+/g,' ').replace(/\|/g,'I').replace(/^[^A-Za-z0-9"'“(]+|[^A-Za-z0-9.!?…"'”)~-]+$/g,'').trim();
async function readShapes(w,c){const out=[];await w.setParameters({tessedit_pageseg_mode:'6'});
  for(const b of shapes(c)){if(!reading)break;const {data}=await w.recognize(cut(c,b)),s=tidy(data.text||''),L=s.replace(/[^A-Za-z]/g,'').length;if(L>=2&&L/s.replace(/\s/g,'').length>.6&&(data.confidence>=62||(data.confidence>=48&&L>=8)))out.push({x:b.x,y:b.y,w:b.w,h:b.h,s,c:data.confidence})}
  await w.setParameters({tessedit_pageseg_mode:'11'});return out}
const order=l=>{const rtl=$('vrtl').checked;return l.sort((a,b)=>{const over=Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y);return over>Math.min(a.h,b.h)*.5?(rtl?b.x-a.x:a.x-b.x):a.y-b.y})};
async function read(){
  if(reading){reading=false;return}if(!K.panels.length)return;reading=true;$('vread').textContent='Stop reading';const job=K.panels;let n=0;const got=[];
  try{say('Loading the text reader (about 7 MB the first time)…');const w=await ocr();let faces=A.idle();if(faces)try{say('Loading the AI that finds faces…');await A.loadDet()}catch(e){faces=false}
    let last='m';
    for(let i=0;i<job.length;i++){if(!reading||K.panels!==job)throw Error('stopped');say(`Reading panel ${i+1} of ${job.length}… ${n} line${n===1?'':'s'} so far`);
      const p=job[i],W=1100,c=await K.picture(p.a,p.b,W);const found=await readShapes(w,c),{data}=await w.recognize(c),ws=[],inside=x=>found.some(b=>{const X=(x.bbox.x0+x.bbox.x1)/2,Y=(x.bbox.y0+x.bbox.y1)/2;return X>b.x-8&&X<b.x+b.w+8&&Y>b.y-8&&Y<b.y+b.h+8});for(const x of data.words||[])if(!inside(x))ws.push({s:x.text.trim(),c:x.confidence,x:x.bbox.x0,y:x.bbox.y0,w:x.bbox.x1-x.bbox.x0,h:x.bbox.y1-x.bbox.y0});
      const bs=found.concat(bubbles(ws).filter(b=>b.c>=80&&b.s.replace(/[^A-Za-z]/g,'').length>=4));let fs=[];if(bs.length&&faces)try{const q=document.createElement('canvas'),k=480/W;q.width=480;q.height=Math.max(8,Math.round(c.height*k));q.getContext('2d').drawImage(c,0,0,q.width,q.height);fs=(await A.scan(q)).faces.map(f=>({f:f.f,x:f.x/k,y:f.y/k,w:f.w/k}))}catch(e){}
      const ls=order(bs.map(b=>{let best=null,bd=W*.75;for(const f of fs){const d=Math.hypot(f.x-(b.x+b.w/2),f.y-(b.y+b.h));if(d<bd){bd=d;best=f}}return {x:b.x/W,y:p.a+b.y/W,w:b.w/W,h:b.h/W,s:b.s,c:best?(best.f?'w':'m'):'',g:1}}));
      for(const l of ls){if(!l.c)l.c=last==='w'?'m':'w';last=l.c}got.push(ls);n+=ls.length;await new Promise(r=>setTimeout(r))}
    K.mark();const keep=job.map(p=>(p.t||[]).filter(l=>!l.g)); // lines you fixed stay
    job.forEach((p,i)=>{p.t=order(got[i].filter(l=>!keep[i].some(k=>Math.abs(k.y-l.y)<.05&&Math.abs(k.x-l.x)<.12)).concat(keep[i]))});
    $('von').checked=true;ui();say(n?`Found ${n} line${n===1?'':'s'}. The speakers are guesses: tap a bubble to change who says it or fix a word.${nat()?' Then press Make the voices.':''}`:'No readable text found. Fancy or very small lettering can be hard to read.')}
  catch(e){say(e.message==='stopped'?'Stopped. Nothing was changed.':'The text reader could not run here. Check your connection and try again.')}
  finally{reading=false;$('vread').textContent='Read the bubbles'}}

// ---------- on screen ----------
function draw(){const h=K.height()||1,box=$('cvoices');box.replaceChildren();if(!on())return;K.panels.forEach((p,i)=>(p.t||[]).forEach(l=>{const b=document.createElement('button'),c=who(l.c),n=cast.indexOf(c);b.type='button';b.className='vb'+(l===picked?' sel':'');b._l=l;b.style.cssText=`left:${cl(l.x-.012,0,1)*100}%;top:${(l.y-.012)/h*100}%;width:${(l.w+.024)*100}%;height:${(l.h+.024)/h*100}%;--vc:${COL[n%COL.length]}`;b.setAttribute('aria-label',`${c.n}: ${l.s}`);const t=document.createElement('span');t.textContent=c.n;b.append(t);b.onclick=e=>{e.stopPropagation();if(!K.playing())choose(l)};box.append(b)}))}
function choose(l){picked=l;$('vedit').hidden=!l;$('cpanelbar').hidden=!!l;draw();if(!l)return;$('vtext').value=l.s;$('vwho').replaceChildren(...cast.map(c=>{const b=document.createElement('button');b.textContent=c.n;b.setAttribute('aria-pressed',l.c===c.id);b.onclick=()=>{K.mark();l.c=c.id;l.g=0;K.rebuild();choose(l);recall()};return b}))}
$('vtext').onchange=()=>{if(picked){K.mark();picked.s=$('vtext').value;picked.g=0;K.rebuild();draw();recall()}};
$('vhear').onclick=()=>{if(picked){picked.s=$('vtext').value;hear(picked)}};$('vdone').onclick=()=>choose(null);
$('vdel').onclick=()=>{if(!picked)return;K.mark();for(const p of K.panels)if(p.t)p.t=p.t.filter(l=>l!==picked);choose(null);K.rebuild()};
async function hear(l){hush();wake();if(nat()&&!clip(l)&&!making){say('Making that line…');try{await one(l);say('');count()}catch(e){say(e.message==='download'?'The voices could not be downloaded. Check your connection.':'The natural voices could not run here, so this is the phone’s voice.')}}speak(l)}
function renderCast(){const box=$('vcast');box.replaceChildren(...cast.map((c,i)=>{const d=document.createElement('div');d.className='vc';d.style.borderColor=COL[i%COL.length];
  const n=document.createElement('input');n.type='text';n.value=c.n;n.maxLength=30;n.setAttribute('aria-label','Character name');n.onchange=()=>{c.n=n.value.trim()||'Character';draw()};
  const s=document.createElement('select');s.setAttribute('aria-label','Voice for '+c.n);const au=voiceFor(c);s.append(new Option('Automatic'+(au&&!c.v?` (${au.name.replace(/ - .*/,'')})`:''),''));voices.forEach(v=>s.append(new Option(`${v.name.replace(/ - .*/,'')} · ${v.lang}${online(v)?' · online, sends the text':''}`,v.voiceURI)));s.value=voices.some(v=>v.voiceURI===c.v)?c.v:'';s.onchange=()=>{c.v=s.value;K.rebuild()};
  if(nat()){s.replaceChildren(...NAT.map(v=>new Option(`${v[1]} · ${v[2]}`,v[0])));s.value=natV(c);s.onchange=()=>{c.nv=s.value;recall()}}
  const sl=(k,l,a,b)=>{const w=document.createElement('label'),r=document.createElement('input');r.type='range';r.min=a;r.max=b;r.step=.05;r.value=c[k]??1;w.append(l,r);r.oninput=()=>{c[k]=+r.value};r.onchange=()=>{K.rebuild();recall()};return w};
  const row=document.createElement('div');row.className='row';const t=document.createElement('button');t.textContent='Hear';t.onclick=()=>hear({s:`Hi, I'm ${c.n}. This is how I sound.`,c:c.id});row.append(t);
  if(cast.length>1){const x=document.createElement('button');x.textContent='Remove';x.onclick=()=>{cast=cast.filter(q=>q!==c);lines().forEach(l=>{if(l.c===c.id)l.c=cast[0].id});renderCast();draw();K.rebuild()};row.append(x)}
  d.append(n,s,nat()?sl('np','Pitch',.85,1.18):sl('p','Pitch',.3,1.8),sl('r','Speed',.6,1.6),row);return d}))}
$('vadd').onclick=()=>{cast.push({id:'x'+Date.now().toString(36),n:'Character '+(cast.length+1),v:'',p:1,r:1});renderCast()};
function ui(){$('vbody').hidden=!on();draw();K.rebuild();count();recall()}
$('vkind').onchange=()=>{renderCast();ui();say(nat()?'Sounds much more human. The voices are made on this device before you play, which takes a while.':'')};$('vmake').onclick=makeAll;
$('von').onchange=()=>{if(!on())choose(null);ui()};$('vread').onclick=read;$('vrtl').onchange=()=>{K.panels.forEach(p=>p.t&&order(p.t));K.rebuild()};
window.FSVoice={need,enter,halt,draw(){if(picked&&!lines().includes(picked)){picked=null;$('vedit').hidden=true;$('cpanelbar').hidden=false}draw()},has:()=>on()&&lines().length>0,
  prime(){if(on())wake();if(on()&&S){halt();const u=new SpeechSynthesisUtterance(' ');u.volume=0;S.speak(u)}}, // phones only allow speech that starts from a tap
  state:()=>({cast,kind:$('vkind').value,on:on(),rtl:$('vrtl').checked}),load(s){cast=s&&s.cast&&s.cast.length?s.cast:fresh();$('von').checked=!!(s&&s.on);$('vkind').value=s&&s.kind||'nat';making=false;$('vrtl').checked=!!(s&&s.rtl);choose(null);renderCast();ui();say('')}};
if(S){loadVoices();S.addEventListener?S.addEventListener('voiceschanged',loadVoices):S.onvoiceschanged=loadVoices}renderCast();ui();
try{if(localStorage.getItem('fs-voice-busy')){flag(0);say('Making voices was cut off last time, maybe because the phone ran low on memory. Finished lines were kept: open your comic and press Make the voices to go on.')}}catch(e){}
}
