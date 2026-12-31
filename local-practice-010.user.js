// ==UserScript==
// @name         Local Practice 0.1.0
// @namespace    local.dong.practice
// @version      0.1.0
// @description  單次本機練習：原生出招，命中秒殺；不結算養成獎勵、不保存練習場次。僅限未綁引繼碼。
// @match        https://manga-rumble.pages.dev/*
// @run-at       document-start
// @grant        none
// @noframes
// ==/UserScript==
(function(){
'use strict';
const VERSION='0.1.0';
const ENTRY='js/main.js?v=20261231fm4&h=59eeeb36';
const EXPECTED={
 'main.js':'410a95279a628a3655b388aff5910dfbe7a7f93c3017392c84ab1115cb8edf7f',
 'meta.js':'a1dd9a944fb9b3b65060033fe0adabbfba54331278ed17d91b45d27b14b6e6ca',
 'cloud.js':'bbe8c3e9b9e53048a5d8e12c8b70ef70d7ea34b10e371de86282149d874c1e84',
 'quests.js':'d51519c9ae53b62f4b02fc698a8c7960f7a328254159876a4b0a4ed07727d89b',
 'gear.js':'5bab5ef701d16717bafb7a3e425ae2e7e70b70c37773253a0336be0fedd5732f',
 'hub.js':'f7d5a4d59ca3059b88bf8694d72b18a3776780a56afa2b7ffb0db841ab51220c',
 'album.js':'decbf5a977dd184419cf21fe578ec3c1b3af940a5d166404ba29818677c988f2'
};
const LINK='mr-cloud-v1', RUN='mr-run-v1', RETRY='local-practice-restore';
const noLink=()=>{try{return localStorage.getItem(LINK)===null}catch(_){return false}};
const noRun=()=>{try{return localStorage.getItem(RUN)===null}catch(_){return false}};
const priorHelp=()=>!!(window.__dongNativeProbeStarted||window.__dongModifierStarted||window.__dongTicketModifier||window.__dogGachaAssistant);
const unique=(s,a,b)=>{const n=s.split(a).length-1;if(n!==1)throw new Error('原始程式錨點異常：'+a.slice(0,50)+' ('+n+')');return s.replace(a,b)};
function patchMain(src,url){
 let s=src;
 // 新增獨立本機練習狀態，不啟用原作者的開發者權限。
 s=unique(s,'S.custom=isDevRun()||srOn;','S.custom=true;');
 // 不發放任何養成收益、不寫入最高紀錄、不記錄關卡星數。
 s=unique(s,'function grantMeta(win,stars=0){','function grantMeta(win,stars=0){return;');
 s=unique(s,'function recordRun(win){','function recordRun(win){return;');
 s=unique(s,'if(win&&!S.custom){((save.stages||={})','if(false){((save.stages||={})');
 // 不建立、復用或清除玩家原有戰鬥暫存。
 s=unique(s,'function snapRun(){','function snapRun(){return;');
 s=unique(s,'function clearRunSnap(){','function clearRunSnap(){return;');
 s=unique(s,'function readRunSnap(){','function readRunSnap(){return null;');
 s=unique(s,'function damage(e,dmg,kx=0,kz=0,color,opts={}){if(!e.alive)return;','function damage(e,dmg,kx=0,kz=0,color,opts={}){if(!e.alive)return;if(S.custom&&S.state==="play"&&dmg>0&&!opts.keep&&globalThis.__localPracticeEnabled?.()){opts={...opts,oneShot:true}}');
 s=unique(s,'開發者模式：本局不列入最高紀錄，也不給養成獎勵','本機練習：不列入最高紀錄，不給養成獎勵');
 // 用原有 import map 保持所有其他模組 URL 一致；只改本次主模組。
 return s.replace(/(\bfrom\s*|\bimport\s*\(?\s*)(["'])([^"']+)\2/g,(all,pre,q,spec)=>{
  if(!spec.startsWith('.')&&!spec.startsWith('/'))return all;
  return pre+q+new URL(spec,url).href+q;
 });
}
async function sha(text){const buffer=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));return Array.from(new Uint8Array(buffer),x=>x.toString(16).padStart(2,'0')).join('')}
async function getText(url){const r=await fetch(url,{cache:'no-store',credentials:'same-origin'});if(!r.ok)throw Error('讀取遊戲檔案失敗：'+r.status);return r.text()}
function badge(label){const p=document.createElement('div');p.textContent=label;p.id='local-practice-badge';p.style.cssText='position:fixed;top:env(safe-area-inset-top,0px);left:50%;transform:translateX(-50%);z-index:2147483647;color:#fff;background:#17191c;border:1px solid #858a93;border-radius:9px;padding:7px 11px;font:600 12px system-ui;white-space:nowrap;pointer-events:none;';(document.body||document.documentElement).append(p)}
function notice(msg){const f=()=>{if(!document.getElementById('local-practice-badge'))badge('練習版未啟用：'+msg)};if(document.body)f();else document.addEventListener('DOMContentLoaded',f,{once:true})}
// 在 Node 測試時只匯出原始碼轉換，不執行任何瀏覽器邏輯。
if(typeof module==='object'&&module.exports){module.exports={patchMain,EXPECTED,ENTRY,unique};return}
if(window.top!==window.self||!['/','/index.html'].includes(location.pathname)||window.__localPracticeStarted)return;
window.__localPracticeStarted=true;
try{if(sessionStorage.getItem(RETRY)){sessionStorage.removeItem(RETRY);notice('已恢復原生頁面，本次不改動');return}}catch(_){notice('無法確認工作階段');return}
if(!noLink()){notice('存在引繼碼或無法讀取');return}
if(!noRun()){notice('已有未完成的正常場次，請先於原生遊戲結束');return}
if(priorHelp()){notice('請先停用其他工具');return}
// 只在解析器尚未開始執行主模組前接管。禁止再次載入已啟動的主程式。
if(document.readyState!=='loading'||document.querySelector('script[type="module"][src]')||window.__mrPlaying||document.body?.children.length){notice('注入時機過晚，請停用本工具重整');return}
const originalUrl=location.href;
let docTaken=false;
try{window.stop();document.open();docTaken=true}catch(_){notice('無法開始獨立練習');return}
const recover=()=>{try{sessionStorage.setItem(RETRY,'1');if(sessionStorage.getItem(RETRY)==='1'){location.reload();return}}catch(_){}try{document.open();document.write('<!doctype html><html lang=zh-Hant><meta name=viewport content=width=device-width><title>練習已停止</title><body style="font:16px system-ui;padding:24px">練習版未啟用。請先到 Stay 停用 Local Practice，再重整遊戲。</body></html>');document.close()}catch(_){}};
(async()=>{
 let html='';
 try{
  html=await getText(new URL(location.pathname,location.origin));
  const parser=new DOMParser().parseFromString(html,'text/html');
  const tags=[...parser.querySelectorAll('script[type="module"][src]')].filter(n=>new URL(n.getAttribute('src'),location.origin).pathname==='/js/main.js');
  if(tags.length!==1||tags[0].getAttribute('src')!==ENTRY)throw Error('遊戲版本已改變');
  const im=parser.querySelector('script[type="importmap"]');if(!im)throw Error('模組對照不存在');
  const imports=JSON.parse(im.textContent).imports;
  const url=new URL(ENTRY,location.origin);
  const src=await getText(url);
  if(await sha(src)!==EXPECTED['main.js'])throw Error('主模組指紋不符');
  for(const [file,hash] of Object.entries(EXPECTED))if(file!=='main.js'){
   const spec=imports['./js/'+file];if(!spec)throw Error('模組缺失：'+file);
   if(await sha(await getText(new URL(spec,location.origin)))!==hash)throw Error('模組指紋不符：'+file);
  }
  if(location.href!==originalUrl||!noLink()||!noRun()||priorHelp()||window.__mrPlaying)throw Error('狀態已改變');
  let patched=patchMain(src,url);
  // 若引繼碼在練習中出現，立即停用秒殺；永遠不給本次練習獎勵。
  let on=true;Object.defineProperty(globalThis,'__localPracticeEnabled',{value:()=>on&&noLink(),configurable:false,writable:false});
  const blob=URL.createObjectURL(new Blob([patched+'\n;globalThis.__localPracticeLoaded=true;'],{type:'text/javascript'}));
  // 只替換精確的單一原生 entry；其他內容維持原樣。
  const replaced=unique(html,'src="'+ENTRY+'"','src="'+blob+'"');
  document.write(replaced);document.close();
  // document.open 會清除舊事件；載入後才顯示自己的提示。
  let tries=0;const timer=setInterval(()=>{
   if(globalThis.__localPracticeLoaded){clearInterval(timer);badge('本機秒殺練習 '+VERSION+'｜不計獎勵');const b=document.getElementById('local-practice-badge');b.style.pointerEvents='auto';b.setAttribute('role','button');b.setAttribute('aria-label','停止秒殺');b.tabIndex=0;const stop=()=>{on=false;b.textContent='秒殺已停止｜本局仍不計獎勵';};b.addEventListener('click',stop,{once:true});b.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' ')stop()});return}
   if(++tries>=120){clearInterval(timer);on=false;recover()}
  },500);
 }catch(e){
  console.warn('[Local Practice]',e);if(docTaken)recover();
 }
})();
})();
