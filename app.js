'use strict';
function vhValidColor(value){return typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value)}
function vhColorEditor(root,initial,defaultColor){
 const input=root.querySelector('input[type=color]');
 const buttons=[...root.querySelectorAll('button[data-color]')];
 const palette=root.querySelector('.vh-palette'),preview=root.querySelector('.vh-preview'),label=root.querySelector('.vh-current-text');
 function set(value){
  value=vhValidColor(value)?value.toLowerCase():'';
  root.dataset.value=value;
  input.value=value||defaultColor;
  for(const b of buttons)b.setAttribute('aria-pressed',String(b.dataset.color===value));
  palette.dataset.selected=String(!!value&&!buttons.some(b=>b.dataset.color===value));
  preview.style.backgroundColor=value||defaultColor;
  label.textContent=value==='#ffffff'?'Hvid':value==='#000000'?'Sort':value?'Valgt farve':'Standardbaggrund';
 }
 for(const b of buttons)b.onclick=()=>set(b.dataset.color);
 input.oninput=input.onchange=()=>set(input.value);
 const reset=root.querySelector('.vh-color-reset');if(reset)reset.onclick=()=>set('');
 set(initial);
}

const VH_VIEW_ID='billeder', VH_VIEW_DEFAULT='#000000', VH_VIEW_PORTAL_KEY='aes-portal-settings-v1',
 VH_VIEW_LOCAL_KEY='vh-view-local-v1:'+VH_VIEW_ID;
function vhViewOrientation(v){return ['default','portrait','landscape'].includes(v)?v:'default'}
function vhViewRecord(){
 try{
  const portal=JSON.parse(localStorage.getItem(VH_VIEW_PORTAL_KEY));
  const app=Array.isArray(portal?.apps)?portal.apps.find(a=>{
   try{const u=new URL(a.url,location.href);return u.origin===location.origin&&u.pathname.split('/')[1]==='vh-'+VH_VIEW_ID}catch{return false}
  }):null;
  if(app)return {portal,app};
 }catch{}
 return null;
}
function vhReadView(){
 let saved=vhViewRecord()?.app;
 if(!saved)try{saved=JSON.parse(localStorage.getItem(VH_VIEW_LOCAL_KEY))}catch{}
 return {orientation:vhViewOrientation(saved?.orientation),background:vhValidColor(saved?.background)?saved.background.toLowerCase():''};
}
function vhViewPaint(){
 const view=vhReadView(),root=document.documentElement;
 const color=view.background||VH_VIEW_DEFAULT;
 const rgb=color.slice(1).match(/../g).map(x=>parseInt(x,16));
 // WCAG relative luminance: choose black/dark or white with stronger contrast.
 const lin=rgb.map(n=>{n/=255;return n<=.04045?n/12.92:Math.pow((n+.055)/1.055,2.4)});
 const lum=lin[0]*.2126+lin[1]*.7152+lin[2]*.0722;
 root.style.setProperty('--vh-view-bg',color);
 root.style.setProperty('--vh-view-fg',view.background?(lum>.179?'#000000':'#ffffff'):'#ffffff');
 root.dataset.vhCustomBackground=view.background?'true':'false';
}
function vhViewOpen(){
 const v=vhReadView();
 document.getElementById('vhViewDetails').open=false;
 document.getElementById('vhViewDirection').value=v.orientation;
 document.getElementById('vhViewHint').textContent=window.parent===window?
 'Retningen gælder, når appen åbnes fra Vores Hverdag. Ved direkte åbning følger appen enhedens skærmretning.':
 'Skærmretningen synkroniseres med portalens samlede oversigt.';
 vhColorEditor(document.getElementById('viewColor'),v.background,VH_VIEW_DEFAULT);
}
function vhViewSave(){
 const view={orientation:vhViewOrientation(document.getElementById('vhViewDirection').value),background:document.getElementById('viewColor').dataset.value||''};
 const record=vhViewRecord();
 if(record){
  record.app.orientation=view.orientation;
  if(vhValidColor(view.background))record.app.background=view.background;else delete record.app.background;
  localStorage.setItem(VH_VIEW_PORTAL_KEY,JSON.stringify(record.portal));
 }else localStorage.setItem(VH_VIEW_LOCAL_KEY,JSON.stringify(view));
 vhViewPaint();
 if(window.parent!==window)window.parent.postMessage({type:'VH_VIEW_CHANGED'},location.origin);
}
vhViewPaint();
window.addEventListener('storage',e=>{if(e.key===VH_VIEW_PORTAL_KEY||e.key===VH_VIEW_LOCAL_KEY)vhViewPaint()});


const $=id=>document.getElementById(id);
let db,photos=[],index=0,timer,pauseTimer,paused=false,admin=false,url,thumbs=[],busy=false,taps=0,lastTap=0,pending=Promise.resolve();

function openDB(){return new Promise((resolve,reject)=>{const r=indexedDB.open('aes-billeder',1);r.onupgradeneeded=()=>r.result.createObjectStore('photos',{keyPath:'id',autoIncrement:true});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
function transaction(mode,fn){return new Promise((resolve,reject)=>{const t=db.transaction('photos',mode);let r=fn(t.objectStore('photos'));t.oncomplete=()=>resolve(r?.result);t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error);});}
async function load(){photos=await transaction('readonly',s=>s.getAll());index=Math.min(index,Math.max(0,photos.length-1));}

/* Oplæsning er et frivilligt valg for det aktuelle besøg i billedappen. */
const photoSynth=window.speechSynthesis;
const photoFully=typeof fully!=='undefined'&&typeof fully.textToSpeech==='function';
const photoPortalFully=photoFully&&window.parent!==window&&new URLSearchParams(location.search).get('vhPortal')==='1';
let readEnabled=false,photoFrame=0,spokenFrame=-1,activeSpeech=null,speechTimeout,speechSequence=0;
function spokenTitle(value){
 const title=String(value||'').trim();
 // Kun kendte relationer omsættes; andre titler læses som skrevet.
 const split=title.match(/^(.+?)\s+[-–—]\s+(.+)$/);
 if(!split)return title;
 const name=split[1].trim();
 let relation=split[2].trim().replace(/^\(er\s+di[nt]\)\s*/i,'').replace(/^er\s+di[nt]\s+/i,'').replace(/^di[nt]\s+/i,'').trim().toLowerCase();
 const possessive={søn:'din',datter:'din',mor:'din',far:'din',mand:'din',kone:'din',ægtefælle:'din',partner:'din',bror:'din',søster:'din',ven:'din',veninde:'din',nabo:'din',svigersøn:'din',svigerdatter:'din',svigermor:'din',svigerfar:'din',niece:'din',nevø:'din',fætter:'din',kusine:'din',barnebarn:'dit',oldebarn:'dit',barn:'dit',bedstemor:'din',bedstefar:'din',mormor:'din',morfar:'din',farmor:'din',farfar:'din',stedsøn:'din',steddatter:'din'};
 if(!Object.prototype.hasOwnProperty.call(possessive,relation))return title;
 return name+' er '+possessive[relation]+' '+relation+'.';
}
function paintRead(){
 const b=$('photoRead');b.textContent=readEnabled?'■ Stop oplæsning':'🔊 Læs op';b.setAttribute('aria-pressed',String(readEnabled));
}
function reportSpeechError(){
 readEnabled=false;paintRead();
 const n=$('photoSpeechNotice');n.textContent='Oplæsning kunne ikke startes. Prøv igen.';n.hidden=false;
}
function stopTitleSpeech(){
 const old=activeSpeech;activeSpeech=null;clearTimeout(speechTimeout);
 if(!old)return;
 try{
  if(photoPortalFully)window.parent.postMessage({type:'VH_TTS_STOP',id:old.id},location.origin);
  else if(photoFully&&typeof fully.stopTextToSpeech==='function')fully.stopTextToSpeech();
  else if(!photoFully)photoSynth?.cancel();
 }catch(e){}
}
function finishTitleSpeech(active,error=false){
 if(activeSpeech!==active)return;
 activeSpeech=null;clearTimeout(speechTimeout);
 if(error)reportSpeechError();
 if(updateReady&&!admin&&!busy&&!paused){location.reload();return}
 schedule();
}
window.vhPhotoSpeechDone=()=>{if(photoFully&&!photoPortalFully&&activeSpeech)finishTitleSpeech(activeSpeech)};
window.vhPhotoSpeechError=()=>{if(photoFully&&!photoPortalFully&&activeSpeech)finishTitleSpeech(activeSpeech,true)};
window.addEventListener('message',e=>{
 if(!photoPortalFully||e.origin!==location.origin||e.source!==window.parent||!activeSpeech||e.data?.id!==activeSpeech.id)return;
 if(e.data.type==='VH_TTS_DONE')finishTitleSpeech(activeSpeech);
 else if(e.data.type==='VH_TTS_ERROR')finishTitleSpeech(activeSpeech,true);
});
function readCurrentTitle(force=false){
 if(!readEnabled||admin||document.hidden||!photos.length||(!force&&spokenFrame===photoFrame))return;
 const text=spokenTitle(photos[index]?.title);
 if(!text)return;
 spokenFrame=photoFrame;
 clearTimeout(timer);stopTitleSpeech();
 const active={id:'photo-'+Date.now()+'-'+(++speechSequence)};
 activeSpeech=active;
 // En langsom oplæsning må ikke få billedrammen til at gå i stå.
 speechTimeout=setTimeout(()=>{if(activeSpeech===active){stopTitleSpeech();reportSpeechError();schedule()}},Math.max(15000,Math.min(60000,text.length*200+10000)));
 if(photoFully){
  try{
   if(photoPortalFully)window.parent.postMessage({type:'VH_TTS_START',id:active.id,text},location.origin);
   else{
    try{fully.bind('ttsUtteranceDone','window.vhPhotoSpeechDone();');fully.bind('ttsUtteranceError','window.vhPhotoSpeechError();')}catch(e){}
    fully.textToSpeech(text,'da_DK');
   }
  }catch(e){finishTitleSpeech(active,true)}
  return;
 }
 if(!photoSynth||typeof SpeechSynthesisUtterance==='undefined'){finishTitleSpeech(active,true);return}
 try{
  const utterance=new SpeechSynthesisUtterance(text);active.utterance=utterance;utterance.lang='da-DK';utterance.rate=.9;
  const voice=photoSynth.getVoices().find(v=>v.lang.toLowerCase().startsWith('da'));if(voice)utterance.voice=voice;
  utterance.onend=()=>finishTitleSpeech(active);utterance.onerror=()=>finishTitleSpeech(active,true);
  photoSynth.speak(utterance);
 }catch(e){finishTitleSpeech(active,true)}
}
$('photoRead').onclick=()=>{
 $('photoSpeechNotice').hidden=true;
 readEnabled=!readEnabled;paintRead();
 if(readEnabled){readCurrentTitle(true);schedule()}
 else{stopTitleSpeech();schedule()}
};
function measureControls(){document.documentElement.style.setProperty('--photo-controls-height',$('controls').hidden?'0px':$('controls').offsetHeight+'px')}
if(window.ResizeObserver)new ResizeObserver(measureControls).observe($('controls'));
window.addEventListener('resize',measureControls);
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){clearTimeout(timer);stopTitleSpeech()}
 else if(!admin){schedule()}
});
window.addEventListener('pagehide',()=>{clearTimeout(timer);stopTitleSpeech()});

function stop(){clearTimeout(timer);clearTimeout(pauseTimer);}
function schedule(){clearTimeout(timer);if(!admin&&!paused&&!document.hidden&&!activeSpeech&&photos.length>1)timer=setTimeout(()=>move(1),5000);}
function show(){
 stopTitleSpeech();const frame=++photoFrame;
 if(url)URL.revokeObjectURL(url);url=null;
 $('stage').querySelector('img')?.remove();$('empty').hidden=photos.length>0;$('controls').hidden=!photos.length;
 if(!photos.length){measureControls();return}
 const p=photos[index];url=URL.createObjectURL(p.blob);
 const img=new Image();img.alt=p.title||'Billede';
 img.onload=()=>{if(frame===photoFrame)readCurrentTitle()};
 img.src=url;$('stage').append(img);
 $('caption').textContent=p.title;$('count').textContent=(index+1)+'/'+photos.length;
 measureControls();
}
function move(delta){if(!photos.length||admin)return;index=(index+delta+photos.length)%photos.length;show();schedule();}
function resume(){paused=false;clearTimeout(pauseTimer);$('pause').textContent='⏸';$('pause').setAttribute('aria-label','Pause');schedule();if(updateReady&&!admin&&!busy&&!activeSpeech)location.reload();}
$('prev').onclick=()=>move(-1);$('next').onclick=()=>move(1);
$('pause').onclick=()=>{if(paused)return resume();paused=true;stop();$('pause').textContent='▶';$('pause').setAttribute('aria-label','Fortsæt');pauseTimer=setTimeout(resume,10000);};
function error(e){$('status').textContent='Kunne ikke gemme ændringen. '+(e?.message||'Prøv igen.');}
function queue(fn){pending=pending.then(fn).catch(error);return pending;}
function renderList(){thumbs.forEach(URL.revokeObjectURL);thumbs=[];$('list').replaceChildren();for(const p of photos){const row=document.createElement('article'),img=new Image(),input=document.createElement('input'),del=document.createElement('button');const u=URL.createObjectURL(p.blob);thumbs.push(u);img.src=u;img.alt='';input.value=p.title;input.placeholder='Skriv titel';input.setAttribute('aria-label','Billedtitel');input.oninput=()=>{p.title=input.value;const copy={...p};queue(()=>transaction('readwrite',s=>s.put(copy)));};del.textContent='Slet';del.className='delete';del.onclick=async()=>{if(busy||!confirm('Vil du slette dette billede?'))return;busy=true;try{await pending;await transaction('readwrite',s=>s.delete(p.id));await load();renderList();}catch(e){error(e);}finally{busy=false;}};row.append(img,input,del);$('list').append(row);}}
$('secret').onclick=()=>{if(!db)return;const now=Date.now();taps=now-lastTap<650?taps+1:1;lastTap=now;if(taps===3){taps=0;admin=true;stop();stopTitleSpeech();vhViewOpen();$('admin').hidden=false;renderList();}};
$('add').onclick=()=>{if(!busy)$('picker').click();};
async function prepare(file){const u=URL.createObjectURL(file);try{const img=new Image();img.src=u;await img.decode();const scale=Math.min(1,1920/Math.max(img.naturalWidth,img.naturalHeight));const c=document.createElement('canvas');c.width=Math.max(1,Math.round(img.naturalWidth*scale));c.height=Math.max(1,Math.round(img.naturalHeight*scale));const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0,c.width,c.height);return await new Promise((res,rej)=>c.toBlob(b=>b?res(b):rej(Error('Billedet kunne ikke konverteres')),'image/jpeg',.88));}finally{URL.revokeObjectURL(u);}}
$('picker').onchange=async()=>{const files=Array.from($('picker').files);$('picker').value='';if(!files.length||busy)return;busy=true;$('close').disabled=true;let added=0,failed=0;await pending;for(const f of files){$('status').textContent='Tilføjer '+(added+failed+1)+' af '+files.length+'…';try{const blob=await prepare(f);await transaction('readwrite',s=>s.add({blob,title:''}));added++;}catch(e){failed++;}}try{await load();renderList();$('status').textContent=added+' billeder tilføjet.'+(failed?' '+failed+' kunne ikke tilføjes.':'');}catch(e){error(e);}finally{busy=false;$('close').disabled=false;}};
$('close').onclick=async()=>{if(busy)return;busy=true;try{await pending;await load();vhViewSave();admin=false;$('admin').hidden=true;thumbs.forEach(URL.revokeObjectURL);thumbs=[];$('list').replaceChildren();show();}catch(e){error(e);return}finally{busy=false}resume();if(updateReady&&!activeSpeech)location.reload();};
let updateReady=false;let hadController=!!navigator.serviceWorker?.controller;
if('serviceWorker'in navigator){navigator.serviceWorker.register('./sw.js').then(reg=>{reg.update().catch(()=>{});setInterval(()=>reg.update().catch(()=>{}),300000);}).catch(()=>{});navigator.serviceWorker.addEventListener('controllerchange',()=>{if(!hadController){hadController=true;return;}updateReady=true;if(!admin&&!busy&&!paused&&!activeSpeech)location.reload();});}
openDB().then(async d=>{db=d;await load();show();schedule();}).catch(()=>{$('empty').textContent='Lokal billedlagring kunne ikke åbnes. Prøv at åbne appen direkte på enheden.';});
