// ==UserScript==
// @name         Local Practice 0.1.2
// @namespace    local.dong.practice
// @version      0.1.2
// @description  單次本機練習：命中秒殺、無敵、診斷；不結算養成獎勵、不保存練習場次。僅限未綁引繼碼。
// @match        https://manga-rumble.pages.dev/*
// @run-at       document-end
// @grant        none
// @noframes
// ==/UserScript==
(function(){
'use strict';
const VERSION='0.1.2';
const ENTRY='js/main.js?v=20261231rk2&h=ba36681b';
const EXPECTED={
 'main.js':'0906a2774cd0dfc811bdaeadfef2eff09a2c2b04c19a41162b9b633be7186439',
 'meta.js':'a1dd9a944fb9b3b65060033fe0adabbfba54331278ed17d91b45d27b14b6e6ca',
 'cloud.js':'bbe8c3e9b9e53048a5d8e12c8b70ef70d7ea34b10e371de86282149d874c1e84',
 'quests.js':'d51519c9ae53b62f4b02fc698a8c7960f7a328254159876a4b0a4ed07727d89b',
 'gear.js':'5bab5ef701d16717bafb7a3e425ae2e7e70b70c37773253a0336be0fedd5732f',
 'hub.js':'f7d5a4d59ca3059b88bf8694d72b18a3776780a56afa2b7ffb0db841ab51220c',
 'album.js':'decbf5a977dd184419cf21fe578ec3c1b3af940a5d166404ba29818677c988f2'
};
const LINK='mr-cloud-v1', RUN='mr-run-v1';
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
 s=unique(s,'function damage(e,dmg,kx=0,kz=0,color,opts={}){if(!e.alive)return;','function damage(e,dmg,kx=0,kz=0,color,opts={}){if(!e.alive)return;const __lpBefore=e.hp,__lpForced=!!(S.custom&&S.state==="play"&&dmg>0&&!opts.keep&&globalThis.__localPracticeEnabled?.());if(__lpForced){opts={...opts,oneShot:true}}');
 s=unique(s,'if(e.hp<=0)kill(e,kx,kz,opts.fly,opts.flyUp)}function breakShield','if(e.hp<=0)kill(e,kx,kz,opts.fly,opts.flyUp);if(S.custom&&dmg>0)globalThis.__localPracticeHit?.({before:__lpBefore,after:e.hp,forced:__lpForced,dead:!e.alive});}function breakShield');
 s=unique(s,'if(S.invuln>0||S.state!=="play"||RULES.invincible)return;const h=active;','if(S.invuln>0||S.state!=="play"||RULES.invincible)return;const h=active;if(S.custom&&v>0&&globalThis.__localPracticeGod?.()){globalThis.__localPracticeBlocked?.({hp:h.hp});return;}');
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
function practiceStorage(seed={}){
 const map=new Map(Object.entries(seed));
 return Object.freeze({get length(){return map.size},key(i){return [...map.keys()][i]??null},getItem(k){return map.has(String(k))?map.get(String(k)):null},setItem(k,v){k=String(k);if(k!==LINK&&k!==RUN&&k!=='mr-owner')map.set(k,String(v))},removeItem(k){map.delete(String(k))},clear(){map.clear()}});
}
function isolateChild(child,seed){
 const store=practiceStorage(seed), session=practiceStorage();
 Object.defineProperty(child,'localStorage',{value:store,writable:false,configurable:false});
 Object.defineProperty(child,'sessionStorage',{value:session,writable:false,configurable:false});
 if(child.localStorage!==store||child.sessionStorage!==session||store.getItem(LINK)!==null||store.getItem(RUN)!==null)throw Error('暫存隔離失敗');
 const nativeFetch=child.fetch.bind(child);
 Object.defineProperty(child,'fetch',{value:(input,init)=>{
  const route=new URL(typeof input==='string'?input:input?.url||String(input),location.origin);
  // 練習分頁沒有雲端存檔功能，不向雲端存檔服務發送任何請求。
  if(route.origin===location.origin&&route.pathname==='/api/save')return Promise.reject(Error('練習分頁不提供雲端存檔'));
  return nativeFetch(input,init);
 },writable:false,configurable:false});
 let shot=true,god=true;const stats={hits:0,forced:0,kills:0,blocked:0,last:null,lastHp:null};
 const define=(name,value)=>Object.defineProperty(child,name,{value,writable:false,configurable:false});
 define('__localPracticeEnabled',()=>shot&&noLink());
 define('__localPracticeGod',()=>god&&noLink());
 define('__localPracticeStop',()=>{shot=false;god=false});
 define('__localPracticeHit',r=>{if(!Number.isFinite(r?.before)||!Number.isFinite(r?.after))return;stats.hits++;if(r.forced){stats.forced++;if(r.dead)stats.kills++}stats.last={before:r.before,after:r.after,forced:!!r.forced,dead:!!r.dead}});
 define('__localPracticeBlocked',r=>{stats.blocked++;stats.lastHp=Number.isFinite(r?.hp)?r.hp:null});
 define('__localPracticePanel',()=>{
  const d=child.document;if(d.getElementById('lp-panel'))return;
  const p=d.createElement('section');p.id='lp-panel';p.style.cssText='position:fixed;top:calc(env(safe-area-inset-top,0px) + 4px);right:8px;z-index:2147483647;width:max-content;max-width:calc(100vw - 16px);padding:8px;background:#17191c;border:1px solid #666;border-radius:10px;color:#f2f2f2;font:600 11px system-ui;box-shadow:0 2px 12px #0008';
  const row=d.createElement('div');row.style.cssText='display:flex;gap:6px;align-items:center';
  const make=(label,fn)=>{const b=d.createElement('button');b.type='button';b.textContent=label;b.style.cssText='border:1px solid #666;border-radius:6px;background:#25282d;color:#fff;padding:5px 7px;font:600 11px system-ui';b.addEventListener('click',fn);row.append(b);return b};
  const title=d.createElement('span');title.textContent='練習 '+VERSION;row.append(title);
  const a=make('秒殺 ON',()=>{shot=!shot;update()}), b=make('無敵 ON',()=>{god=!god;update()}), c=make('收合',()=>{info.hidden=!info.hidden;c.textContent=info.hidden?'展開':'收合'});
  const info=d.createElement('div');info.style.cssText='white-space:pre-line;line-height:1.35;margin-top:5px';p.append(row,info);(d.body||d.documentElement).append(p);
  const fmt=v=>Number.isFinite(v)?Math.round(v*10)/10:'—';
  function update(){const ok=noLink();a.textContent='秒殺 '+(shot&&ok?'ON':'OFF');b.textContent='無敵 '+(god&&ok?'ON':'OFF');const r=stats.last;info.textContent='有效命中 '+stats.hits+'／秒殺套用 '+stats.forced+'／實際擊倒 '+stats.kills+'\n最近怪物 HP '+(r?fmt(r.before)+' → '+fmt(r.after)+(r.forced?'（秒殺）':'（一般）'):'—')+'\n無敵攔截 '+stats.blocked+' 次｜HP '+fmt(stats.lastHp)+'\n本機暫存，不計養成獎勵';}
  update();child.setInterval(update,300);
 });
 return store;
}
function renderPracticeHTML(html,src,origin){
 if(/<base\b/i.test(html))throw Error('原生頁面 base 結構變更');
 const entryTag=new RegExp('<script\\b[^>]*\\bsrc="'+ENTRY.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'"[^>]*>\\s*</script>');
 if(!entryTag.test(html))throw Error('主程式入口不符');
 if(/<\/script/i.test(src))throw Error('內嵌主模組包含不安全結束標記');
 const withBase=unique(html,'<head>','<head><base href="'+origin+'/">');
 return withBase.replace(entryTag,()=>'<script type="module">'+src+'\n;globalThis.__localPracticeLoaded=true;globalThis.__localPracticePanel?.();</script>');
}
if(typeof module==='object'&&module.exports){module.exports={patchMain,EXPECTED,ENTRY,unique,practiceStorage,renderPracticeHTML,isolateChild};return}
if(window.top!==window.self||!['/','/index.html'].includes(location.pathname)||window.__localPracticeStarted)return;
window.__localPracticeStarted=true;
let launcher,prepared=null,preparing=false;
const mount=()=>{
 if(launcher?.isConnected)return;
 launcher=document.createElement('button');launcher.type='button';launcher.textContent='準備秒殺練習';
 launcher.style.cssText='position:fixed;right:10px;bottom:max(12px,env(safe-area-inset-bottom));z-index:2147483647;color:#fff;background:#17191c;border:1px solid #858a93;border-radius:10px;padding:11px 13px;font:600 14px system-ui;';
 (document.body||document.documentElement).append(launcher);
 launcher.addEventListener('click',async()=>{
  if(preparing)return;
  if(!noLink()){launcher.textContent='已有引繼碼｜未啟用';return}
  if(window.__mrPlaying?.()){launcher.textContent='先返回大廳再開始';return}
  if(priorHelp()){launcher.textContent='先停用其他 DONG 腳本';return}
  if(prepared){
   let child=null;
   try{
    const seed={};for(const k of ['mr-meta-v1','gls-v1']){const v=localStorage.getItem(k);if(v!==null)seed[k]=v}
    child=window.open('about:blank','_blank');if(!child)throw Error('Safari 封鎖了新分頁');
    child.document.open();isolateChild(child,seed);
    // 新的 JS 執行環境；不重新執行原有大廳的 main，不更動原頁。
    child.opener=null;
    child.document.write(prepared);child.document.close();
    launcher.textContent='再開一個練習分頁';
   }catch(e){try{child?.close()}catch(_){}launcher.textContent=String(e.message||e);prepared=null}
   return;
  }
  preparing=true;launcher.textContent='驗證原生遊戲版本…';
  try{
   const html=await getText(new URL(location.pathname,location.origin));
   const parser=new DOMParser().parseFromString(html,'text/html');
   const tags=[...parser.querySelectorAll('script[type="module"][src]')].filter(n=>new URL(n.getAttribute('src'),location.origin).pathname==='/js/main.js');
   if(tags.length!==1||tags[0].getAttribute('src')!==ENTRY)throw Error('遊戲已更新，暫停啟用');
   const im=parser.querySelector('script[type="importmap"]');if(!im)throw Error('模組對照缺失');
   const imports=JSON.parse(im.textContent).imports;const url=new URL(ENTRY,location.origin),src=await getText(url);
   if(await sha(src)!==EXPECTED['main.js'])throw Error('主模組指紋不同');
   await Promise.all(Object.entries(EXPECTED).filter(([f])=>f!=='main.js').map(async([f,h])=>{const u=imports['./js/'+f];if(!u||await sha(await getText(new URL(u,location.origin)))!==h)throw Error('模組指紋不同：'+f)}));
   if(!noLink()||priorHelp())throw Error('狀態已改變');
   prepared=renderPracticeHTML(html,patchMain(src,url),location.origin);
   launcher.textContent='開啟獨立練習分頁';
  }catch(e){prepared=null;launcher.textContent=String(e.message||e)}finally{preparing=false}
 });
};
if(document.body)mount();else document.addEventListener('DOMContentLoaded',mount,{once:true});
})();
