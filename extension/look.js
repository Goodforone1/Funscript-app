// Funscript Live — comic pages (worker side). Gets one picture of the visible tab, says what's in it, and drops it.
// Nothing is saved or sent: only scores and which rows are blank go back to the page.
async function lookScan(c){const k=DS/Math.max(c.width,c.height),q=document.createElement('canvas');q.width=q.height=DS;const x=q.getContext('2d',{willReadFrequently:true});x.fillStyle='#000';x.fillRect(0,0,DS,DS);x.drawImage(c,0,0,c.width*k,c.height*k);
  const px=x.getImageData(0,0,DS,DS).data,N=DS*DS,inp=new Float32Array(3*N);for(let i=0;i<N;i++){inp[i]=px[i*4]/255;inp[N+i]=px[i*4+1]/255;inp[2*N+i]=px[i*4+2]/255}
  const out=await session.run({[session.inputNames[0]]:new ort.Tensor('float32',inp,[1,3,DS,DS])}),t=out[session.outputNames[0]],o=t.data,n=t.dims[2],r=new Float32Array(18);for(let j=0;j<n;j++)for(let b=0;b<18;b++){const v=o[(4+b)*n+j];if(v>r[b])r[b]=v}return r}
const lookSure=r=>r[14]>.25&&(Math.max(r[4],r[6])>.25||Math.max(r[1],r[12])>.3);
async function look(m){
  await loadAI();const bmp=await createImageBitmap(await (await fetch(m.url)).blob()),s=bmp.width/m.vw,W=480,H=Math.max(8,Math.round(W*m.crop.h/m.crop.w)),c=document.createElement('canvas');c.width=W;c.height=H;
  const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(bmp,m.crop.x*s,m.crop.y*s,m.crop.w*s,m.crop.h*s,0,0,W,H);bmp.close();
  const w=100,h=Math.max(1,Math.round(100*m.crop.h/m.crop.w)),f=document.createElement('canvas');f.width=w;f.height=h;const fx=f.getContext('2d',{willReadFrequently:true});fx.drawImage(c,0,0,w,h);const d=fx.getImageData(0,0,w,h).data;let flat='',busy=0,prev=null;
  for(let y=0;y<h;y++){let a=255,b=0;const row=new Uint8Array(w);for(let i=0;i<w;i++){const k=(y*w+i)*4,v=(d[k]*77+d[k+1]*150+d[k+2]*29)>>8;row[i]=v;if(i&&i<w-1){if(v<a)a=v;if(v>b)b=v}if(i&&prev&&Math.abs(v-row[i-1])+Math.abs(v-prev[i])>50)busy++}prev=row;flat+=b-a<20?'1':'0'}
  const best=new Float32Array(18),see=async q=>{const r=await lookScan(q);for(let k=0;k<18;k++)best[k]=Math.max(best[k],r[k])};await see(c);
  if(!lookSure(best)){const q=document.createElement('canvas'),sw=Math.round(W*.62),sh=Math.round(H*.62);q.width=sw;q.height=sh;const qx=q.getContext('2d');for(const [u,v] of[[0,0],[1,0],[0,1],[1,1]]){qx.drawImage(c,Math.round((W-sw)*u),Math.round((H-sh)*v),sw,sh,0,0,sw,sh);await see(q)}
    const z=x.getImageData(0,0,W,H);for(let i=0;i<z.data.length;i++)if(i%4<3)z.data[i]=(z.data[i]-128)*1.35+140;x.putImageData(z,0,0);await see(c)}
  return {ok:true,v:Array.from(best,v=>Math.round(v*100)/100),flat,e:Math.round(busy/(w*h)*1000)/1000}}
chrome.runtime.onMessage.addListener((m,s,reply)=>{if(m.to!=='off'||m.type!=='look')return;look(m).then(reply,e=>reply({ok:false,error:String(e&&e.message||e)}));return true});
