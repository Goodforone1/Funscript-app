// Funscript Live — Comic mode on the page you have open: finds the comic's pictures, looks at them screen by
// screen, tags a pace for each panel, then scrolls the page while the Handy follows. Saves the tags, never the pictures.
(()=>{
const api=window.__fsPace;if(!api)return;if(window.__fsComic)return;
const L={pause:'Pause',slow:'Slow',medium:'Medium',fast:'Fast',build:'Build up'},C={pause:'#5d6661',slow:'#23669b',medium:'#1f7a4d',fast:'#c0271f',build:'#7a3aa8'},ORDER=Object.keys(L);
const cl=(v,a,b)=>v<a?a:v>b?b:v,wait=ms=>new Promise(r=>setTimeout(r,ms)),key='comic:'+location.origin+location.pathname+location.search;
let pics=[],panels=[],scanning=false,playing=false,sec=7,mode='normal',raf=0;
const slot=api.slot;slot.innerHTML=`<div class="b"><button class="read" style="grid-column:1/-1">Read page (AI)</button><button class="play" style="grid-column:1/-1" disabled>Play page</button></div>
<div class="g"><button class="t-" aria-label="Less time per screen">−</button><span class="tv">7 s a screen</span><button class="t+" aria-label="More time per screen">+</button></div>
<select class="m" aria-label="How much it catches"><option value="careful">Only when sure</option><option value="normal" selected>Normal</option><option value="more">Catch more</option></select>`;
const $=c=>slot.querySelector('.'+CSS.escape(c)),say=api.say;
// ---------- the comic's pictures ----------
function find(){const out=[];for(const e of document.querySelectorAll('img,canvas')){const r=e.getBoundingClientRect();if(r.width<Math.min(280,innerWidth*.6)||r.height<120||getComputedStyle(e).visibility==='hidden')continue;out.push({e,w:r.width,c:r.left+r.width/2,area:r.width*r.height})}
  if(!out.length)return [];const big=out.slice().sort((a,b)=>b.area-a.area)[0];return out.filter(p=>Math.abs(p.c-big.c)<big.w*.2&&p.w>big.w*.6).map(p=>p.e)}
const box=()=>pics.find(e=>e.isConnected)?.getBoundingClientRect()||{left:0,width:1,top:0};
const colW=()=>Math.max(1,...pics.slice(0,4).map(e=>e.getBoundingClientRect().width));
let sc=null;const scroller=()=>{for(let e=pics[0]?.parentElement;e&&e!==document.body&&e!==document.documentElement;e=e.parentElement)if(/auto|scroll/.test(getComputedStyle(e).overflowY)&&e.scrollHeight>e.clientHeight+50)return e;return document.scrollingElement||document.documentElement};
const move=dy=>sc.scrollTo({top:sc.scrollTop+dy,behavior:'instant'});
const at=([i,f])=>{const r=(pics[i]||pics[pics.length-1]).getBoundingClientRect();return r.top+r.height*f}; // a saved spot (picture, how far down it) -> where it is on screen now
const spot=y=>{let best=[0,0],bd=1e9;pics.forEach((e,i)=>{const r=e.getBoundingClientRect(),d=y<r.top?r.top-y:y>r.bottom?y-r.bottom:0;if(d<bd-.01){bd=d;best=[i,cl((y-r.top)/Math.max(1,r.height),0,1)]}});return best};
// ---------- reading ----------
function runs(flat){ // drawn stretches split by blank rows; the same idea as in the web app. flat: one entry per 1/100 of the width
  let r=[],s=null,gap=null;for(let i=0;i<flat.length;i++){if(flat[i]){if(gap==null)gap=i;if(s!=null&&i-gap>3){r.push([s,gap]);s=null}}else{if(s==null)s=i;gap=null}}if(s!=null)r.push([s,gap??flat.length]);
  for(let i=0;i<r.length;){if(r[i][1]-r[i][0]>=22||r.length===1){i++;continue}const u=i?r[i][0]-r[i-1][1]:900,d=i<r.length-1?r[i+1][0]-r[i][1]:900;if(Math.min(u,d)>35){if(r[i][1]-r[i][0]<8)r.splice(i,1);else i++;continue}if(u<=d)r[i-1][1]=r[i][1];else r[i+1][0]=r[i][0];r.splice(i,1);i=Math.max(0,i-1)}
  const out=[];for(const [a,b] of r){const n=b-a>220?Math.ceil((b-a)/160):1;for(let i=0;i<n;i++)out.push([a+(b-a)*i/n,a+(b-a)*(i+1)/n])}return out}
async function read(){
  if(scanning){scanning=false;return}stopPlay();pics=find();if(!pics.length){say('No comic pictures found here. Finish any check or sign-in on the page, then press Read again.',true);return}
  scanning=true;$('read').textContent='Stop reading';$('play').disabled=true;sc=scroller();const y0=sc.scrollTop,caps=[];
  try{say('Loading the AI…');move(pics[0].getBoundingClientRect().top);await wait(300);let last=0,n=0;
    for(;;){
      if(!scanning)throw Error('stopped');if(document.hidden)throw Error('Stopped: keep this tab in front while it reads.');
      const now=find();for(const e of now)if(!pics.includes(e))pics.push(e);pics=pics.filter(e=>e.isConnected).sort((a,b)=>a.compareDocumentPosition(b)&4?-1:1);
      const inView=pics.filter(e=>{const r=e.getBoundingClientRect();return r.bottom>-50&&r.top<innerHeight+50});
      for(let i=0;i<25&&inView.some(e=>e.tagName==='IMG'&&!(e.complete&&e.naturalWidth>1));i++)await wait(120);
      api.hide(true);layer.style.visibility='hidden';await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));await wait(Math.max(80,560-(Date.now()-last)));last=Date.now();
      const w=colW(),b=box(),end=pics[pics.length-1].getBoundingClientRect().bottom,x=Math.max(0,b.left),y=Math.max(0,pics[0].getBoundingClientRect().top),crop={x,y,w:Math.min(innerWidth-x,w),h:Math.min(innerHeight,end)-y},base=pics[0].getBoundingClientRect().top;
      const p=crop.h>20?await chrome.runtime.sendMessage({to:'bg',type:'snap',crop,vw:innerWidth}):null;api.hide(false);layer.style.visibility='';
      if(crop.h>20&&!(p&&p.ok))throw Error(p&&p.error||'The page could not be read. Reload it and try again.');if(p){caps.push({a:(crop.y-base)/w*100,k:100*crop.h/w/p.flat.length,flat:p.flat,v:p.v,e:p.e,h:crop.h/w*100,mid:(innerHeight/2-base)/w*100})}
      say(`Reading… ${++n} screen${n===1?'':'s'}, picture ${Math.max(1,pics.findIndex(e=>e.getBoundingClientRect().bottom>innerHeight/2)+1||pics.length)} of ${pics.length}`);
      if(end<=innerHeight+4)break;const t=sc.scrollTop;move(Math.min(innerHeight*.6,end-innerHeight+2));await wait(60);if(Math.abs(sc.scrollTop-t)<2)break;if(n>600)break}
    // join the screens: each row comes from the screen where it was nearest the middle, so sticky bars don't get in the way
    if(!caps.length)throw Error('The pictures were not on screen. Try Read page again.');
    const len=Math.ceil(Math.max(...caps.map(c=>c.a+c.h))),flat=new Uint8Array(len),dist=new Float32Array(len).fill(1e9);
    for(const c of caps)for(let i=0;i<c.flat.length;i++){const q=Math.round(c.a+i*c.k);if(q<0||q>=len)continue;const d=Math.abs(q-c.mid);if(d<dist[q]){dist[q]=d;flat[q]=+c.flat[i]}}
    const w=colW(),base=pics[0].getBoundingClientRect().top,old=panels.filter(p=>p.u);
    let ps=runs(flat).map(([a,b])=>{const v=Array(18).fill(0);let e=0,m=0;for(const c of caps){const o=Math.min(b,c.a+c.h)-Math.max(a,c.a);if(o<=0||o<Math.min(b-a,c.h)*.45)continue;for(let k=0;k<18;k++)v[k]=Math.max(v[k],c.v[k]);if(o>m){m=o;e=c.e}}
      return {a:spot(base+a/100*w),b:spot(base+b/100*w),h:(b-a)/100,p:null,v,e}});
    for(const o of old){const q=ps.find(p=>p.a[0]===o.a[0]&&Math.abs(p.a[1]-o.a[1])<.03);if(q){q.p=o.p;q.u=1}}
    guess(ps);save();
  }catch(e){say(e.message==='stopped'?'Stopped reading.':e.message,e.message!=='stopped')}
  finally{scanning=false;api.hide(false);layer.style.visibility='';$('read').textContent='Read page (AI)';$('play').disabled=!panels.length;sc.scrollTo({top:y0,behavior:'instant'});tags()}}
function guess(ps){const g=window.__fsRules.applyGuess(ps,mode);panels=g.panels;tags();const n=panels.filter(p=>p.p!=='pause').length;say(g.any?`${panels.length} panels, ${n} with movement. Click a tag on the page to change it.`:'It didn’t recognise anything here. Try Catch more, or click the tags to set them.')}
// ---------- tags on the page ----------
const layer=document.createElement('div'),lr=layer.attachShadow({mode:'closed'});layer.style.cssText='all:initial;position:fixed;inset:0;z-index:2147483646;pointer-events:none';
lr.innerHTML='<style>button{position:absolute;pointer-events:auto;border:0;border-radius:0 0 8px 0;color:#fff;font:600 13px system-ui,sans-serif;padding:5px 10px;cursor:pointer}button:focus-visible{outline:3px solid #fff}</style><div></div>';const box2=lr.querySelector('div');
function tags(){if(!panels.length||!api.isOpen()){layer.remove();return}if(!layer.isConnected)document.documentElement.append(layer);box2.replaceChildren(...panels.map((p,i)=>{const b=document.createElement('button');b.textContent=`${i+1} · ${L[p.p||'pause']}${p.g?' (guess)':''}`;b.style.background=C[p.p||'pause'];b.onclick=e=>{if(!e.isTrusted)return;p.p=ORDER[(ORDER.indexOf(p.p||'pause')+1)%5];p.u=1;p.g=0;save();tags()};return b}));place()}
function place(){if(!layer.isConnected)return;const x=Math.max(0,box().left);panels.forEach((p,i)=>{const b=box2.children[i],y=at(p.a);if(!b)return;const on=y>-40&&y<innerHeight;b.style.display=on?'':'none';if(on){b.style.left=x+'px';b.style.top=y+'px'}})}
addEventListener('scroll',place,{capture:true,passive:true});addEventListener('resize',place);setInterval(place,600);
// ---------- playing ----------
function stopPlay(quiet){if(!playing)return;playing=false;cancelAnimationFrame(raf);$('play').textContent='Play page';if(!quiet)api.go('pause')}
function play(){
  if(playing){stopPlay();return}if(!panels.length)return;sc=scroller();playing=true;$('play').textContent='Pause page';const mid=innerHeight/2;
  let i=panels.findIndex(p=>at(p.b)>mid);if(i<0)i=0;let t0=0,d=0,d0=0,sent='';const need=k=>Math.max(2,panels[k].h/(innerHeight/colW())*sec)*1000;
  const goal=f=>{const a=at(panels[i].a),b=at(panels[i].b);return b-a<=innerHeight*.95?(a+b)/2:a+mid-20+(b-a-innerHeight+40)*f};
  const enter=now=>{t0=now;d=need(i);d0=goal(0)-innerHeight/2;const p=panels[i].p||'pause';if(p!==sent){sent=p;let ms=0;if(p==='build')for(let k=i;k<panels.length&&panels[k].p==='build';k++)ms+=need(k);api.go(p,ms)}};
  const step=now=>{if(!playing)return;if(!t0)enter(now);if(now-t0>=d){if(i>=panels.length-1){stopPlay();say('End of the page.');return}i++;enter(now)}
    const f=(now-t0)/d,e=Math.min(1,(now-t0)/Math.min(700,d/3)),s=e*e*(3-2*e),dy=goal(f)-innerHeight/2-d0*(1-s);if(Math.abs(dy)>=.5)move(dy);place();raf=requestAnimationFrame(step)};raf=requestAnimationFrame(step)}
for(const n of['wheel','touchmove'])addEventListener(n,e=>{if(playing&&e.isTrusted){stopPlay();say('Paused because you scrolled. Press Play page to go on.')}},{passive:true,capture:true});
api.onManual=p=>{if(playing)stopPlay(true)};api.onStop=()=>stopPlay(true);api.onClose=()=>{scanning=false;stopPlay(true);layer.remove()};api.onOpen=()=>tags();
// ---------- saved tags ----------
async function save(){try{const all=(await chrome.storage.local.get('comics')).comics||{};all[key]={n:pics.length,panels,sec,mode,saved:Date.now(),title:document.title};const ks=Object.keys(all).sort((a,b)=>all[b].saved-all[a].saved);for(const k of ks.slice(60))delete all[k];await chrome.storage.local.set({comics:all})}catch(e){}}
$('read').onclick=e=>{if(e.isTrusted)read()};$('play').onclick=e=>{if(e.isTrusted)play()};
const showSec=()=>$('tv').textContent=sec+' s a screen';$('t-').onclick=()=>{sec=cl(sec-1,3,25);showSec();save()};$('t+').onclick=()=>{sec=cl(sec+1,3,25);showSec();save()};
$('m').onchange=()=>{mode=$('m').value;if(panels.some(p=>p.v)){guess(panels);save()}};
window.__fsComic={async start(auto){tags();for(let i=0;i<(auto?20:1);i++){pics=find();if(pics.length)break;await wait(500)}
  const s=((await chrome.storage.local.get('comics')).comics||{})[key];if(s&&!panels.length&&s.panels.length&&pics.length){panels=s.panels;sec=s.sec;mode=s.mode;$('m').value=mode;showSec();$('play').disabled=false;sc=scroller();tags();say('Loaded your saved tags for this page. Press Play page.');return}
  if(auto&&!panels.length)read();else if(!panels.length)say('Press Read page and it will scroll through once.')}};
})();
