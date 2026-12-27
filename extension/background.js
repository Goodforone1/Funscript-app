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
// closing the watched tab ends live tracking
chrome.tabs.onRemoved.addListener(async id=>{const {tabId}=await chrome.storage.session.get('tabId');if(id===tabId&&await chrome.offscreen.hasDocument())chrome.runtime.sendMessage({to:'off',type:'stop'}).catch(()=>{})});
