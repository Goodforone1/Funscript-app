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
chrome.runtime.onMessage.addListener(m=>{if(m.to==='page'&&m.type==='stop'){clearInterval(timer);timer=null}if(m.to==='page'&&m.type==='start'&&!timer){timer=setInterval(report,250);report()}});
timer=setInterval(report,250);report();
})();
