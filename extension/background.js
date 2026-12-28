// Funscript Live — background. Starts the hidden worker page that watches the tab, and puts the small
// video finder into the page.
async function ensureOffscreen(){
  if(await chrome.offscreen.hasDocument())return;
  await chrome.offscreen.createDocument({url:'offscreen.html',reasons:['USER_MEDIA'],justification:'Watch the video in the tab to make a funscript live'});
}
chrome.runtime.onMessage.addListener((m,sender,reply)=>{
  if(m.to!=='bg')return;
  (async()=>{
    try{
      if(m.type==='start'){
        await ensureOffscreen();
        await chrome.scripting.executeScript({target:{tabId:m.tabId,allFrames:true},files:['content.js']}).catch(()=>{});
        await chrome.storage.session.set({tabId:m.tabId});
        await chrome.runtime.sendMessage({to:'off',type:'start',streamId:m.streamId,tabId:m.tabId,opts:m.opts});
        reply({ok:true});
      }else if(m.type==='stop'){
        if(await chrome.offscreen.hasDocument())await chrome.runtime.sendMessage({to:'off',type:'stop'}).catch(()=>{});
        const {tabId}=await chrome.storage.session.get('tabId');if(tabId)chrome.tabs.sendMessage(tabId,{to:'page',type:'stop'}).catch(()=>{});
        reply({ok:true});
      }else if(m.type==='opts'||m.type==='replay'||m.type==='replayStop'){
        if(m.type==='replay'){await ensureOffscreen();await chrome.scripting.executeScript({target:{tabId:m.tabId,allFrames:true},files:['content.js']}).catch(()=>{});
          chrome.tabs.sendMessage(m.tabId,{to:'page',type:'start'}).catch(()=>{});await chrome.storage.session.set({tabId:m.tabId})}
        if(await chrome.offscreen.hasDocument())await chrome.runtime.sendMessage({...m,to:'off'}).catch(()=>{});
        reply({ok:true});
      }else if(m.type==='paceShow'){ // the floating pace buttons
        const {paceTab}=await chrome.storage.session.get('paceTab');if(paceTab&&paceTab!==m.tabId)await paceEnd();
        await chrome.storage.session.set({paceTab:m.tabId,paceComic:!!m.comic});await showPanel(m.tabId,!!m.comic,false);reply({ok:true});
      }else if(m.type==='comicOpen'){ // a pasted link: open it, then read it once it has loaded
        await paceEnd();const t=await chrome.tabs.create({url:m.url,active:true});await chrome.storage.session.set({paceTab:t.id,paceComic:true,paceAuto:t.id});reply({ok:true});
      }else if(m.type==='snap'){ // one picture of what's on screen, for the AI on this computer. It isn't kept
        const t=sender.tab,{paceTab}=await chrome.storage.session.get('paceTab');if(!t||t.id!==paceTab)return reply({ok:false,error:'Open the panel on this page again.'});
        if(!(await chrome.tabs.get(t.id)).active)return reply({ok:false,error:'Stopped: keep this tab in front while it reads.'});
        await ensureOffscreen();const url=await chrome.tabs.captureVisibleTab(t.windowId,{format:'jpeg',quality:80});reply(await chrome.runtime.sendMessage({to:'off',type:'look',url,crop:m.crop,vw:m.vw}));
      }else if(m.type==='pace'){
        const {paceTab}=await chrome.storage.session.get('paceTab');if(!sender.tab||sender.tab.id!==paceTab)return reply({ok:false});
        if(m.p==='pause'||!m.p){if(!await chrome.offscreen.hasDocument()){chrome.tabs.sendMessage(paceTab,{to:'page',type:'paceState',want:'pause',text:'Paused'}).catch(()=>{});return reply({ok:true})}}else await ensureOffscreen();
        const {opts}=await chrome.storage.local.get('opts');await chrome.runtime.sendMessage({to:'off',type:'pace',p:m.p,gain:m.gain,ms:m.ms,opts}).catch(()=>{});reply({ok:true});
      }else if(m.type==='paceClose'){
        await chrome.storage.session.remove('paceTab');await paceEnd();reply({ok:true});
      }else if(m.type==='paceState'){
        const {paceTab}=await chrome.storage.session.get('paceTab');if(paceTab)chrome.tabs.sendMessage(paceTab,{...m,to:'page'}).catch(()=>{});reply({ok:true});
      }else if(m.type==='pos'){
        const {tabId}=await chrome.storage.session.get('tabId');if(tabId)chrome.tabs.sendMessage(tabId,{...m,to:'page'}).catch(()=>{});reply({ok:true});
      }else if(m.type==='store'){
        const A=chrome.storage[m.area];reply(m.op==='get'?(await A.get(m.keys)):(await A.set(m.data),{ok:true}));
      }else if(m.type==='download'){
        const url='data:application/json;charset=utf-8,'+encodeURIComponent(m.text);
        await chrome.downloads.download({url,filename:m.name,saveAs:true});reply({ok:true});
      }
    }catch(e){reply({ok:false,error:String(e&&e.message||e)})}
  })();
  return true;
});
async function showPanel(tabId,comic,auto){
  await chrome.scripting.executeScript({target:{tabId},files:comic?['pacepanel.js','comicrules.js','pagecomic.js']:['pacepanel.js']});
  if(comic)await chrome.scripting.executeScript({target:{tabId},args:[auto],func:a=>window.__fsComic&&window.__fsComic.start(a)})}
async function paceEnd(){if(await chrome.offscreen.hasDocument())await chrome.runtime.sendMessage({to:'off',type:'paceEnd'}).catch(()=>{})}
// going to the next chapter stops the Handy; the buttons come back, paused, once the new page is up
chrome.tabs.onUpdated.addListener(async(id,ch)=>{if(!ch.status)return;const {paceTab}=await chrome.storage.session.get('paceTab');if(id!==paceTab)return;
  if(ch.status==='loading'){if(await chrome.offscreen.hasDocument())chrome.runtime.sendMessage({to:'off',type:'pace',p:'pause'}).catch(()=>{})}
  else{const {paceComic,paceAuto}=await chrome.storage.session.get(['paceComic','paceAuto']);await showPanel(id,!!paceComic,paceAuto===id).then(()=>paceAuto===id&&chrome.storage.session.remove('paceAuto')).catch(()=>{})}});
chrome.tabs.onActivated.addListener(async a=>{const {paceTab}=await chrome.storage.session.get('paceTab');if(!paceTab||a.tabId===paceTab)return; // switched to another tab
  const t=await chrome.tabs.get(paceTab).catch(()=>null);if(t&&t.windowId===a.windowId&&!t.active&&await chrome.offscreen.hasDocument()){chrome.runtime.sendMessage({to:'off',type:'pace',p:'pause'}).catch(()=>{});chrome.tabs.sendMessage(paceTab,{to:'page',type:'paceState',want:'pause',force:true,text:'Paused: you switched tabs.'}).catch(()=>{})}});
chrome.tabs.onRemoved.addListener(async id=>{const {paceTab}=await chrome.storage.session.get('paceTab');if(id===paceTab){await chrome.storage.session.remove('paceTab');await paceEnd()}});
// closing the watched tab ends live tracking
chrome.tabs.onRemoved.addListener(async id=>{const {tabId}=await chrome.storage.session.get('tabId');if(id===tabId&&await chrome.offscreen.hasDocument())chrome.runtime.sendMessage({to:'off',type:'stop'}).catch(()=>{})});
