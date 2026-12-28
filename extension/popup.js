'use strict';
const $=id=>document.getElementById(id);
const OPTS=['lo','hi','sens','adj'];let tab=null;
async function init(){
  [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  const s=await chrome.storage.local.get(['hkey','opts']);$('hkey').value=s.hkey||'';
  const o=s.opts||{};for(const k of OPTS)if(o[k]!=null)$(k).value=o[k];$('invert').checked=!!o.invert;$('useAI').checked=o.useAI!==false;$('follow').value=o.follow||'speed';
  for(const k of OPTS){$('o'+k).textContent=$(k).value;$(k).oninput=()=>{$('o'+k).textContent=$(k).value;saveOpts()}}
  $('invert').onchange=saveOpts;$('follow').onchange=saveOpts;$('useAI').onchange=saveOpts;
  render((await chrome.storage.session.get('status')).status);showSaved();
}
function opts(){const o={};for(const k of OPTS)o[k]=+$(k).value;o.invert=$('invert').checked;o.useAI=$('useAI').checked;o.follow=$('follow').value;return o}
function saveOpts(){const o=opts();chrome.storage.local.set({opts:o});chrome.runtime.sendMessage({to:'bg',type:'opts',opts:o})}
$('hsave').onclick=async()=>{await chrome.storage.local.set({hkey:$('hkey').value.trim()});$('hst').textContent='Saved. It connects when you tap Start or Play.'};
$('go').onclick=async()=>{
  if(!tab)return;$('go').disabled=true;$('st').textContent='Starting…';
  try{
    const streamId=await chrome.tabCapture.getMediaStreamId({targetTabId:tab.id}); // needs this click
    const r=await chrome.runtime.sendMessage({to:'bg',type:'start',tabId:tab.id,streamId,opts:opts()});
    if(!r||!r.ok)throw new Error(r&&r.error||'could not start');
  }catch(e){$('st').innerHTML='<span class="err">Couldn\'t start: '+(e.message||e)+'</span>';$('go').disabled=false}
};
const paceShow=async comic=>{if(!tab)return;await chrome.storage.local.set({opts:opts()});const r=await chrome.runtime.sendMessage({to:'bg',type:'paceShow',tabId:tab.id,comic});if(r&&r.ok)window.close();else $('pst').textContent='This page can\'t be read. Browser pages and the web store don\'t allow it.'};
$('pace').onclick=()=>paceShow(false);$('comic').onclick=()=>paceShow(true);
$('cgo').onclick=async()=>{let u=$('clink').value.trim();if(u&&!/^https?:/i.test(u))u='https://'+u;try{u=new URL(u).href}catch(e){$('pst').textContent='That doesn\'t look like a link.';return}
  await chrome.storage.local.set({opts:opts()});await chrome.runtime.sendMessage({to:'bg',type:'comicOpen',url:u});window.close()};
$('clink').onkeydown=e=>{if(e.key==='Enter')$('cgo').click()};
$('stop').onclick=()=>chrome.runtime.sendMessage({to:'bg',type:'stop'});
function render(s){
  const run=!!(s&&s.running&&Date.now()-s.t<5000);$('go').disabled=run;$('stop').disabled=!run;
  if(s)$('st').innerHTML=`<b>${run?'Live':'Idle'}</b> · ${esc(s.text||'')}`+(run?`<br>${s.strokes} stroke points${s.handy?` · ${s.done||0} of ${s.sent} Handy moves went through`:''}`:'')+(s.herr?`<br><span class="err">Handy: ${esc(s.herr)}${s.fail?` (${s.fail} failed)`:''}</span>`:'')+(run&&s.left!=null?`<br><small>Handy server: ${s.left} requests left right now</small>`:'');
  $('lvl').style.width=(s&&s.live!=null&&run?s.live:0)+'%';$('pstop').hidden=!(s&&s.replay);
}
const esc=t=>String(t).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
chrome.storage.onChanged.addListener((ch,area)=>{if(area==='session'&&ch.status)render(ch.status.newValue);if(area==='local'&&ch.scripts)showSaved()});
// a script already made for the video on this page
async function showSaved(){
  if(!tab)return;const all=(await chrome.storage.local.get('scripts')).scripts||{};
  let base='';try{const x=new URL(tab.url);base=x.origin+x.pathname+(x.searchParams.get('v')?'?v='+x.searchParams.get('v'):'')}catch(e){}
  const keys=Object.keys(all).filter(k=>k.split('#')[0]===base).sort((a,b)=>all[b].saved-all[a].saved),k=keys[0];
  $('saved').hidden=!k;if(!k)return;const s=all[k];
  $('stitle').textContent='Saved script: '+(s.title||'this video');$('sinfo').textContent=`${s.actions.length} stroke points · made ${new Date(s.saved).toLocaleString()}`;
  $('play').onclick=()=>{chrome.runtime.sendMessage({to:'bg',type:'replay',key:k,tabId:tab.id});$('st').textContent='Connecting the Handy…'};
  $('pstop').onclick=()=>chrome.runtime.sendMessage({to:'bg',type:'replayStop'});
  $('dl').onclick=()=>{const name=(s.title||'script').replace(/[^\p{L}\p{N} ._-]+/gu,' ').trim().slice(0,80)||'script';
    chrome.runtime.sendMessage({to:'bg',type:'download',name:name+'.funscript',text:JSON.stringify({version:'1.0',inverted:false,range:100,actions:s.actions})})};
}
setInterval(async()=>render((await chrome.storage.session.get('status')).status),1000);
init();
