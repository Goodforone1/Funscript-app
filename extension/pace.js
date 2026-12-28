// Funscript Live — pace buttons (worker side, loaded after offscreen.js). The Handy strokes by itself at a set
// speed (its own "alternating" mode, HAMP), so a tap on the page only has to send a command or two.
const PACE={slow:22,medium:45,fast:70,build:[20,75]},BUILD_MS=60000,BUILD_STEP=4000; // % of the Handy's top speed
let pc={want:'pause',gain:1,since:0,bms:BUILD_MS,moving:false,ready:false,slide:null,busy:false,dirty:false,vel:-1,range:'',timer:0};
const paceTell=(text,err)=>chrome.runtime.sendMessage({to:'bg',type:'paceState',p:pc.moving?pc.want:'pause',want:pc.want,text,err:!!err}).catch(()=>{});
const paceOk=j=>{if(j&&j.result!=null&&j.result<0)throw new Error('the Handy refused (result '+j.result+')');return j};
const paceVel=()=>{const v=PACE[pc.want];if(v==null)return 0;const x=Array.isArray(v)?v[0]+(v[1]-v[0])*Math.min(1,(Date.now()-pc.since)/pc.bms):v;return Math.max(5,Math.min(100,Math.round(x*pc.gain)))};
function paceSet(p,gain,ms){if(p&&(p==='pause'||PACE[p]!=null)){pc.want=p;pc.since=Date.now();pc.bms=ms>0?Math.max(5000,Math.min(600000,ms)):BUILD_MS}if(gain)pc.gain=Math.max(.5,Math.min(1.4,gain));return paceRun()}
async function paceHalt(){ // stopping matters most: try a few times and say so if it didn't work
  for(let i=0;;i++)try{paceOk(await hreq('/hamp/stop',{method:'PUT'}));pc.moving=false;pc.vel=-1;return true}
    catch(e){if(i>=3){pc.ready=false;paceTell('Couldn’t stop the Handy. Use the button on it.',true);return false}await new Promise(r=>setTimeout(r,300+i*500))}}
async function paceRun(){
  if(pc.busy){pc.dirty=true;return}pc.busy=true;clearTimeout(pc.timer);
  try{do{pc.dirty=false;
    if(pc.want==='pause'){if(pc.moving&&!await paceHalt())break;paceTell('Paused');continue}
    if(!pc.ready){paceTell('Connecting to the Handy…');if(running)await stop();await replayStop();const err=await hConnect();if(!hOK){pc.want='pause';paceTell(err==='No Handy key set'?'Add your Handy key in the extension first.':err,true);break}
      if(pc.want==='pause')continue;await hSetMode(0);if(!pc.slide){const s=await hreq('/slide');if(s&&s.max!=null)pc.slide={min:s.min,max:s.max}}pc.ready=true;pc.range=''}
    if(pc.want==='pause')continue;
    const r=opts.lo+'-'+opts.hi;if(r!==pc.range){paceOk(await hreq('/slide',{method:'PUT',body:JSON.stringify({min:opts.lo,max:opts.hi})}));pc.range=r}
    if(pc.want==='pause')continue;
    if(!pc.moving){pc.moving=true;paceOk(await hreq('/hamp/start',{method:'PUT'}));pc.vel=-1} // counted as moving before the answer, so a pause always sends a stop
    if(pc.want==='pause'){pc.dirty=true;continue}
    const v=paceVel();if(v!==pc.vel){paceOk(await hreq('/hamp/velocity',{method:'PUT',body:JSON.stringify({velocity:v})}));pc.vel=v}
    paceTell('Speed '+v+'%');
  }while(pc.dirty||(pc.want==='pause'&&pc.moving))}
  catch(e){const m='Handy: '+e.message;pc.want='pause';if(pc.moving)await paceHalt();pc.ready=false;paceTell(m,true)}
  finally{pc.busy=false}
  if(pc.dirty)return paceRun();
  if(pc.want==='build'&&Date.now()-pc.since<pc.bms+BUILD_STEP)pc.timer=setTimeout(paceRun,BUILD_STEP)}
async function paceEnd(){ // stop, and put the Handy's own stroke range back the way it was
  pc.want='pause';clearTimeout(pc.timer);if(pc.busy){pc.dirty=true;for(let i=0;i<100&&pc.busy;i++)await new Promise(r=>setTimeout(r,50))}
  if(pc.moving)await paceHalt();if(pc.slide&&pc.ready)try{await hreq('/slide',{method:'PUT',body:JSON.stringify(pc.slide)})}catch(e){}
  pc.slide=null;pc.ready=false;pc.range=''}
chrome.runtime.onMessage.addListener(m=>{if(m.to!=='off')return;
  if(m.type==='pace'){if(m.opts)for(const k of['lo','hi'])if(m.opts[k]!=null)opts[k]=m.opts[k];paceSet(m.p,m.gain,m.ms)}
  if(m.type==='opts'&&pc.moving)paceRun();
  if(m.type==='paceEnd')paceEnd()});
