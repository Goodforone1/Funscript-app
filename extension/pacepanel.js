// Funscript Live — the floating pace buttons. Sits on top of the page you're reading; it doesn't read or change the page.
(()=>{
if(window.__fsPace){window.__fsPace.show();return}
const IDLE=5*60000,host=document.createElement('div'),root=host.attachShadow({mode:'closed'});
host.style.cssText='all:initial;position:fixed;right:16px;bottom:16px;z-index:2147483647';
root.innerHTML=`<style>
*{box-sizing:border-box}.p{width:172px;background:#171c19;color:#eef3ef;border:1px solid #55615a;border-radius:12px;padding:8px;font:14px/1.3 system-ui,sans-serif;display:grid;gap:6px;user-select:none}
.h{display:flex;align-items:center;gap:6px;cursor:grab;touch-action:none;font-weight:600;padding-left:4px}.h span{flex:1}
button{font:600 14px system-ui,sans-serif;min-height:36px;border-radius:8px;border:1px solid #55615a;background:#28302b;color:#eef3ef;cursor:pointer;padding:0 8px}
button:hover{background:#354039}button:focus-visible{outline:2px solid #7bd1a8;outline-offset:1px}
.b{display:grid;grid-template-columns:1fr 1fr;gap:6px}.b [data-p=pause]{grid-column:1/-1;min-height:44px}.b [data-p=build]{grid-column:1/-1}
button.on{background:#4cc38a;border-color:#4cc38a;color:#07140d}.x{min-height:28px;width:30px;padding:0}
.c{display:grid;gap:6px}.c:not(:empty){border-top:1px solid #3a443e;padding-top:6px}select{font:14px system-ui,sans-serif;min-height:34px;width:100%;border-radius:8px;background:#28302b;color:#eef3ef;border:1px solid #55615a}button:disabled{opacity:.45}.p{max-height:calc(100vh - 24px);overflow:auto}.g{display:grid;grid-template-columns:36px 1fr 36px;gap:6px;align-items:center;text-align:center}.s{font-size:13px;color:#b5c0b9;min-height:34px;padding:0 4px}.s.err{color:#ff9d94}
</style><div class="p" role="group" aria-label="Handy pace"><div class="h"><span>Pace</span><button class="x" aria-label="Close">✕</button></div>
<div class="b"><button data-p="pause" class="on">Pause</button><button data-p="slow">Slow</button><button data-p="medium">Medium</button><button data-p="fast" style="grid-column:1/-1">Fast</button><button data-p="build">Build up (1 min)</button></div>
<div class="g"><button data-g="-1" aria-label="Slower">−</button><span class="v">100%</span><button data-g="1" aria-label="Faster">+</button></div>
<div class="c"></div><div class="s" role="status">Tap a pace. Alt+1 to 5 also work.</div></div>`;
const $=q=>root.querySelector(q),send=m=>{try{chrome.runtime.sendMessage({to:'bg',...m}).catch(()=>{})}catch(e){say('The extension was updated. Reload this page.',true)}};
const say=(t,e)=>{$('.s').textContent=t;$('.s').classList.toggle('err',!!e)};let gain=1,cur='pause',seen=Date.now(),open=false;
const mark=p=>root.querySelectorAll('[data-p]').forEach(b=>b.classList.toggle('on',b.dataset.p===p));
const go=(p,ms)=>{seen=Date.now();cur=p;mark(p);say(p==='pause'?'Pausing…':'Sending…');send({type:'pace',p,gain,ms})},tap=p=>{api.onManual&&api.onManual(p);go(p)};
root.addEventListener('click',e=>{if(!e.isTrusted)return;const b=e.target.closest('button');if(!b)return;
  if(b.closest('.c'))return;if(b.dataset.p)tap(b.dataset.p);else if(b.dataset.g){gain=Math.max(.5,Math.min(1.4,Math.round((gain+.1*b.dataset.g)*10)/10));$('.v').textContent=Math.round(gain*100)+'%';send({type:'pace',gain})}else api.close()});
const KEYS=['pause','slow','medium','fast','build'];
addEventListener('keydown',e=>{if(!open||!e.isTrusted||!e.altKey||e.ctrlKey||e.metaKey)return;const m=/^Digit([1-5])$/.exec(e.code);if(m){e.preventDefault();e.stopPropagation();tap(KEYS[m[1]-1])}},true);
// drag by the title
let d=null;const h=$('.h');h.onpointerdown=e=>{if(e.target.closest('button'))return;const r=host.getBoundingClientRect();d=[e.clientX-r.left,e.clientY-r.top];h.setPointerCapture(e.pointerId)};
h.onpointermove=e=>{if(!d)return;const r=host.getBoundingClientRect();Object.assign(host.style,{right:'auto',bottom:'auto',left:Math.max(0,Math.min(innerWidth-r.width,e.clientX-d[0]))+'px',top:Math.max(0,Math.min(innerHeight-r.height,e.clientY-d[1]))+'px'})};h.onpointerup=h.onpointercancel=()=>d=null;
// safety: stop when you leave the tab or nothing has happened for five minutes
for(const n of['scroll','pointermove','pointerdown','keydown','wheel'])addEventListener(n,()=>{seen=Date.now()},{capture:true,passive:true});
document.addEventListener('visibilitychange',()=>{if(document.hidden){api.onStop&&api.onStop();if(cur!=='pause')go('pause')}});addEventListener('pagehide',()=>{if(cur!=='pause')send({type:'pace',p:'pause'})});
setInterval(()=>{if(cur!=='pause'&&Date.now()-seen>IDLE){api.onStop&&api.onStop();go('pause');setTimeout(()=>say('Paused: nothing happened for 5 minutes.'),900)}},5000);
chrome.runtime.onMessage.addListener(m=>{if(m.to!=='page'||m.type!=='paceState')return;if(m.want===cur||m.err||m.force){if(m.force&&api.onStop)api.onStop();cur=m.want;mark(cur);say(m.text,m.err)}});
const api=window.__fsPace={go,say,slot:$('.c'),isOpen:()=>open,hide(h){host.style.visibility=h?'hidden':''},show(){open=true;document.documentElement.append(host);api.onOpen&&api.onOpen()},close(){open=false;api.onClose&&api.onClose();cur='pause';mark(cur);send({type:'paceClose'});host.remove()}};api.show();
})();
