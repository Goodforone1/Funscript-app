// Funscript Live — how a pace is guessed. Same rules as comic.js in the web app: change both together.
if(!window.__fsRules)window.__fsRules=(()=>{
const LV={none:0,tease:1,sex:2,contact:3},CATCH={careful:1,normal:.55,more:.3}; // how sure it has to be; drawn art scores much lower than photos
function levelOf(r,k){const m=r[14],e=Math.max(r[4],r[6]),b=Math.max(r[2],r[3]),f=Math.max(r[1],r[12]),soft=Math.max(r[13],r[16],r[17],r[0]);
  if(m>.25*k&&(e>.25*k||f>.3))return LV.contact;if(m>.3*k||e>.35*k||(b>.5*k&&m+e>.3*k))return LV.sex;return b>.35*k||soft>.7*k?LV.tease:LV.none}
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
function applyGuess(P,mode){const k=CATCH[mode]||.55; // uses what was seen in the last look, so changing how much it catches needs no new scan
  let L=P.map(p=>p.v?levelOf(p.v,k):0);const near=i=>{for(let d=1;d<=4;d++)if(L[i-d]>=2||L[i+d]>=2)return true;return false};
  L=L.map((v,i)=>v>=2&&!near(i)&&levelOf(P[i].v,1)<2?Math.min(v,1):v); // one faint hit on its own is probably a mistake
  const P2=paceFrom(L,P.map(p=>p.e||0),{careful:2,normal:5,more:9}[mode]);return {any:L.some(v=>v>0),P2,panels:P.map((p,i)=>p.p&&p.u?p:{...p,p:P2[i],g:1,u:0})}}
return {applyGuess};
})();
