// Funscript Live — runs inside the web page. Finds the video you're watching and tells the extension where it
// is on screen and what time it's at. It never changes the page.
(()=>{
if(window.__fsLive)return;window.__fsLive=true;
const pick=()=>{let best=null,ba=0;
  for(const v of document.querySelectorAll('video')){const r=v.getBoundingClientRect(),a=Math.max(0,Math.min(r.right,innerWidth)-Math.max(r.left,0))*Math.max(0,Math.min(r.bottom,innerHeight)-Math.max(r.top,0));
    const sc=a*(v.paused?.5:1)*(v.readyState>=2?1:.2);if(sc>ba){ba=sc;best=v}}
  return best};
let timer=null,lastV=null;
function report(){
  const v=pick();if(!v){chrome.runtime.sendMessage({to:'off',type:'video',none:true,top:window===window.top}).catch(()=>{});return}
  if(v!==lastV){lastV=v;for(const ev of ['play','pause','seeked','ratechange','ended'])v.addEventListener(ev,()=>report())}
  const r=v.getBoundingClientRect(),vw=v.videoWidth||r.width,vh=v.videoHeight||r.height;
  // the picture inside the element (letterboxing with object-fit: contain)
  const s=Math.min(r.width/vw,r.height/vh),pw=vw*s,ph=vh*s,rect={x:r.left+(r.width-pw)/2,y:r.top+(r.height-ph)/2,w:pw,h:ph};
  chrome.runtime.sendMessage({to:'off',type:'video',top:window===window.top,rect,vw:innerWidth,vh:innerHeight,dpr:devicePixelRatio,
    t:v.currentTime,paused:v.paused||v.ended,rate:v.playbackRate,dur:v.duration||0,at:Date.now(),title:document.title,url:location.href}).catch(()=>{})}
// the level bar on the video: where the Handy should be (same idea as the bar in the web app's editor)
let bar=null,barFill=null,barTxt=null,barHide=0;
function ensureBar(){
  const host=document.fullscreenElement||document.webkitFullscreenElement||document.documentElement;
  if(bar&&bar.parentNode!==host){bar.remove();bar=null}
  if(bar)return;bar=document.createElement('div');bar.setAttribute('aria-hidden','true');
  bar.style.cssText='position:fixed;z-index:2147483647;pointer-events:none;width:16px;border-radius:8px;background:rgba(0,0,0,.55);border:1px solid rgba(255,255,255,.6);overflow:hidden;transition:opacity .3s';
  barFill=document.createElement('div');barFill.style.cssText='position:absolute;left:0;right:0;bottom:0;height:0;background:#3ecf8e;transition:height 60ms linear';
  barTxt=document.createElement('div');barTxt.style.cssText='position:fixed;z-index:2147483647;pointer-events:none;font:600 11px/1.2 system-ui,sans-serif;color:#fff;background:rgba(0,0,0,.6);padding:3px 6px;border-radius:6px;white-space:nowrap';
  bar.append(barFill);host.append(bar,barTxt)}
function showBar(m){
  const v=pick();if(!v)return;ensureBar();const r=v.getBoundingClientRect(),h=Math.max(80,Math.min(r.height*.6,360)),x=Math.min(innerWidth-26,r.right-26),y=r.top+(r.height-h)/2;
  Object.assign(bar.style,{left:x+'px',top:y+'px',height:h+'px',opacity:'1'});
  barFill.style.height=(m.pos==null?0:Math.max(0,Math.min(100,m.pos)))+'%';barFill.style.background=m.on?'#3ecf8e':'#888';
  barTxt.textContent=m.label||'';Object.assign(barTxt.style,{left:Math.max(4,x-140)+'px',top:Math.max(4,y-24)+'px',opacity:m.label?'1':'0'});
  clearTimeout(barHide);barHide=setTimeout(()=>{if(bar){bar.style.opacity='0';barTxt.style.opacity='0'}},2500)}
chrome.runtime.onMessage.addListener(m=>{if(m.to==='page'&&m.type==='pos'){const v=pick();if(v){const r=v.getBoundingClientRect();if(r.width*r.height>innerWidth*innerHeight*.15)showBar(m)}}}); // only the frame with the main video shows it
chrome.runtime.onMessage.addListener(m=>{if(m.to==='page'&&m.type==='stop'){clearInterval(timer);timer=null}if(m.to==='page'&&m.type==='start'&&!timer){timer=setInterval(report,250);report()}});
timer=setInterval(report,250);report();
})();
