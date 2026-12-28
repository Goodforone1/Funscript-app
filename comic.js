// Comic mode: comic pages + a pace per panel -> a script that plays while the comic scrolls itself.
// Everything stays on the device. Talks to the rest of the app through window.FSApp (set up in index.html).
{
const $=id=>document.getElementById(id),A=window.FSApp,cv=A.clock,cl=(v,a,b)=>v<a?a:v>b?b:v;
const fmt=s=>{s=Math.max(0,s||0);return Math.floor(s/60)+':'+String(Math.floor(s%60)).padStart(2,'0')};
const say=t=>{$('cmsg').textContent=t};
// spm = strokes a minute; lo/hi = part of the stroke range used
const PACE={pause:{l:'Pause'},slow:{l:'Slow',spm:[36,36],lo:10,hi:90},medium:{l:'Medium',spm:[66,66],lo:5,hi:95},fast:{l:'Fast',spm:[108,108],lo:12,hi:88},build:{l:'Build up',spm:[36,112],lo:10,hi:90}};
const MAXV=380; // units a second; keeps under the Handy's limit
let pages=[],panels=[],sel=-1,undo=[],title='comic',id=null,busy=false,acts=[],times=[],dur=0;
// pages: {blob,url,w,h,r(height in page widths),y}. panels: {a,b,p} with a/b in page widths from the top, p = pace or null (same as the panel before)
const H=()=>pages.reduce((s,p)=>s+p.r,0);

// ---------- loading ----------
const isImg=n=>/\.(jpe?g|png|webp|gif|avif|bmp|heic)$/i.test(n),natural=(a,b)=>a.localeCompare(b,undefined,{numeric:true,sensitivity:'base'});
async function unzip(file){ // small CBZ/ZIP reader
  const buf=await file.arrayBuffer(),d=new DataView(buf),n=buf.byteLength;let e=-1;
  for(let i=n-22;i>=Math.max(0,n-65557);i--)if(d.getUint32(i,true)===0x06054b50){e=i;break}
  if(e<0)throw Error('That file isn’t a CBZ or ZIP. CBR files need converting to CBZ first.');
  const cnt=d.getUint16(e+10,true);let p=d.getUint32(e+16,true);const out=[],dec=new TextDecoder();
  for(let i=0;i<cnt&&p+46<=n&&d.getUint32(p,true)===0x02014b50;i++){
    const flag=d.getUint16(p+8,true),m=d.getUint16(p+10,true),cs=d.getUint32(p+20,true),nl=d.getUint16(p+28,true),xl=d.getUint16(p+30,true),kl=d.getUint16(p+32,true),off=d.getUint32(p+42,true),name=dec.decode(new Uint8Array(buf,p+46,nl));
    p+=46+nl+xl+kl;if(!isImg(name)||/(^|\/)(\.|__MACOSX)/.test(name))continue;
    if(flag&1)throw Error('That file is password protected.');if(m!==0&&m!==8)throw Error('That file uses a kind of compression this can’t open.');
    out.push({name,m,s:off+30+d.getUint16(off+26,true)+d.getUint16(off+28,true),cs})}
  out.sort((a,b)=>natural(a.name,b.name));const res=[];
  for(const f of out){let b=new Blob([new Uint8Array(buf,f.s,f.cs)]);if(f.m===8){if(!self.DecompressionStream)throw Error('This browser is too old to open CBZ files. Update it, or load the pages as images.');b=await new Response(b.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob()}
    const x=f.name.split('.').pop().toLowerCase();res.push(new Blob([b],{type:'image/'+(x==='jpg'?'jpeg':x)}))}
  return res}
async function unpdf(file){
  const lib=await import(new URL('pdfjs/pdf.min.mjs',document.baseURI).href);lib.GlobalWorkerOptions.workerSrc=new URL('pdfjs/pdf.worker.min.mjs',document.baseURI).href;
  const task=lib.getDocument({data:await file.arrayBuffer(),isEvalSupported:false}),doc=await task.promise,res=[],c=document.createElement('canvas');
  for(let i=1;i<=doc.numPages;i++){say(`Reading PDF page ${i} of ${doc.numPages}…`);const pg=await doc.getPage(i),v0=pg.getViewport({scale:1}),k=Math.min(1100/v0.width,Math.sqrt(12e6/(v0.width*v0.height))),v=pg.getViewport({scale:k});
    c.width=Math.round(v.width);c.height=Math.round(v.height);await pg.render({canvasContext:c.getContext('2d'),viewport:v}).promise;res.push(await new Promise(r=>c.toBlob(r,'image/jpeg',.86)));pg.cleanup()}
  c.width=c.height=0;await task.destroy();return res}
const openImg=u=>new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=()=>no(Error('image'));i.src=u});
const rowsCanvas=document.createElement('canvas');
function flatRows(img){ // which rows are blank (one colour right across), looking at a 100-pixel-wide copy
  const w=100,h=Math.max(1,Math.round(100*img.naturalHeight/img.naturalWidth)),c=rowsCanvas,out=new Uint8Array(h),step=4000,x=c.getContext('2d',{willReadFrequently:true});c.width=w;
  for(let y0=0;y0<h;y0+=step){const n=Math.min(step,h-y0);c.height=n;x.fillStyle='#fff';x.fillRect(0,0,w,n);x.drawImage(img,0,-y0,w,h);const d=x.getImageData(0,0,w,n).data;
    for(let y=0;y<n;y++){let a=255,b=0;for(let i=1;i<99;i++){const k=(y*w+i)*4,v=(d[k]*77+d[k+1]*150+d[k+2]*29)>>8;if(v<a)a=v;if(v>b)b=v}out[y0+y]=b-a<20?1:0}}
  return out}
async function add(files,fresh){
  if(busy)return;busy=true;stopPlay();$('cload').disabled=$('cadd').disabled=true;
  try{
    let blobs=[];files=[...files].sort((a,b)=>natural(a.name,b.name));
    for(const f of files){const n=f.name.toLowerCase();say('Opening '+f.name+'…');
      if(/\.pdf$/.test(n)||f.type==='application/pdf')blobs.push(...await unpdf(f));
      else if(/\.(cbz|zip)$/.test(n)||/zip/.test(f.type))blobs.push(...await unzip(f));
      else if(f.type.startsWith('image/')||isImg(n))blobs.push(f)}
    if(!blobs.length)throw Error('No pages found. Use images, a PDF, or a CBZ file.');
    if(fresh){clearPages();window.FSVoice?.load(null);title=files[0].name.replace(/\.[^.]+$/,'')||'comic';id=null;undo=[]}
    let bad=0;for(let i=0;i<blobs.length;i++){say(`Reading page ${i+1} of ${blobs.length}…`);const url=URL.createObjectURL(blobs[i]);
      try{const im=await openImg(url);pages.push({blob:blobs[i],url,w:im.naturalWidth,h:im.naturalHeight,r:im.naturalHeight/im.naturalWidth,flat:flatRows(im)});im.src=''}catch(e){URL.revokeObjectURL(url);bad++}}
    if(!pages.length)throw Error('Those pages could not be opened.');
    const old=fresh?[]:panels.slice();panels=findPanels();old.forEach((p,i)=>{const q=panels.find(x=>Math.abs(x.a-p.a)<.05);if(q)q.p=p.p});
    sel=0;show();say(`${pages.length} page${pages.length===1?'':'s'}, ${panels.length} panels found${bad?`, ${bad} page${bad===1?'':'s'} skipped`:''}. Tap a pace for the first panel.`);
  }catch(e){say(e.message==='image'?'Those pages could not be opened.':e.message||'That file could not be opened.')}
  finally{busy=false;$('cload').disabled=$('cadd').disabled=false}}
function clearPages(){scA=-1;scUI();pages.forEach(p=>URL.revokeObjectURL(p.url));pages=[];panels=[];sel=-1}
function findPanels(){
  const rs=pages.map(p=>p.r).sort((a,b)=>a-b),strip=$('clay').value==='auto'?rs[rs.length>>1]>1.9:$('clay').value==='strip';
  const groups=[];let y=0;for(const p of pages){const g={y,flat:p.flat,k:p.r/p.flat.length};y+=p.r;if(strip&&groups.length)groups[groups.length-1].push(g);else groups.push([g])}
  const out=[];
  for(const g of groups){const runs=[],top=g[0].y,end=g[g.length-1].y+g[g.length-1].flat.length*g[g.length-1].k;let s=null,gap=null; // runs of drawn rows, split by blank rows at least 3% of the width tall
    for(const q of g)for(let i=0;i<q.flat.length;i++){const yy=q.y+i*q.k;if(q.flat[i]){if(gap==null)gap=yy;if(s!=null&&yy-gap>.03){runs.push({a:s,b:gap});s=null}}else{if(s==null)s=yy;gap=null}}
    if(s!=null)runs.push({a:s,b:gap??end});
    for(let i=0;i<runs.length;){const r=runs[i];if(r.b-r.a>=.22||runs.length===1){i++;continue} // bits like stray speech bubbles join the closest panel
      const u=i?r.a-runs[i-1].b:9,d=i<runs.length-1?runs[i+1].a-r.b:9;if(Math.min(u,d)>.35){if(r.b-r.a<.08)runs.splice(i,1);else i++;continue}
      if(u<=d)runs[i-1].b=r.b;else runs[i+1].a=r.a;runs.splice(i,1);i=Math.max(0,i-1)}
    if(!runs.length)runs.push({a:top,b:end});
    for(const r of runs){const n=r.b-r.a>2.2?Math.ceil((r.b-r.a)/1.6):1;for(let i=0;i<n;i++)out.push({a:r.a+(r.b-r.a)*i/n,b:r.a+(r.b-r.a)*(i+1)/n,p:null})}}
  return out}

// ---------- pages and panels on screen ----------
const paceOf=i=>{for(;i>=0;i--)if(panels[i].p)return panels[i].p;return 'pause'};
function show(){$('cempty').hidden=pages.length>0;$('cwork').hidden=!pages.length;if(!pages.length)return;
  $('ctitle').value=title;$('cpages').innerHTML=pages.map(p=>`<img alt="" loading="lazy" decoding="async" src="${p.url}" width="${p.w}" height="${p.h}">`).join('');draw()}
function draw(){const h=H()||1;$('cpanels').innerHTML=panels.map((p,i)=>{const e=paceOf(i);return `<button type="button" class="cp c-${e}${p.p?'':' same'}" data-i="${i}" aria-pressed="${i===sel}" style="top:${p.a/h*100}%;height:${(p.b-p.a)/h*100}%" aria-label="Panel ${i+1}, ${PACE[e].l}"><span>${i+1} · ${PACE[e].l}${p.g?' (guess)':p.p?'':' (same)'}</span></button>`}).join('');
  document.querySelectorAll('#ctag [data-p]').forEach(b=>b.setAttribute('aria-pressed',!!panels[sel]&&panels[sel].p===b.dataset.p));
  $('cundo').disabled=!undo.length;$('cmerge').disabled=sel<1;$('ccut').disabled=sel<0;build();window.FSVoice?.draw()}
function pick(i,scroll){sel=cl(i,0,panels.length-1);draw();if(scroll)$('cpanels').children[sel]?.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'})}
const mark=()=>{undo.push(JSON.stringify([panels,sel]));if(undo.length>60)undo.shift()};
$('cpanels').onclick=e=>{const b=e.target.closest('[data-i]');if(b&&!playing())pick(+b.dataset.i)};
$('ctag').onclick=e=>{const b=e.target.closest('[data-p]');if(!b||sel<0)return;mark();panels[sel].p=b.dataset.p==='same'?null:b.dataset.p;panels[sel].g=0;panels[sel].u=1;if(sel<panels.length-1)pick(sel+1,true);else draw()};
$('cundo').onclick=()=>{const u=undo.pop();if(u){const [p,s]=JSON.parse(u);panels=p;pick(s,true)}};
$('cmerge').onclick=()=>{if(sel<1)return;mark();panels[sel-1].b=panels[sel].b;if(panels[sel].t)panels[sel-1].t=(panels[sel-1].t||[]).concat(panels[sel].t);panels.splice(sel,1);pick(sel-1)};
$('ccut').onclick=()=>{if(sel<0)return;const p=panels[sel],m=(p.a+p.b)/2;mark();panels.splice(sel,1,{...p,b:m,t:p.t&&p.t.filter(l=>l.y+l.h/2<m)},{...p,a:m,p:null,g:0,u:0,t:p.t&&p.t.filter(l=>l.y+l.h/2>=m)});draw()};
let scA=-1;const scUI=()=>{$('cscene').textContent=scA<0?'Mark a scene: start here':'Scene ends here';$('cscene').setAttribute('aria-pressed',scA>=0)};
$('cscene').onclick=()=>{if(sel<0)return;if(scA<0){scA=sel;scUI();say('Start is panel '+(sel+1)+'. Tap the last panel of the scene, then “Scene ends here”.');return}
  const a=Math.min(scA,sel),b=Math.max(scA,sel),n=b-a+1;scA=-1;scUI();mark();for(let i=a;i<=b;i++){const f=n>1?(i-a)/(n-1):0;Object.assign(panels[i],{p:n<4?(i===b?'fast':'medium'):f<.25?'slow':f<.5?'medium':f<.72?'build':'fast',u:1,g:0})}
  if(b+1<panels.length&&!panels[b+1].p)panels[b+1].p='pause';pick(b,true);say(`Panels ${a+1} to ${b+1} now go from slow to fast. Change any you like.`)};
$('cload').onclick=$('cload2').onclick=()=>{$('cfile').dataset.fresh='1';$('cfile').value='';$('cfile').click()};
$('cadd').onclick=()=>{$('cfile').dataset.fresh='';$('cfile').value='';$('cfile').click()};
$('cfile').onchange=e=>{if(e.target.files.length)add(e.target.files,!!e.target.dataset.fresh)};
$('comic').ondragover=e=>e.preventDefault();$('comic').ondrop=e=>{e.preventDefault();if(e.dataTransfer.files.length)add(e.dataTransfer.files,!pages.length)};
$('clay').onchange=()=>{if(pages.length){mark();panels=findPanels();sel=0;draw();say(panels.length+' panels found. The paces were cleared; Undo brings them back.')}};
$('ctitle').oninput=()=>{title=$('ctitle').value.trim()||'comic'};

// ---------- guessing the pace ----------
// 1) the on-device detector says what kind of panel it is, 2) how busy the drawing is (speed lines, impact) nudges it,
// 3) where the panel sits in its scene decides between steady, build up and fast.
const LV={none:0,tease:1,sex:2,contact:3},CATCH={careful:1,normal:.55,more:.3}; // how sure it has to be; drawn art scores much lower than photos
function levelOf(r,k){const m=r[14],e=Math.max(r[4],r[6]),b=Math.max(r[2],r[3]),f=Math.max(r[1],r[12]),soft=Math.max(r[13],r[16],r[17],r[0]);
  if(m>.25*k&&(e>.25*k||f>.3))return LV.contact;if(m>.3*k||e>.35*k||(b>.5*k&&m+e>.3*k))return LV.sex;return b>.35*k||soft>.7*k?LV.tease:LV.none}
function busyness(c){const w=96,h=Math.max(8,Math.round(96*c.height/c.width)),q=document.createElement('canvas');q.width=w;q.height=h;const x=q.getContext('2d',{willReadFrequently:true});x.drawImage(c,0,0,w,h);const d=x.getImageData(0,0,w,h).data,g=i=>d[i*4]*.3+d[i*4+1]*.59+d[i*4+2]*.11;let s=0;
  for(let y=1;y<h;y++)for(let i=1;i<w;i++){const k=y*w+i,v=g(k);if(Math.abs(v-g(k-1))+Math.abs(v-g(k-w))>50)s++}return s/((w-1)*(h-1))}
function paceFrom(L,E,gap){ // L: level per panel, E: busyness per panel -> pace per panel
  const n=L.length,on=L.map(v=>v>0),out=Array(n).fill('pause'),act=E.filter((_,i)=>L[i]>=2).sort((a,b)=>a-b),mid=act.length?act[act.length>>1]:0;
  const cap=gap??5;for(let i=0;i<n;i++)if(!on[i]){let j=i;while(j<n&&!L[j])j++;if(i&&j<n&&(j-i<=2||(j-i<=cap&&(L[i-1]>=2||L[j]>=2))))for(let k=i;k<j;k++)on[k]=true;i=j} // faces, close-ups and misses in the middle of a scene don't stop it
  for(let a=0;a<n;a++){if(!on[a])continue;let b=a;while(b<n&&on[b])b++;const len=b-a;let first=a;while(first<b&&L[first]<2)first++;const core=b-first,arc=core>=5&&L.slice(a,b).filter(v=>v>=2).length>=3;
    let last=null;for(let i=a;i<b;i++){const v=L[i]||Math.min(2,L[i-1]||1),f=core>1?(i-first)/(core-1):0;let p=v===1?'slow':v===2?'slow':'medium';
      if(i>=first&&arc){p=f<.25?'slow':f<.5?'medium':f<.72?'build':'fast'}
      else if(v>=2&&mid&&E[i]>mid*1.3)p=p==='slow'?'medium':'fast';
      out[i]=p;last=p}
    a=b}
  return out}
const gauge=()=>CATCH[$('ccatch').value]||.55;
function applyGuess(P,k){ // uses what was seen in the last look, so changing how much it catches needs no new scan
  let L=P.map(p=>p.v?levelOf(p.v,k):0);const near=i=>{for(let d=1;d<=4;d++)if(L[i-d]>=2||L[i+d]>=2)return true;return false};
  L=L.map((v,i)=>v>=2&&!near(i)&&levelOf(P[i].v,1)<2?Math.min(v,1):v); // one faint hit on its own is probably a mistake
  const P2=paceFrom(L,P.map(p=>p.e||0),{careful:2,normal:5,more:9}[$('ccatch').value]);return {any:L.some(v=>v>0),P2,panels:P.map((p,i)=>p.p&&p.u?p:{...p,p:P2[i],g:1,u:0})}}
const tell=P2=>{const c={};P2.forEach(p=>c[p]=(c[p]||0)+1);say('Guessed: '+Object.entries(c).map(([k,v])=>v+' '+PACE[k].l.toLowerCase()).join(', ')+'. Still pausing in a scene? Choose Catch more, or use Mark a scene.')};
$('ccatch').onchange=()=>{if(!panels.some(p=>p.v)||scanOn)return;const g=applyGuess(panels,gauge());mark();panels=g.panels;draw();tell(g.P2)};
let scanOn=false;
$('cstop').onclick=()=>{scanOn=false};
$('cauto').onclick=async()=>{
  if(scanOn||!panels.length)return;if(!A.idle()){say('Wait for the scan in the Editor to finish first.');return}
  scanOn=true;$('cauto').disabled=true;$('cstop').hidden=false;const job=panels,seen=[],cache=new Map();
  try{say('Loading the AI (about 23 MB the first time)…');await A.loadDet();
    const img=async p=>{if(!cache.has(p)){if(cache.size>2){const k=cache.keys().next().value;cache.get(k).src='';cache.delete(k)}cache.set(p,await openImg(p.url))}return cache.get(p)};
    for(let i=0;i<job.length;i++){if(!scanOn||panels!==job)throw Error('stopped');say(`Looking at panel ${i+1} of ${job.length}…`);const p=job[i],h=p.b-p.a,n=Math.max(1,Math.round(h/1.1)),W=480,best=new Float32Array(18);let e=0;
      for(let t=0;t<n;t++){const a=p.a+h*t/n,b=a+h/n,c=document.createElement('canvas');c.width=W;c.height=Math.max(8,Math.round((b-a)*W));const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,W,c.height);
        let y=0;for(const q of pages){if(y<b&&y+q.r>a)x.drawImage(await img(q),0,(y-a)*W,W,q.r*W);y+=q.r}
        const see=async q=>{const r=await A.scan(q);for(let k=0;k<18;k++)best[k]=Math.max(best[k],r[k])};await see(c);
        if(levelOf(best,1)<3){ // not sure yet: look again closer up, in overlapping quarters, and with more contrast
          const s=document.createElement('canvas'),sw=Math.round(W*.62),sh=Math.round(c.height*.62);s.width=sw;s.height=sh;const sx=s.getContext('2d');
          for(const [fx,fy] of[[0,0],[1,0],[0,1],[1,1]]){if(!scanOn)break;sx.drawImage(c,Math.round((W-sw)*fx),Math.round((c.height-sh)*fy),sw,sh,0,0,sw,sh);await see(s)}
          const d=x.getImageData(0,0,W,c.height),z=d.data;for(let i=0;i<z.length;i++)if(i%4<3)z[i]=(z[i]-128)*1.35+140;const h2=document.createElement('canvas');h2.width=W;h2.height=c.height;h2.getContext('2d').putImageData(d,0,0);if(scanOn)await see(h2)}
        e+=busyness(c)/n}
      seen.push([Array.from(best,v=>Math.round(v*100)/100),Math.round(e*1000)/1000]);await new Promise(r=>setTimeout(r))}
    const g=applyGuess(job.map((p,i)=>({...p,v:seen[i][0],e:seen[i][1]})),gauge());
    if(!g.any){panels=job.map((p,i)=>({...p,v:seen[i][0],e:seen[i][1]}));draw();say('It didn’t recognise anything in these pictures, so no tags were changed. Try Catch more, or use Mark a scene.');return}
    mark();panels=g.panels;pick(0);tell(g.P2);
  }catch(e){say(e.message==='stopped'?'Stopped. Nothing was changed.':'The AI could not run here. Check your connection and try again.')}
  finally{scanOn=false;cache.forEach(i=>i.src='');$('cauto').disabled=false;$('cstop').hidden=true}};

// ---------- script ----------
function build(){
  const sec=+$('csec').value,gain=+$('cint').value/100;$('csecv').textContent=sec+' s';$('cintv').textContent=$('cint').value+'%';
  times=[];let t=0;panels.forEach(p=>{const d=Math.max(2,(p.b-p.a)/1.3*sec,window.FSVoice?.need(p)||0);times.push([t,t+d]);t+=d});dur=t;
  const runs=[];panels.forEach((p,i)=>{const e=paceOf(i),l=runs[runs.length-1];if(l&&l.e===e&&!(e==='build'&&p.p&&!p.g&&paceOf(i-1)!=='build'))l.b=times[i][1];else runs.push({e,a:times[i][0],b:times[i][1]})});
  let c=0,pos=0,up=true;const raw=[{t:0,v:0}],put=(t,v)=>{if(t>raw[raw.length-1].t+.001)raw.push({t,v})};
  for(const r of runs){const k=PACE[r.e];if(!k.spm){c=Math.max(c,r.a);put(c,pos);c=Math.max(c,r.b);put(c,pos);continue}
    c=Math.max(c,r.a);put(c,pos);for(;;){const f=cl((c-r.a)/(r.b-r.a),0,1),spm=(k.spm[0]+(k.spm[1]-k.spm[0])*f)*gain,v=up?k.hi:k.lo,h=Math.max(30/spm,Math.abs(v-pos)/MAXV);if(c+h>r.b+h*.5)break;c+=h;pos=v;put(c,pos);up=!up}}
  put(dur,pos);
  const lo=A.P('lo'),hi=A.P('hi'),off=A.P('off');acts=raw.map(p=>({at:Math.round(p.t*1000+off),pos:Math.round(lo+(hi-lo)*p.v/100)})).filter((p,i,a)=>p.at>=0&&(!i||p.at>a[i-1].at));
  A.setActs(acts);
  const some=panels.some(p=>p.p&&p.p!=='pause')||window.FSVoice?.has();$('cinfo').textContent=panels.length?`${fmt(dur)} long · ${panels.filter(p=>p.p).length} of ${panels.length} panels tagged`:'';$('cdl').disabled=$('ccopy').disabled=$('cgo').disabled=!some}
$('csec').oninput=$('cint').oninput=build;['lo','hi','off'].forEach(k=>$('c_'+k).addEventListener('input',()=>{if(panels.length&&!playing())build()}));
const json=()=>JSON.stringify({version:'1.0',inverted:false,range:100,metadata:{creator:'Funscript generator',title},actions:acts});
$('cdl').onclick=()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([json()],{type:'application/json'}));a.download=title.replace(/[\\/:*?"<>|]/g,'')+'.funscript';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),9e3);say('Saved the script.')};
$('ccopy').onclick=async()=>{try{await navigator.clipboard.writeText(json());say('Copied the script.')}catch(e){say('Copy was blocked by the browser.')}};

// ---------- player ----------
const box=$('cplayer'),view=$('cview'),strip=$('cstrip');let raf=0,lock=null;const playing=()=>!box.hidden;
function focus(i,end){const W=strip.clientWidth||1,V=view.clientHeight/W,p=panels[i],h=p.b-p.a;return h<=V*.95?(p.a+p.b)/2:end?p.b-V/2+.03:p.a+V/2-.03}
const smooth=f=>f*f*(3-2*f);
function scrollAt(t){let i=times.findIndex(x=>t<x[1]);if(i<0)i=times.length-1;const [a,b]=times[i],y0=focus(i,false),y1=focus(i,true),g=Math.min(.7,(b-a)/3),still=matchMedia('(prefers-reduced-motion:reduce)').matches;
  let y=t-a<g&&i&&!still?focus(i-1,true)+(y0-focus(i-1,true))*smooth((t-a)/g):y0+(y1-y0)*cl((t-a-g)/Math.max(.1,b-a-g),0,1);
  view.scrollTop=y*strip.clientWidth-view.clientHeight/2+strip.offsetTop;return i}
function frame(){if(!playing())return;const t=Math.min(cv.currentTime,dur);const i=scrollAt(t);$('cseek').value=t;$('ctime').textContent=fmt(t)+' / '+fmt(dur);$('cnow').textContent=PACE[paceOf(i)].l;if(!cv.paused&&t<dur)window.FSVoice?.enter(i,t-times[i][0]);$('cfill').style.height=A.posIn(acts,t*1000+0)+'%';if(t>=dur&&!cv.paused){cv.pause()}syncBtn();raf=requestAnimationFrame(frame)}
const syncBtn=()=>{const s=cv.paused?'Play':'Pause';if($('cpp').textContent!==s)$('cpp').textContent=s};
async function startPlay(from){window.FSVoice?.prime();build();$('cseek').max=dur;box.hidden=false;view.append(strip);document.documentElement.style.overflow='hidden';box.classList.add('on');cv.currentTime=from;frame();$('chandy').textContent=A.handyReady()?'Handy connected':'Handy not connected: preview only';cv.play();try{lock=await navigator.wakeLock?.request('screen')}catch(e){}}
function stopPlay(){if(!playing())return;const t=cv.currentTime;cv.pause();window.FSVoice?.halt();cancelAnimationFrame(raf);box.hidden=true;$('cholder').append(strip);document.documentElement.style.overflow='';lock?.release?.();lock=null;let i=times.findIndex(x=>t<x[1]);pick(i<0?panels.length-1:i,true)}
$('cgo').onclick=()=>startPlay(sel>0?times[sel][0]:0);$('cgo0').onclick=()=>{if(!$('cgo').disabled)startPlay(0)};
const toggle=()=>{if(cv.paused){if(cv.currentTime>=dur-.05)cv.currentTime=0;window.FSVoice?.prime();cv.play()}else{cv.pause();window.FSVoice?.halt()}};
$('cpp').onclick=toggle;$('cclose').onclick=stopPlay;$('cseek').oninput=e=>{cv.currentTime=+e.target.value;window.FSVoice?.halt()};
view.addEventListener('click',toggle);for(const n of['touchmove','wheel'])view.addEventListener(n,e=>e.preventDefault(),{passive:false});
addEventListener('keydown',e=>{if(!playing())return;if(e.key==='Escape')stopPlay();else if(e.key===' '&&e.target.tagName!=='BUTTON'){e.preventDefault();toggle()}});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing()){cv.pause();window.FSVoice?.halt()}});addEventListener('hashchange',()=>{stopPlay();if(location.hash==='#comic')list()});

// ---------- saved comics (this browser only) ----------
let db=null;const open=()=>db?Promise.resolve(db):new Promise((ok,no)=>{const r=indexedDB.open('fs-comics',1);r.onupgradeneeded=()=>r.result.createObjectStore('items',{keyPath:'id'});r.onsuccess=()=>ok(db=r.result);r.onerror=()=>no(r.error)});
const tx=(m,f)=>open().then(d=>new Promise((ok,no)=>{const t=d.transaction('items',m),q=f(t.objectStore('items'));t.oncomplete=()=>ok(q.result);t.onerror=t.onabort=()=>no(t.error)}));
$('csave').onclick=async()=>{try{say('Saving…');id=id||'c'+Date.now().toString(36);await tx('readwrite',s=>s.put({id,title,created:Date.now(),pages:pages.map(p=>({blob:p.blob,w:p.w,h:p.h,flat:p.flat})),panels,sec:$('csec').value,int:$('cint').value,lay:$('clay').value,voice:window.FSVoice?.state()}));say('Saved on this device.');list()}catch(e){say('Could not save. The device may be out of space, or storage is blocked.')}};
async function list(){let l=[];try{l=await tx('readonly',s=>s.getAll())}catch(e){}l.sort((a,b)=>b.created-a.created);const u=$('csaved');u.replaceChildren();$('csavedh').hidden=!l.length;
  for(const it of l){const d=document.createElement('div'),n=document.createElement('b'),o=document.createElement('button'),x=document.createElement('button');d.className='row';n.textContent=`${it.title} (${it.pages.length} page${it.pages.length===1?'':'s'})`;o.textContent='Open';x.textContent='Delete';
    o.onclick=()=>{stopPlay();clearPages();undo=[];id=it.id;title=it.title;pages=it.pages.map(p=>({...p,url:URL.createObjectURL(p.blob),r:p.h/p.w}));panels=it.panels;$('csec').value=it.sec;$('cint').value=it.int;$('clay').value=it.lay;sel=0;show();window.FSVoice?.load(it.voice);say('Opened.');scrollTo(0,0)};
    x.onclick=async()=>{if(x.dataset.sure){await tx('readwrite',s=>s.delete(it.id));if(id===it.id)id=null;list()}else{x.dataset.sure='1';x.textContent='Tap again to delete'}};d.append(n,o,x);u.append(d)}}
// what voice.js needs
window.FSComic={get panels(){return panels},height:H,playing,mark,rebuild:()=>{if(!playing()){build();window.FSVoice?.draw()}},
  async picture(a,b,W){const c=document.createElement('canvas');c.width=W;c.height=Math.max(8,Math.round((b-a)*W));const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,W,c.height);let y=0;for(const q of pages){if(y<b&&y+q.r>a){const im=await openImg(q.url);x.drawImage(im,0,(y-a)*W,W,q.r*W);im.src=''}y+=q.r}return c}};
list();
}
