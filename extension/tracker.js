// Funscript Live — the tracker. Finds where the steady movement is in the video, follows how it moves back
// and forth, and reports stroke ends as they happen. Same idea as the "dot" tracking in the web app.
// Works on small grey frames (about 320 px wide) of just the video area.
(function(root){
'use strict';
const cl=(v,a,b)=>Math.max(a,Math.min(b,v));
const GEN=[14],FACE=[1,12],ENTRY=[4,6],BEHIND=[2];

class Tracker{
  constructor(opts){this.o=Object.assign({sens:15},opts||{});this.reset(true)}
  reset(full){
    this.prev=null;this.prevSmall=null;this.heat=null;this.eAvg=0;
    this.dot=null;this.P=0;this.win=null;this.patchPrev=null;
    this.cxx=1e-3;this.cxy=0;this.cyy=1e-3;this.ax={x:0,y:1};this.sig=0;this.sigS=0;this.spd=0;this.hist=[];this.tv=[];this.rate=null;this.live=null;this.lastTurn=-9;
    this.n=0;this.cand=null;this.candN=0;this.lens=[];this.flip=1;this.x=null;this.on=false;
    if(full)this.hints=[];
  }
  // hints: AI detections in work-image px: {x,y,w,h,cls,s,t}
  setHints(ds,t){this.hints=ds.map(q=>Object.assign({t},q));
    // which way is "in": the way the dick looks shorter
    if(this.dot){const g=ds.filter(q=>GEN.includes(q.cls)).sort((a,b)=>this._d(a)-this._d(b))[0];
      if(g&&this._d(g)<Math.max(g.w,g.h)*1.5+this.P){this.lens.push({L:Math.max(g.w,g.h),sig:this.sig,gx:g.x+g.w/2,gy:g.y+g.h/2});if(this.lens.length>24)this.lens.shift();this._decide()}}}
  _d(q){return Math.hypot(q.x+q.w/2-this.dot.x,q.y+q.h/2-this.dot.y)}
  _decide(){const S=this.lens;
    if(S.length>=6){let ml=0,ms=0;for(const q of S){ml+=q.L;ms+=q.sig}ml/=S.length;ms/=S.length;let a=0,b=0,c=0;for(const q of S){a+=(q.L-ml)*(q.sig-ms);b+=(q.L-ml)**2;c+=(q.sig-ms)**2}
      const r=b>0&&c>0?a/Math.sqrt(b*c):0;if(Math.abs(r)>.35){this.flip=r<0?1:-1;return}}
    const q=S[S.length-1],proj=(q.gx-this.dot.x)*this.ax.x+(q.gy-this.dot.y)*this.ax.y;if(Math.abs(proj)>this.P*.2)this.flip=proj>0?1:-1}
  _weight(x,y,t){let w=1;for(const q of this.hints){if(t-q.t>4)continue;const m=Math.max(q.w,q.h)*.35;
      if(x>q.x-m&&x<q.x+q.w+m&&y>q.y-m&&y<q.y+q.h+m)w=Math.max(w,GEN.includes(q.cls)||ENTRY.includes(q.cls)?2:BEHIND.includes(q.cls)?1.7:1.5)}return w}
  // g: Float32Array grey frame (W×H), t: video time in s. Returns {live,on,turn,cut,dot,axis}
  step(g,W,H,t){
    const out={live:null,on:false,turn:null,cut:false};this.W=W;this.H=H;if(!this.P)this.P=Math.round(Math.min(W,H)*.14);
    // small frame for camera motion and the movement map
    const GW=80,GH=Math.max(10,Math.round(80*H/W)),sm=new Float32Array(GW*GH),fx=W/GW,fy=H/GH;
    for(let y=0;y<GH;y++)for(let x=0;x<GW;x++){let s=0,n=0;const x0=Math.floor(x*fx),y0=Math.floor(y*fy);for(let yy=y0;yy<Math.min(H,y0+fy);yy+=2)for(let xx=x0;xx<Math.min(W,x0+fx);xx+=2){s+=g[yy*W+xx];n++}sm[y*GW+x]=n?s/n:0}
    let bx=0,by=0;const P=this.prevSmall;
    if(P){const R=3,ex=this._mask(GW,GH,fx,fy);
      const sad=(dx,dy,lim)=>{let s=0;for(let y=R;y<GH-R&&s<lim;y++){const a=y*GW,b=(y+dy)*GW+dx;for(let x=R;x<GW-R;x++){if(ex&&ex[a+x])continue;const v=P[a+x]-sm[b+x];s+=v<0?-v:v}}return s};
      let best=sad(0,0,1e30);for(let dy=-R;dy<=R;dy++)for(let dx=-R;dx<=R;dx++){if(!dx&&!dy)continue;const s=sad(dx,dy,best*.97);if(s<best*.97){best=s;bx=dx;by=dy}}
      // movement map after taking the camera out; a cut changes most of the picture
      let e=0,n=0,big=0;const M=new Float32Array(GW*GH);
      for(let y=3;y<GH-3;y++){const a=y*GW,b=(y+by)*GW+bx;for(let x=3;x<GW-3;x++){const v=Math.abs(P[a+x]-sm[b+x]);M[a+x]=v;e+=v;n++;if(v>30)big++}}
      e/=n||1;
      if(this.eAvg>0&&e>Math.max(4*this.eAvg,25)&&big>n*.6){this.reset(false);out.cut=true;this.prevSmall=sm;return out}
      this.eAvg=this.eAvg?this.eAvg*.95+e*.05:e;
      if(!this.heat)this.heat=new Float32Array(GW*GH);const Hh=this.heat;for(let i=0;i<Hh.length;i++)Hh[i]=Hh[i]*.94+M[i]*.06;
    }
    this.prevSmall=sm;this.GW=GW;this.GH=GH;
    const camx=-bx*fx,camy=-by*fy; // how far the picture moved (work px)
    if(!this.heat)return out;this.n++;
    // where the action is
    if(!this.dot){if(this.n<12)return out;const b=this._best(t);if(!b||b.s<=0)return out;this.dot={x:b.x,y:b.y};this.patchPrev=null}
    else if(this.n%10===0){const b=this._best(t);
      if(b&&Math.hypot(b.x-this.dot.x,b.y-this.dot.y)>this.P*.8&&b.s>this._heatAt(this.dot.x,this.dot.y,t)*1.6){
        if(this.cand&&Math.hypot(b.x-this.cand.x,b.y-this.cand.y)<this.P*.8)this.candN++;else{this.cand=b;this.candN=1}
        if(this.candN>=3){this.dot={x:b.x,y:b.y};this.patchPrev=null;this.cand=null;this.sig=0;this.hist=[]}}else{this.cand=null;this.candN=0}}
    {const Hh=this.heat,cx=this.dot.x/fx,cy=this.dot.y/fy,r=this.P/fx;let sx=0,sy=0,sw=0;
      for(let y=Math.max(0,Math.floor(cy-r));y<Math.min(GH,Math.ceil(cy+r));y++)for(let x=Math.max(0,Math.floor(cx-r));x<Math.min(GW,Math.ceil(cx+r));x++){const w=Hh[y*GW+x];sx+=w*x;sy+=w*y;sw+=w}
      if(sw>0){this.dot.x+=((sx/sw+.5)*fx-this.dot.x)*.04;this.dot.y+=((sy/sw+.5)*fy-this.dot.y)*.04}}
    // how what's at the spot moved since the last frame
    const Pp=this.P,R=Math.round(Pp*.4),half=Math.round(Pp/2+R),x0=Math.round(cl(this.dot.x-half,0,W-2*half)),y0=Math.round(cl(this.dot.y-half,0,H-2*half)),ws=2*half;
    const cur=new Float32Array(ws*ws);for(let y=0;y<ws;y++)for(let x=0;x<ws;x++)cur[y*ws+x]=g[(y0+y)*W+x0+x];
    let vx=0,vy=0,ok=false;
    if(this.patchPrev&&this.win&&Math.abs(this.win.x-x0)<2&&Math.abs(this.win.y-y0)<2&&this.patchPrev.length===cur.length){
      const a=this.patchPrev,r=R,cost={};let best=1e30,qx=0,qy=0,z=0;
      for(let dy=-r;dy<=r;dy++)for(let dx=-r;dx<=r;dx++){let s=0;for(let y=r;y<ws-r;y+=2){const ra=y*ws,rb=(y+dy)*ws+dx;for(let x=r;x<ws-r;x+=2){const v=a[ra+x]-cur[rb+x];s+=v<0?-v:v}}
        cost[dx+','+dy]=s;if(!dx&&!dy)z=s;if(s<best){best=s;qx=dx;qy=dy}}
      const sub=(l,c,rr)=>{const den=l-2*c+rr;return den>0?.5*(l-rr)/den:0},C=(dx,dy)=>cost[dx+','+dy];
      let fx2=qx,fy2=qy;if(Math.abs(qx)<r&&Math.abs(qy)<r){fx2+=sub(C(qx-1,qy),best,C(qx+1,qy));fy2+=sub(C(qx,qy-1),best,C(qx,qy+1))}
      if(best<z*.97){vx=fx2-camx;vy=fy2-camy;ok=true}}
    this.patchPrev=cur;if(!this.win||Math.abs(this.win.x-x0)>=2||Math.abs(this.win.y-y0)>=2)this.win={x:x0,y:y0};
    // the back-and-forth direction and how far along it is
    const al=.03;this.cxx=this.cxx*(1-al)+vx*vx*al;this.cxy=this.cxy*(1-al)+vx*vy*al;this.cyy=this.cyy*(1-al)+vy*vy*al;
    {const th=.5*Math.atan2(2*this.cxy,this.cxx-this.cyy);let ex=Math.cos(th),ey=Math.sin(th);if(ey<-.2||(Math.abs(ey)<=.2&&ex<0)){ex=-ex;ey=-ey}this.ax={x:ex,y:ey}}
    const v=vx*this.ax.x+vy*this.ax.y;this.sig=this.sig*.998+v;this.spd=this.spd*.92+Math.abs(v)*.08;
    // calm the signal (shaky frames made fast fake strokes), and judge each stroke against the real size of recent strokes:
    // a small wobble stays small instead of being stretched to a full stroke
    this.sigS+=(this.sig-this.sigS)*.35;
    this.hist.push(this.sigS);if(this.hist.length>180)this.hist.shift();
    this.tv.push([t,this.sigS]);while(this.tv.length&&t-this.tv[0][0]>4.5)this.tv.shift();if(this.n%4===0)this.rate=this._rate(t,Pp);
    {const lo=Math.min(...this.hist),hi=Math.max(...this.hist),span=Math.max(hi-lo,Pp*.45),mid=(hi+lo)/2;this.live=hi-lo>.6?cl(50-100*(this.sigS-mid)/span,0,100):null}
    const lively=this.spd>Pp*.004,aiOK=!this.o.needAI||!this.hints.length||this.hints.some(q=>t-q.t<4&&Math.hypot(q.x+q.w/2-this.dot.x,q.y+q.h/2-this.dot.y)<Math.max(q.w,q.h)*.9+Pp);
    this.on=lively&&aiOK&&ok;out.on=this.on;out.dot=this.dot;out.axis=this.ax;out.rate=this.on?this.rate:null;
    if(!this.on||this.live==null){this.x=null;return out}
    let lv=this.flip<0?100-this.live:this.live;if(this.o.invert)lv=100-lv;out.live=lv;
    // stroke ends as they happen
    const hy=Math.max(8,this.o.sens);
    if(!this.x){this.x={dir:0,hi:{t,v:lv},lo:{t,v:lv}};return out}
    const X=this.x;if(lv>X.hi.v)X.hi={t,v:lv};if(lv<X.lo.v)X.lo={t,v:lv};
    const gap=c=>c.t-this.lastTurn>=.15; // strokes faster than ~3 a second each way are shake, not strokes
    if(X.dir>=0&&lv<X.hi.v-hy){if(gap(X.hi)){out.turn=X.hi;this.lastTurn=X.hi.t}X.dir=-1;X.lo={t,v:lv}}
    else if(X.dir<=0&&lv>X.lo.v+hy){if(gap(X.lo)){out.turn=X.lo;this.lastTurn=X.lo.t}X.dir=1;X.hi={t,v:lv}}
    return out}
  // how fast and how big the back-and-forth is over the last few seconds (for "follow speed" mode):
  // {period (s, one full stroke), size (0-1), dir (which way the video is going right now)} or null if there's no steady rhythm
  _rate(t,Pp){const A=this.tv;if(A.length<20||A[A.length-1][0]-A[0][0]<2)return null;
    const F=20,t0=A[A.length-1][0]-4,N=Math.round(4*F),x=new Float32Array(N);let j=0;
    for(let i=0;i<N;i++){const ti=t0+i/F;while(j<A.length-2&&A[j+1][0]<ti)j++;const a=A[j],b=A[j+1]||a;x[i]=ti<=a[0]?a[1]:a[1]+(b[1]-a[1])*Math.min(1,(ti-a[0])/Math.max(1e-3,b[0]-a[0]))}
    // take out slow drift
    let m=0;for(let i=0;i<N;i++)m+=x[i];m/=N;let sl=0,den=0;for(let i=0;i<N;i++){sl+=(i-N/2)*(x[i]-m);den+=(i-N/2)**2}sl/=den;
    for(let i=0;i<N;i++)x[i]-=m+sl*(i-N/2);
    let e0=0;for(let i=0;i<N;i++)e0+=x[i]*x[i];if(e0<=0)return null;
    let best=0,lag=0;const ac=[];for(let L=4;L<=50;L++){let s=0;for(let i=L;i<N;i++)s+=x[i]*x[i-L];ac[L]=s/e0*N/(N-L)}
    for(let L=5;L<50;L++)if(ac[L]>ac[L-1]&&ac[L]>=ac[L+1]&&ac[L]>best){best=ac[L];lag=L}
    // two or three strokes later it lines up again too: take the first good match, that's one stroke
    for(let L=5;L<lag;L++)if(ac[L]>ac[L-1]&&ac[L]>=ac[L+1]&&ac[L]>=best*.8){best=ac[L];lag=L;break}
    // a real back-and-forth swings the other way half a stroke later; drifting shake doesn't
    if(best<.3||!lag||lag<8)return null;{const h=Math.round(lag/2);if(!(ac[h]<-.15))return null}
    const s=[...x].sort((a,b)=>a-b),span=s[Math.floor(N*.92)]-s[Math.floor(N*.08)];
    // too small to be a stroke, or the movement has stopped in the last moment
    if(span<Pp*.18)return null;{const k=Math.max(12,Math.round(lag*.9));let a=1e9,b=-1e9;for(let i=N-k;i<N;i++){a=Math.min(a,x[i]);b=Math.max(b,x[i])}if(b-a<span*.45)return null}
    // where in the stroke we are now: fit a wave of that speed to the last couple of strokes, then work out
    // how long until the next top and the next bottom
    const lagF=lag+(()=>{const a=ac[lag-1],b=ac[lag],c=ac[lag+1],d=a-2*b+c;return d<0?cl(.5*(a-c)/d,-.5,.5):0})(); // between samples
    const w=2*Math.PI/lagF,K=Math.min(N,Math.max(16,Math.round(lagF)));let ca=0,sa=0;for(let i=N-K;i<N;i++){const p=w*(i-(N-1));ca+=x[i]*Math.cos(p);sa+=x[i]*Math.sin(p)}
    const ph=Math.atan2(sa,ca)-w*3.2,wrap=a=>((a%(2*Math.PI))+2*Math.PI)%(2*Math.PI),maxIn=wrap(ph)/w/F,minIn=wrap(ph+Math.PI)/w/F;
    const sg=(this.flip<0?-1:1)*(this.o.invert?-1:1); // the signal going up means the script going down (unless flipped)
    return {period:lagF/F,size:cl(span/(Pp*.6),.25,1),topIn:sg>0?minIn:maxIn,botIn:sg>0?maxIn:minIn,at:t,sure:best}}
  _mask(GW,GH,fx,fy){if(!this.dot)return null;const M=new Uint8Array(GW*GH),r=this.P*2.2;
    const x0=Math.max(0,Math.floor((this.dot.x-r)/fx)),x1=Math.min(GW,Math.ceil((this.dot.x+r)/fx)),y0=Math.max(0,Math.floor((this.dot.y-r)/fy)),y1=Math.min(GH,Math.ceil((this.dot.y+r)/fy));
    for(let y=y0;y<y1;y++)M.fill(1,y*GW+x0,y*GW+x1);return (x1-x0)*(y1-y0)>GW*GH*.7?null:M}
  _best(t){const Hh=this.heat,GW=this.GW,GH=this.GH,fx=this.W/GW,fy=this.H/GH,bs=Math.max(2,Math.round(GW*.06)),I=new Float64Array((GW+1)*(GH+1));
    for(let y=0;y<GH;y++){let r=0;for(let x=0;x<GW;x++){r+=Hh[y*GW+x];I[(y+1)*(GW+1)+x+1]=I[y*(GW+1)+x+1]+r}}
    let best=null;for(let y=bs;y<GH-bs;y++)for(let x=bs;x<GW-bs;x++){const s0=I[(y+bs)*(GW+1)+x+bs]-I[(y-bs)*(GW+1)+x+bs]-I[(y+bs)*(GW+1)+x-bs]+I[(y-bs)*(GW+1)+x-bs];
      const px=(x+.5)*fx,py=(y+.5)*fy,edge=Math.min(x,y,GW-1-x,GH-1-y)<GW*.05?.5:1,sc=s0*edge*this._weight(px,py,t);if(!best||sc>best.s)best={x:px,y:py,s:sc}}
    return best}
  _heatAt(px,py,t){const Hh=this.heat,GW=this.GW,GH=this.GH,bs=Math.max(2,Math.round(GW*.06)),cx=Math.round(px/this.W*GW),cy=Math.round(py/this.H*GH);let s=0;
    for(let y=Math.max(0,cy-bs);y<Math.min(GH,cy+bs);y++)for(let x=Math.max(0,cx-bs);x<Math.min(GW,cx+bs);x++)s+=Hh[y*GW+x];return s*this._weight(px,py,t)}
}

// Turns stroke ends into moves for the Handy. It can't see the future on a website, so it predicts the next
// stroke end from the rhythm so far and sets off towards it straight away (cancels out most of the lag).
class Predictor{
  constructor(){this.turns=[];this.last=null}
  reset(){this.turns=[];this.last=null}
  // turn: {t (video s), v (0-100)}, nowT: video time now (s). Returns {pos, durMs} or null
  next(turn,nowT,latMs,adjMs){
    this.turns.push(turn);if(this.turns.length>9)this.turns.shift();const T=this.turns;if(T.length<3)return null;
    const iv=[];for(let i=1;i<T.length;i++)iv.push(T[i].t-T[i-1].t);const sorted=[...iv].sort((a,b)=>a-b),half=sorted[Math.floor(sorted.length/2)];
    if(!(half>.08&&half<3))return null;
    const goingUp=T[T.length-1].v<T[T.length-2].v; // just hit a bottom → next is a top
    const same=T.filter((q,i)=>i>=T.length-6&&((T[i-1]&&q.v>T[i-1].v)===goingUp)).map(q=>q.v),target=same.length?same.reduce((a,b)=>a+b)/same.length:(goingUp?90:10);
    const arrive=turn.t+half,durMs=Math.round((arrive-nowT)*1000-latMs+(adjMs||0));
    return {pos:Math.round(cl(target,0,100)),durMs:Math.max(80,durMs)}}
}

// the AI detector (NudeNet 320n, same as the web app)
const DS=320;
async function detect(session,ort,canvas,ctx,src,sw,sh){
  const k=DS/Math.max(sw,sh);ctx.fillStyle='#000';ctx.fillRect(0,0,DS,DS);ctx.drawImage(src,0,0,sw,sh,0,0,sw*k,sh*k);
  const px=ctx.getImageData(0,0,DS,DS).data,N=DS*DS,inp=new Float32Array(3*N);
  for(let i=0;i<N;i++){inp[i]=px[i*4]/255;inp[N+i]=px[i*4+1]/255;inp[2*N+i]=px[i*4+2]/255}
  const out=await session.run({images:new ort.Tensor('float32',inp,[1,3,DS,DS])});
  const t=out[Object.keys(out)[0]],o=t.data,n=t.dims[2],c=[];
  for(let j=0;j<n;j++){let b=0,s=0;for(let q=0;q<18;q++){const v=o[(4+q)*n+j];if(v>s){s=v;b=q}}
    const keep=GEN.includes(b)?s>=.15:FACE.includes(b)?s>=.2:(ENTRY.includes(b)||BEHIND.includes(b))?s>=.25:false;if(!keep)continue;
    const w=o[2*n+j]/k,h=o[3*n+j]/k;c.push({cls:b,s,x:o[j]/k-w/2,y:o[n+j]/k-h/2,w,h})}
  c.sort((a,b)=>b.s-a.s);const iou=(a,b)=>{const x=Math.max(0,Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)),y=Math.max(0,Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)),i=x*y;return i/(a.w*a.h+b.w*b.h-i||1)};
  const keep=[];for(const d of c)if(!keep.some(e=>e.cls===d.cls&&iou(e,d)>.45))keep.push(d);return keep}

root.FSLive={Tracker,Predictor,detect,DS};
})(typeof self!=='undefined'?self:this);
