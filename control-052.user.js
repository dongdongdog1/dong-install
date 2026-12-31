// ==UserScript==
// @name         DONG! 原生控制中心測試
// @namespace    local.dog.native-control-candidate
// @version      0.5.2
// @description  原生控制中心，資源／正常抽卡／版本檢查三分頁；不重載主程式或修改抽卡機率
// @match        https://manga-rumble.pages.dev/*
// @run-at       document-start
// @grant        none
// @noframes
// ==/UserScript==
(()=>{
 'use strict';
 const VERSION='0.5.2';
 if(window.top!==window.self||!['/','/index.html'].includes(location.pathname)||window.__dongNativeProbeStarted)return;
 window.__dongNativeProbeStarted=true;
 const REQUIRED=['meta.js','gear.js','hub.js'];
 const DIAG_NAMES=['main.js','meta.js','gear.js','album.js','cloud.js','quests.js','hub.js'];
 const allowedPaths=new Set(DIAG_NAMES.map(n=>'/js/'+n));
 const observed=new Set();
 const origin=location.origin;
 const locate=value=>{try{const u=new URL(value,origin);return u.origin===origin&&allowedPaths.has(u.pathname)&&!u.hash?u:null}catch{return null}};
 const observeEntries=entries=>{for(const e of entries){const u=locate(e.name);if(u)observed.add(u.href)}};
 const refreshObserved=()=>{try{observeEntries(performance.getEntriesByType('resource'))}catch{}};
 refreshObserved();
 let observer=null;
 try{observer=new PerformanceObserver(list=>observeEntries(list.getEntries()));try{observer.observe({type:'resource',buffered:true})}catch{observer.observe({entryTypes:['resource']})}}catch{}
 function readState(){
  const scripts=[...document.querySelectorAll('script[type="module"][src]')].map(e=>locate(e.src)).filter(u=>u?.pathname==='/js/main.js');
  return {ready:document.readyState,helperActive:!!(window.__dongModifierStarted||window.__dongTicketModifier||window.__dogGachaAssistant||document.getElementById('dong-ticket-modifier')||document.getElementById('dong-ticket-modifier-open')),main:scripts.map(u=>u.href),tabs:document.querySelectorAll('[id="book-tabs"]').length,heads:document.querySelectorAll('[id="book-heads"]').length,book:window.__book||null};
 }
 function assertSafe(s){
  if(s.helperActive)throw Error('原本 DONG! 修改器仍在執行。請停用它，再重新整理。');
  if(s.ready==='loading')throw Error('遊戲仍在載入，請等角色選擇畫面出現後再檢查。');
  if(s.main.length!==1)throw Error('原生 main.js 腳本數量不是 1；停止連接。');
  if(s.tabs!==1||s.heads!==1||!s.book)throw Error('選角元件或原生 book 尚未就緒、數量異常；停止連接。');
 }
 function readImportMap(){
  const nodes=[...document.querySelectorAll('script[type="importmap"]')];
  if(nodes.length>1)throw Error('偵測到多份 import map；為避免解析錯誤，停止連接。');
  if(!nodes.length)return {base:document.baseURI,imports:{}};
  let map;try{map=JSON.parse(nodes[0].textContent)}catch{throw Error('無法解析遊戲原生 import map。')}
  if(!map||typeof map!=='object'||Array.isArray(map)||map.scopes&&Object.keys(map.scopes).length)throw Error('原生 import map 結構或作用域不支援，停止連接。');
  const imports=map.imports||{};if(typeof imports!=='object'||Array.isArray(imports))throw Error('原生 import map 匯入表不支援。');
  return {base:document.baseURI,imports};
 }
 function resolveMapped(raw,map){
  const exact=[],prefix=[];
  for(const [k,v] of Object.entries(map.imports||{})){
   if(!/^(?:\.{1,2}\/|\/|https?:\/\/)/.test(k))continue;
   let key;try{key=new URL(k,map.base).href}catch{continue}
   if(key===raw)exact.push(v);
   else if(key.endsWith('/')&&raw.startsWith(key))prefix.push(key);
  }
  if(exact.length>1)throw Error('import map 存在重複標準化網址，停止連接。');
  if(!exact.length){if(prefix.length)throw Error('import map 前綴解析不支援，停止連接。');return raw}
  if(typeof exact[0]!=='string')throw Error('原生模組 import map 被封鎖或不支援。');
  let mapped;try{mapped=new URL(exact[0],map.base)}catch{throw Error('原生 import map 目標網址無效。')}
  if(mapped.origin!==origin||mapped.hash||mapped.username||mapped.password)throw Error('原生 import map 目標不是預期同源網址。');
  return mapped.href;
 }
 function parseSpecifiers(text,mainURL,map={base:mainURL,imports:{}}){
  const found=new Map(REQUIRED.map(n=>[n,new Set()]));
  const imp=/\bimport\s*(?:\{[^}]*\}|\*\s*as\s*[\w$]+|[\w$]+(?:\s*,\s*(?:\{[^}]*\}|\*\s*as\s*[\w$]+))?)\s*from\s*(["'])([^"']+)\1/g;
  for(const m of text.matchAll(imp)){
   let u;try{u=new URL(m[2],mainURL)}catch{continue}
   if(u.origin!==origin||u.hash)continue;
   for(const n of REQUIRED)if(u.pathname==='/js/'+n){
    const mapped=resolveMapped(u.href,map),actual=locate(mapped);
    if(!actual||actual.pathname!=='/js/'+n||resolveMapped(mapped,map)!==mapped)throw Error(n+' 的 import map 映射目標不一致，停止連接。');
    found.get(n).add(actual.href);
   }
  }
  const result={};
  for(const n of REQUIRED){const urls=[...found.get(n)];if(urls.length!==1)throw Error(n+' 的原生匯入網址數量不等於 1，停止連接。');result[n]=urls[0]}
  return result;
 }
 function observedURLs(name,entries){
  return [...new Set(entries.map(v=>locate(v)).filter(u=>u?.pathname==='/js/'+name).map(u=>u.href))];
 }
 function requireObserved(specs,entries){
  for(const n of REQUIRED){const urls=observedURLs(n,entries);
   if(urls.length!==1||urls[0]!==specs[n])throw Error(n+' 未取得唯一且與主程式一致的實際載入網址；未嘗試匯入。');
  }
 }
 const validNum=n=>Number.isSafeInteger(n)&&n>=0;
 const describe=(name,ok,detail)=>({name,ok:!!ok,detail});
 async function checkNative({snapshot,loadSource,seen,importExisting,importMap}){
  const checks=[],log=[];
  try{
  const initial=snapshot();assertSafe(initial);const map=importMap();
  checks.push(describe('原生選角初始化',true,'main / book-tabs / book-heads 均為 1'));
  const src=await loadSource(initial.main[0]);
  const specs=parseSpecifiers(src,initial.main[0],map);
  const beforeImport=snapshot();assertSafe(beforeImport);
  if(beforeImport.book!==initial.book||beforeImport.main[0]!==initial.main[0])throw Error('原生主程式或選角實例於檢查中改變，停止連接。');
  requireObserved(specs,seen());
  checks.push(describe('原生模組 URL 精確核對',true,'meta / gear / hub 均為已觀察到的單一完整網址，含 import map 的 hash／query'));
  const modules={};
  for(const name of REQUIRED){
   const beforeOne=snapshot();assertSafe(beforeOne);
   if(beforeOne.book!==initial.book||beforeOne.main[0]!==initial.main[0])throw Error('匯入前原生實例已變化，停止。');
   const one=await importExisting(specs[name]);
   const afterOne=snapshot();assertSafe(afterOne);
   if(afterOne.book!==initial.book||afterOne.main[0]!==initial.main[0])throw Error('匯入後原生實例變化，停止。');
   const two=await importExisting(specs[name]);
   const afterTwo=snapshot();assertSafe(afterTwo);
   if(afterTwo.book!==initial.book||afterTwo.main[0]!==initial.main[0])throw Error('重複匯入後原生實例變化，停止。');
   const same=one===two;
   checks.push(describe(name+' 重複匯入',same,'同一完整 URL 的模組命名空間相同'));
   if(!same)throw Error(name+' 模組實例不一致，停止。');
   modules[name]=one;
   log.push(name+' | '+specs[name]);
  }
  const meta=modules['meta.js'],gear=modules['gear.js'],hub=modules['hub.js'];
  const requirements=[
   ['META 資料欄位',!!meta.META&&['ticket','coin','pity'].every(n=>validNum(meta.META[n])),'抽獎券、功勳、保底為有效非負整數；不輸出實際值'],
   ['原生存檔函式',typeof meta.metaSave==='function','檢查當下只確認存在，未呼叫'],
   ['原生抽卡函式與資料',['pull','poolEntries','pityMax','freeGacha','gachaOpen','entryName'].every(n=>typeof gear[n]==='function')&&Array.isArray(gear.GACHA_SERIES),'檢查當下只確認存在，未呼叫'],
   ['大廳 API',['openHub','hubHero','syncHubDot'].every(n=>typeof hub[n]==='function'),'檢查當下只確認存在，未呼叫；不代表內部抽卡顯示已相容']
  ];
  for(const [n,ok,d] of requirements)checks.push(describe(n,ok,d));
  const end=snapshot();assertSafe(end);
  if(end.book!==initial.book||end.main[0]!==initial.main[0])throw Error('檢查後原生主程式或選角實例改變。');
  checks.push(describe('原生選角實例保持不變',true,'前後 book 物件相同，元件數量仍各一個'));
  return {ok:checks.every(c=>c.ok),checks,log,specs,book:initial.book,main:initial.main[0],readMeta:()=>meta.META,saveNative:()=>meta.metaSave(),gear};
  }catch(e){e.probeChecks=checks;e.probeLog=log;throw e}
 }
 // Only compare numeric fields. Never persist or include these values in a report.
 const SYNC_FIELDS=['ticket','coin','pity','savedAt','runs','lv','xp'];
 function syncSnapshot(value){
  if(!value||typeof value!=='object')return null;
  const out={ticket:value.ticket,coin:value.coin,pity:value.pity,savedAt:value.savedAt??0,runs:value.stats?.runs??0,lv:value.pl?.lv??1,xp:value.pl?.xp??0};
  return SYNC_FIELDS.every(k=>validNum(out[k]))?out:null;
 }
 const syncEqual=(a,b)=>!!a&&!!b&&SYNC_FIELDS.every(k=>a[k]===b[k]);
 const meaningfulChange=(a,b)=>!!a&&!!b&&SYNC_FIELDS.some(k=>k!=='savedAt'&&a[k]!==b[k]);
 function createSyncMonitor(){
  let baseline=null,candidate=null,streak=0,matched=false,consecutive=0,maxMismatch=0,invalid=0,samples=0,currentMatch=false,changedFields=[],failure=false;
  return {
   observe(memory,storage){
    samples++;const m=syncSnapshot(memory),d=syncSnapshot(storage);
    currentMatch=syncEqual(m,d);
    if(!m||!d){invalid++;candidate=null;streak=0;consecutive=0;return}
    if(!currentMatch){consecutive++;maxMismatch=Math.max(maxMismatch,consecutive);if(consecutive>=3)failure=true;candidate=null;streak=0;return}
    consecutive=0;
    if(!baseline){baseline=m;return}
    if(!meaningfulChange(baseline,m)){candidate=null;streak=0;return}
    if(syncEqual(candidate,m))streak++;else{candidate=m;streak=1}
    if(streak>=2){matched=true;changedFields=SYNC_FIELDS.filter(k=>k!=='savedAt'&&baseline[k]!==m[k]);}
   },
   summary(){
    const status=failure?'不一致（連續至少三次）':!currentMatch?'目前無法核對／不一致':!baseline?'尚未取得一致基準':matched?'觀察到遊戲資料與存檔同步變動':'等待正常遊玩造成資料變動';
    return {status,matched:matched&&currentMatch&&!failure,baseline:!!baseline,samples,maxMismatch,invalid,currentMatch,failure,changedFields:[...changedFields]};
   }
  }
 }
 function readStoredMeta(){
  try{const raw=localStorage.getItem('mr-meta-v1');return raw?JSON.parse(raw):null}catch{return null}
 }
 // A previously tested native meta implementation; unknown revisions remain read-only.
 const VERIFIED_GEAR_SHA='5bab5ef701d16717bafb7a3e425ae2e7e70b70c37773253a0336be0fedd5732f';
 const VERIFIED_META_SHA='a1dd9a944fb9b3b65060033fe0adabbfba54331278ed17d91b45d27b14b6e6ca';
 const COMPAT_URL='https://raw.githubusercontent.com/dongdongdog1/dong-install/main/control-compat-v1.json';
 const EMBEDDED_COMPAT={"schema":1,"build":"20261231rk2","validatedAt":"2026-12-31T09:19:00Z","sha256":{"main.js":"0906a2774cd0dfc811bdaeadfef2eff09a2c2b04c19a41162b9b633be7186439","meta.js":"a1dd9a944fb9b3b65060033fe0adabbfba54331278ed17d91b45d27b14b6e6ca","gear.js":"5bab5ef701d16717bafb7a3e425ae2e7e70b70c37773253a0336be0fedd5732f","album.js":"decbf5a977dd184419cf21fe578ec3c1b3af940a5d166404ba29818677c988f2","cloud.js":"bbe8c3e9b9e53048a5d8e12c8b70ef70d7ea34b10e371de86282149d874c1e84","quests.js":"d51519c9ae53b62f4b02fc698a8c7960f7a328254159876a4b0a4ed07727d89b","hub.js":"f7d5a4d59ca3059b88bf8694d72b18a3776780a56afa2b7ffb0db841ab51220c"}};
 function validManifest(v){return v?.schema===1&&typeof v.build==='string'&&v.build.length<=60&&v.sha256&&Object.keys(v.sha256).length===DIAG_NAMES.length&&DIAG_NAMES.every(n=>/^[a-f0-9]{64}$/.test(v.sha256[n]||''));}
 function manifestMatches(v,scan){return validManifest(v)&&scan?.complete&&DIAG_NAMES.every(n=>scan.modules[n]?.hash===v.sha256[n]);}
 async function reviewedCompatibility(scan,fetcher=fetch){
  if(manifestMatches(EMBEDDED_COMPAT,scan))return {ok:true,source:'內建已驗證清單',build:EMBEDDED_COMPAT.build};
  try{const r=await fetcher(COMPAT_URL,{cache:'no-store',credentials:'omit',redirect:'error'});if(!r.ok||(r.url&&r.url!==COMPAT_URL))throw Error('清單無法讀取');const raw=await r.text();if(raw.length>10000)throw Error('清單過大');const v=JSON.parse(raw);if(manifestMatches(v,scan))return{ok:true,source:'自動更新清單',build:v.build}}catch(_){}
  return {ok:false,source:'未經驗證的新版本',build:null};
 }
 const canonical=value=>JSON.stringify(value,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
 function planResource(memory,kind,mode,input){
  if(!memory||!validNum(memory.ticket)||!validNum(memory.coin))throw Error('資源資料無效。');
  if(kind!=='ticket'&&kind!=='coin')throw Error('未知資源。');
  if(mode!=='add'&&(kind!=='coin'||mode!=='set'))throw Error('未知操作。');
  if(!/^[0-9]+$/.test(String(input).trim()))throw Error('請輸入非負整數。');
  const n=Number(input);if(!validNum(n)||(mode==='add'&&n===0))throw Error('數值無效或超出安全範圍。');
  const target=mode==='add'?memory[kind]+n:n;
  if(!validNum(target))throw Error('結果超出安全整數範圍，未修改。');
  return {kind,target,changed:memory[kind]!==target};
 }
 function applyResource({memory,readRaw,saveNative,kind,mode,input,onAttempt}){
  const plan=planResource(memory,kind,mode,input);
  let raw,data;try{raw=readRaw();data=JSON.parse(raw)}catch{throw Error('無法核對現有存檔，未修改。')}
  if(!raw||!data||canonical(data)!==canonical(JSON.parse(JSON.stringify(memory))))throw Error('原生資料與本機存檔不完整一致；請重新整理或正常結算後再確認。');
  if(!plan.changed)return {status:'no-change'};
  const before=JSON.parse(JSON.stringify(memory));const beforeOther={...before};delete beforeOther[kind];delete beforeOther.savedAt;
  onAttempt();
  try{
   memory[kind]=plan.target;saveNative();
   const now=JSON.parse(JSON.stringify(memory)), other={...now};delete other[kind];delete other.savedAt;
   const after=readRaw();
   if(!validNum(now[kind])||now[kind]!==plan.target||canonical(beforeOther)!==canonical(other)||typeof after!=='string'||after!==JSON.stringify(memory))throw Error('原生存檔或其他資料核對不一致');
   return {status:'verified'};
  }catch(e){
   // No automatic retry or rollback: native callbacks may already have run.
   const err=Error('寫入結果未能完整確認；已鎖定，請勿重複操作。');err.writeUncertain=true;throw err;
  }
 }
 // The game's real home is dynamically created #hub over #title.
 // Title-poster selection is #title; #select is the legacy/team picker.
 const GAME_SCREENS=new Set(['title','hub','lobby','select','modesel','mapsel','allysel','stages','tut-ask','tut-confirm','run-ask','tutorial','settings','startpick','levelup','music','pause','skill-info','revive','result']);
 function screenStatus(){
  const out={ok:false,foreground:false,onTitle:false,screens:[],blockers:[],reason:'無法辨識畫面'};
  try{
   if(localStorage.getItem('mr-cloud-v1')!==null){out.reason='已綁定引繼碼，僅提供唯讀檢查';return out}
   out.foreground=document.visibilityState==='visible';
   out.onTitle=document.body.classList.contains('on-title');
   const visible=e=>{if(!e||e.classList?.contains('hidden')||e.getClientRects().length===0)return false;const css=getComputedStyle(e);return css.display!=='none'&&css.visibility!=='hidden'};
   const actual=[...document.querySelectorAll('.screen:not(.hidden)')].filter(visible).map(e=>e.id);
   out.screens=actual.map(id=>GAME_SCREENS.has(id)?id:'其他畫面');
   for(const id of ['loading','entry','shelf','gl-lost'])if(visible(document.getElementById(id)))out.blockers.push(id);
   if([...document.querySelectorAll('dialog[open]')].some(visible))out.blockers.push('dialog');
   if(!out.foreground){out.reason='頁面不在前景';return out}
   if(!out.onTitle){out.reason='遊戲未處於原生標題／大廳狀態';return out}
   if(out.blockers.length){out.reason='有載入、角色清單或對話視窗';return out}
   if(new Set(actual).size!==actual.length){out.reason='重複遊戲畫面';return out}
   // The reviewed native main leaves title visible behind hub. Do not allow
   // unrelated screens, combat, or simultaneous hub and team selection.
   const key=[...actual].sort().join('+');
   if(!['title','hub','hub+title','lobby','lobby+title','select'].includes(key)){
    out.reason='不是已核對的大廳或選角組合';return out;
   }
   out.ok=true;out.reason='大廳／選角通過';return out;
  }catch{return out}
 }
 const safeWriteScreen=()=>screenStatus().ok;
 function fitBalance(el,value){
  const str=value.toLocaleString();
  el.textContent=str;
  el.style.fontSize=str.length>=19?'9px':str.length>=16?'10px':str.length>=13?'11px':'13px';
 }
 async function verifiedSource(spec,expected){
  const text=await fetchSource(spec);
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
  return [...new Uint8Array(bytes)].map(v=>v.toString(16).padStart(2,'0')).join('')===expected;
 }
 function applyDraw({memory,readRaw,gear,n,series,onAttempt}){
  if(![1,10].includes(n)||!gear.GACHA_SERIES.some(x=>Array.isArray(x)&&x[0]===series)||!gear.gachaOpen(series))throw Error('抽卡池或抽數無效。');
  if(!memory||!validNum(memory.ticket)||!validNum(memory.coin)||!validNum(memory.pity))throw Error('原生資源無效。');
  let raw,before;try{raw=readRaw();before=JSON.parse(JSON.stringify(memory));if(!raw||canonical(JSON.parse(raw))!==canonical(before))throw Error('mismatch')}catch{throw Error('原生資料與完整本機存檔不一致，未抽卡。')}
  const free=gear.freeGacha()===true;if(!free&&before.ticket<n)throw Error('抽獎券不足，未抽卡。');
  const allowed=new Set(['ticket','pity','items','cos','shard','savedAt']);
  const rest=obj=>Object.fromEntries(Object.entries(obj).filter(([k])=>!allowed.has(k)));
  onAttempt();
  try{
   const result=gear.pull(n,series);
   const after=JSON.parse(JSON.stringify(memory));
   if(result==null&&readRaw()===raw&&canonical(after)===canonical(before))return {status:'blocked',rows:[]};
   if(!Array.isArray(result)||result.length!==n||after.ticket!==before.ticket-(free?0:n)||!validNum(after.pity)||canonical(rest(after))!==canonical(rest(before))||readRaw()!==JSON.stringify(memory))throw Error('原生抽卡回傳或存檔不一致');
   const rows=result.map(e=>{
    if(!e||!['N','R','SR','SSR'].includes(e.rar))throw Error('未知品質');
    const name=gear.entryName(e);if(typeof name!=='string'||!name)throw Error('未知結果名稱');
    return {rar:e.rar,name};
   });
   return {status:'verified',rows};
  }catch(e){const err=Error('抽卡或存檔結果未完整確認；已鎖定，不會重試。');err.writeUncertain=true;throw err}
 }
 function nextBatch(unit,remaining){return unit===10&&remaining>=10?10:1}
 function stopForSSR(rows,enabled){return enabled&&rows.some(r=>r.rar==='SSR')}

 function buildCodeDiff(name,oldText,newText,oldHash,newHash){
 const a=oldText.split(/\r?\n/),b=newText.split(/\r?\n/);let p=0;while(p<a.length&&p<b.length&&a[p]===b[p])p++;let ai=a.length-1,bi=b.length-1;while(ai>=p&&bi>=p&&a[ai]===b[bi]){ai--;bi--;}
 const n=ai-p+1,m=bi-p+1;let edits=[];
 const fallback=n*m>1200000;
 if(n>=0&&m>=0&&!fallback){const dp=Array.from({length:n+1},()=>new Uint32Array(m+1));for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--)dp[i][j]=a[p+i]===b[p+j]?dp[i+1][j+1]+1:Math.max(dp[i+1][j],dp[i][j+1]);let i=0,j=0;while(i<n||j<m){if(i<n&&j<m&&a[p+i]===b[p+j]){edits.push({t:' ',v:a[p+i]});i++;j++;}else if(j<m&&(i===n||dp[i][j+1]>=dp[i+1][j])){edits.push({t:'+',v:b[p+j]});j++;}else{edits.push({t:'-',v:a[p+i]});i++;}}}
 else edits=[...a.slice(p,ai+1).map(v=>({t:'-',v})),...b.slice(p,bi+1).map(v=>({t:'+',v}))];
 const added=edits.filter(e=>e.t==='+').length,removed=edits.filter(e=>e.t==='-').length;
 let clipped=false;const bounded=(s,max=1200)=>{if(s.length<=max)return s;clipped=true;return s.slice(0,max/2)+' …[片段截短]… '+s.slice(-max/2)};
 const hunks=[],focus=[];
 for(let i=0;i<edits.length;){
   if(edits[i].t===' '){i++;continue}
   let end=i+1;while(end<edits.length&&edits[end].t!==' ')end++;
   const section=edits.slice(i,end),oldRows=section.filter(e=>e.t==='-');
   const additions=section.filter(e=>e.t==='+');
   const display=[];
   if(!fallback&&oldRows.length===additions.length&&oldRows.length){
     for(let j=0;j<oldRows.length;j++){
       const x=oldRows[j].v,y=additions[j].v;let cp=0;while(cp<x.length&&cp<y.length&&x[cp]===y[cp])cp++;
       let os=x.length,ns=y.length;while(os>cp&&ns>cp&&x[os-1]===y[ns-1]){os--;ns--}
       const oldPart=x.slice(Math.max(0,cp-100),Math.min(x.length,os+100)),newPart=y.slice(Math.max(0,cp-100),Math.min(y.length,ns+100));
       focus.push(oldPart,newPart);display.push('-'+bounded(oldPart),'+'+bounded(newPart));
     }
   }else{for(const e of section){focus.push(e.v);display.push(e.t+bounded(e.v))}}
   if(hunks.length<30)hunks.push(bounded(display.join('\n'),3600));else clipped=true;
   i=end;
 }
 const changed=focus.join('\n');
 // Only a module-reference cache/version parameter changed; assess the referenced module separately.
 const normalizeVersionImports=text=>text.replace(/(\b(?:from\s*|import\s*\(?\s*))(["'])(\.{1,2}\/[^"'?#]+\.js)\?v=[^"'&#?]+\2/g,(_,prefix,quote,path)=>prefix+quote+path+'?v=VERSION'+quote);
 const importVersionOnly=oldText!==newText&&normalizeVersionImports(oldText)===normalizeVersionImports(newText);
 if(importVersionOnly)return {name,firstLine:p+1,removed,added,hunks,oldHash,newHash,risk:'low',impact:'僅模組引用版本參數有變動；被引用模組本體仍須獨立檢查',truncated:clipped||fallback};
 const critical=/(?:function\s*(?:startRun|updatePickups|doPull|pull|metaSave)\s*\(|(?:META\.(?:ticket|coin|pity)|pityMax\s*\(|poolEntries\s*\(|GACHA_SERIES\b|metaSave\s*\())/;
 const structural=/(?:import\s*(?:\(|\{)|export\s|function\s|class\s|=>)/;
 const risk=critical.test(changed)?'high':structural.test(changed)?'medium':'low';
 const all=changed.toLowerCase();const impact=/meta\.(ticket|coin|pity)|metasave|存檔/.test(all)?'變動區段命中資源／存檔相關程式，需人工確認':/gacha|pull|pity|pool|ssr/.test(all)?'變動區段命中抽卡相關程式，需人工確認':/quest|mission|reward/.test(all)?'變動區段命中任務／獎勵相關內容':/\b(?:gear|equip(?:ment)?|items?|inventory)\b/.test(all)?'變動區段命中裝備／道具相關內容':name==='main'?'主程式有變動；僅依差異片段初判，需人工確認':'一般程式／文字變動，仍應檢視差異片段';
 return {name,firstLine:p+1,removed,added,hunks,oldHash,newHash,risk,impact,truncated:clipped||fallback};
 }
function analyzeDependencies(sources,changed){
 const imports={},reverse={};
 const keyOf=(specifier,from='main')=>{try{const root=new URL('https://dependency.invalid/js/');const base=new URL(from==='main'?'main.js':from,root);const u=new URL(specifier,base);if(u.origin!==root.origin||!u.pathname.startsWith(root.pathname))return null;return u.pathname.slice(root.pathname.length).replace(/\.js$/,'');}catch{return null}};
 for(const [name,src] of Object.entries(sources)){
   imports[name]=[...new Set([...src.matchAll(/(?:from\s*|import\s*\(?\s*)['"]([^'"]+)['"]/g)].map(x=>x[1]).filter(x=>x.startsWith('.')||x.startsWith('/js/')))];
   for(const dep of imports[name]){const key=keyOf(dep,name);if(key!==null)(reverse[key]||(reverse[key]=new Set())).add(name)}
 }
 return changed.map(name=>{const key=keyOf(name==='main'?'./main.js':'./'+name),importedBy=[...(reverse[key]||[])];return {name,imports:imports[name]||[],importedBy,impact:importedBy.length?'被 '+importedBy.join('、')+' 引用':'未找到已掃描模組的直接靜態引用'}});
}

 const NATIVE_BASELINE='dongNativeCompatibilityBaselineV1';
 const LEGACY_BASELINE='dongCompatibilityBaselineV1';
 const diagKey=name=>name==='main.js'?'main':name;
 const hexHash=async text=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))].map(v=>v.toString(16).padStart(2,'0')).join('');
 function readBaseline(storage){
  for(const [key,source] of [[NATIVE_BASELINE,'原生基準'],[LEGACY_BASELINE,'舊版基準（唯讀）']]){
   try{const value=JSON.parse(storage.getItem(key)||'null');if(value&&value.fingerprints&&typeof value.fingerprints==='object'&&!Array.isArray(value.fingerprints))return {source,value}}catch{}
  }
  return {source:'尚未採用基準',value:null};
 }
 function compareVersionScan(scan,base){
  const differences=[];
  for(const name of DIAG_NAMES){
   const k=diagKey(name),m=scan.modules[name],before=base.value?.fingerprints?.[k];
   if(!m){differences.push({name,status:'missing',risk:'review',impact:'未取得唯一原生載入網址或原始碼'});continue}
   if(typeof before!=='string'){differences.push({name,status:'new',risk:'review',impact:'尚無此模組基準'});continue}
   if(before===m.hash){differences.push({name,status:'same',risk:'none',impact:'SHA-256 一致'});continue}
   const previous=base.value?.sources?.[k];
   const diff=typeof previous==='string'?buildCodeDiff(k,previous,m.source,before,m.hash):{risk:'review',impact:'舊基準無原始碼；需人工核對'};
   differences.push({...diff,name,status:'changed'});
  }
  const sources=Object.fromEntries(Object.entries(scan.modules).map(([n,m])=>[diagKey(n),m.source]));
  const dependencies=analyzeDependencies(sources,differences.filter(d=>d.status==='changed').map(d=>diagKey(d.name)));
  const risk=differences.some(d=>d.risk==='high')?'high':differences.some(d=>d.risk==='medium')?'medium':differences.some(d=>d.risk==='review')?'review':differences.some(d=>d.risk==='low')?'low':'none';
  return {differences,dependencies,risk};
 }
 async function collectVersionScan({snapshot,seen,loadSource,fingerprint}){
  const initial=snapshot();
  if(initial.helperActive||initial.main.length!==1)throw Error('先停用舊助手並確認唯一原生主程式。');
  const stable=()=>{const now=snapshot();if(now.helperActive||now.main.length!==1||now.main[0]!==initial.main[0])throw Error('原生主程式於掃描中改變，停止。')};
  const modules={},errors={};
  for(const name of DIAG_NAMES){
   stable();const urls=name==='main.js'?[initial.main[0]]:observedURLs(name,seen());
   if(urls.length!==1){errors[name]='未取得唯一實際載入網址';continue}
   try{const source=await loadSource(urls[0]);stable();if(typeof source!=='string'||!source.length)throw Error('無原始碼');modules[name]={url:urls[0],hash:await fingerprint(source),source};stable()}
   catch(e){stable();errors[name]=String(e?.message||e)}
  }
  return {main:initial.main[0],modules,errors,complete:Object.keys(modules).length===DIAG_NAMES.length,savedAt:new Date().toISOString()};
 }
 function snapshotForBaseline(scan){
  if(!scan?.complete)throw Error('七個模組尚未完整掃描。');
  return {fingerprints:Object.fromEntries(DIAG_NAMES.map(n=>[diagKey(n),scan.modules[n].hash])),sources:Object.fromEntries(DIAG_NAMES.map(n=>[diagKey(n),scan.modules[n].source])),savedAt:scan.savedAt,build:scan.main};
 }
 function adoptVersionBaseline(scan,storage){
  const data=snapshotForBaseline(scan),value=JSON.stringify(data);storage.setItem(NATIVE_BASELINE,value);
  if(storage.getItem(NATIVE_BASELINE)!==value)throw Error('原生基準寫入未核對成功。');
  return data;
 }
 let scanBusy=false,versionScan=null,versionComparison=null,versionBase=null,renderVersion=()=>{},renderedVersion=null,renderedComparison=null;
 let gearVerified=false,gachaRunning=false,gachaPaused=false,gachaStop=false,gachaLog=[],gachaDone=0;
 let metaVerified=false,writeBusy=false,writeLocked=false,resourceAttempted=false,resourceLog=[],renderWrites=()=>{};
 let sync=null,renderSync=()=>{};
 const sampleSync=()=>{
  if(!sync||!report?.ok)return;
  if(resourceAttempted){let state=null;try{state=syncSnapshot(report.readMeta())}catch{}renderSync({status:'手動資源／抽卡測試後，停止計入原生遊玩同步證據',samples:sync.summary().samples},state);return}
  if(structureBad){renderSync({status:'原生結構異常，停止同步判定',samples:sync.summary().samples},null);return}
  let memory=null;try{memory=report.readMeta()}catch{}
  sync.observe(memory,readStoredMeta());renderSync(sync.summary(),syncSnapshot(memory));
 };
 let report=null,baselineBook=null,busy=false,watch=null,watchStart=0,samples=0,maxTabs=0,maxHeads=0,maxMain=0,bookChanged=false,helperSeen=false,structureBad=false;
 const sample=()=>{
  const s=readState();samples++;maxTabs=Math.max(maxTabs,s.tabs);maxHeads=Math.max(maxHeads,s.heads);maxMain=Math.max(maxMain,s.main.length);helperSeen=helperSeen||s.helperActive;
  if(baselineBook&&s.book!==baselineBook)bookChanged=true;
  if(report?.ok&&(s.main.length!==1||s.main[0]!==report.main||s.tabs!==1||s.heads!==1||s.book!==baselineBook||s.helperActive))structureBad=true;
  return s;
 };
 const startWatch=()=>{
  if(watch!==null)clearInterval(watch);
  samples=0;maxTabs=0;maxHeads=0;maxMain=0;bookChanged=false;helperSeen=false;structureBad=false;
  watchStart=Date.now();sample();sampleSync();
  watch=setInterval(()=>{sample();sampleSync();renderWrites();if(Date.now()-watchStart>=900000){clearInterval(watch);watch=null;renderSync(sync?.summary(),null,true)}},500);
 };
 const fetchSource=async url=>{
  const r=await fetch(url,{mode:'same-origin',credentials:'same-origin',redirect:'error',cache:'force-cache'});
  if(!r.ok||(r.url&&r.url!==url))throw Error('無法取得原生主程式：HTTP '+r.status);
  return r.text();
 };
 const hostId='dong-native-link-probe';
 function mount(){
  if(document.getElementById(hostId))return;
  if(!document.body){setTimeout(mount,100);return}
  const host=document.createElement('div');host.id=hostId;host.style.cssText='position:fixed;right:12px;bottom:12px;z-index:2147483646;color-scheme:dark';
  const shadow=host.attachShadow({mode:'open'});
  shadow.innerHTML=`<style>
*{box-sizing:border-box}button,input,select{font:inherit}button{font-weight:650;min-height:42px;border:1px solid #393d45;border-radius:9px;padding:8px 10px;background:#24262c;color:#f4f5f6;cursor:pointer}button:disabled{opacity:.42;cursor:default}button[aria-selected="true"]{border-color:#9ba8b8;background:#343942;color:white}#panel{width:min(355px,calc(100vw - 24px));max-height:75vh;max-height:min(75dvh,650px);overflow:auto;padding:12px;border:1px solid #36383e;border-radius:14px;background:#111214;color:#f3f4f5;font:13px/1.45 system-ui,-apple-system,sans-serif;box-shadow:0 12px 32px #0009}#panel[hidden],#open[hidden],[data-page][hidden]{display:none!important}header{display:flex;justify-content:space-between;gap:8px;align-items:center}header b{font-size:17px}small{color:#aeb3bc;display:block}p{margin:8px 0;overflow-wrap:anywhere;white-space:normal}.row{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px}nav{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin:12px 0}nav button{min-width:0;font-size:12px;padding:7px 3px}.asset{border:1px solid #303238;border-radius:9px;padding:9px;margin:7px 0;background:#17181b}.asset label{display:block;color:#c4c7ce;margin-bottom:5px}.asset input,.asset select{width:100%;min-width:0;background:#202226;border:1px solid #484b53;border-radius:7px;color:#f7f7f8;min-height:38px;padding:6px;font:16px system-ui}.asset input[type=checkbox]{width:auto;min-height:0}.balance{min-width:0;background:#191b1e;padding:8px;border-radius:8px;margin:0}.balance b{display:block;min-width:0;font-variant-numeric:tabular-nums;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;white-space:nowrap;overflow-x:auto;font-size:13px}.status-card{white-space:pre-wrap;overflow-wrap:anywhere;background:#191b1e;border:1px solid #303238;border-radius:8px;padding:8px;font-size:12px}.section-label{color:#aeb3bc;font-size:11px;letter-spacing:.06em;text-transform:uppercase;margin:8px 0}.module-row{min-width:0;background:#191b1e;border:1px solid #303238;border-radius:8px;padding:7px;margin-bottom:6px}.module-row button{width:100%;margin-top:5px;min-height:36px;font-size:12px}.module-row small{overflow-wrap:anywhere}.module-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}.module-grid button{width:100%;min-width:0}
</style><button type="button" id="open">DONG!</button><section id="panel" hidden>
<header><div><b>DONG! 偷偷抽抽</b><small>GAME CONTROL CENTER · v${VERSION}</small></div><button id="close" type="button">收起</button></header>
<nav aria-label="功能分頁"><button id="tab-resource" aria-selected="true" type="button">資源修改</button><button id="tab-gacha" aria-selected="false" type="button">自動抽卡</button><button id="tab-diag" aria-selected="false" type="button">版本檢查</button></nav>
<div class="row"><button id="check" type="button">開始檢查</button><button id="export" type="button">匯出 TXT</button></div><p id="link-status" role="status"><small>尚未連接 · 請先停用其他 DONG! 並重整</small></p>
<div id="balances" class="row"><p class="balance">抽獎券<br><b id="ticket">—</b></p><p class="balance">功勳<br><b id="coin">—</b></p></div>
<section id="page-resource" data-page="resource"><p class="section-label">01 / Resource management</p>
<div class="asset"><label for="ticket-input">抽獎券增加</label><div class="row"><input id="ticket-input" inputmode="numeric" type="text" value="1"><button id="ticket-add" disabled type="button">增加並存檔</button></div></div>
<div class="asset"><label for="coin-mode">功勳調整</label><select id="coin-mode"><option value="add">增加指定</option><option value="set">設定指定</option></select><div class="row"><input id="coin-input" inputmode="numeric" type="text" value="1"><button id="coin-apply" disabled type="button">套用並存檔</button></div></div>
<p id="write-state" role="status">資源操作尚未啟用。</p><p id="write-msg" role="status"></p><small>使用遊戲原生存檔函式，寫入後核對。</small></section>
<section id="page-gacha" data-page="gacha" hidden><p class="section-label">02 / Native gacha</p>
<div class="asset" id="gacha-box"><label for="gacha-series">漫畫卡池</label><select id="gacha-series"></select><div class="row"><div><label for="gacha-unit">每次抽數</label><select id="gacha-unit"><option value="1">單抽</option><option value="10">十抽</option></select></div><div><label for="gacha-total">本輪總抽數</label><input id="gacha-total" type="text" inputmode="numeric" value="1"></div></div><label><input id="gacha-ssr" type="checkbox" checked> 抽到 SSR 停止</label><p id="gacha-pity"></p><div class="row"><button id="gacha-start" type="button" disabled>開始正常抽卡</button><button id="gacha-pause" type="button" disabled>暫停</button></div><button id="gacha-stop" type="button" disabled style="margin-top:6px;width:100%">停止</button><p id="gacha-msg" role="status">尚未連接。</p><div id="gacha-results" class="status-card" style="max-height:180px;overflow:auto">尚無結果</div><small>正常抽卡；尚未接回指定 SSR。離開前景或大廳即停止。</small></div></section>
<section id="page-diag" data-page="diag" hidden><p class="section-label">03 / Version diagnostic</p><p id="result" class="status-card" role="status">尚未檢查。</p><p id="sync" role="status">尚未開始資料同步觀察。</p>
<div class="row"><button id="version-scan" type="button">掃描七個模組</button><button id="version-adopt" disabled type="button">採用新基準</button></div><p id="version-status" role="status">尚未掃描；不會自動採用基準。</p><div id="module-list" class="module-grid"></div><p id="version-diff" class="status-card">掃描後顯示 SHA-256 與差異初判。</p><small>每個 JS 可個別匯出。掃描只讀取已觀察網址的回應；不保證與執行中的位元完全相同，不重載主程式。新基準須手動確認。</small></section>
</section>`;

  const $=id=>shadow.getElementById(id);
  const setTab=key=>{for(const k of ['resource','gacha','diag']){$('page-'+k).hidden=k!==key;$('tab-'+k).setAttribute?.('aria-selected',String(k===key))}};
  for(const k of ['resource','gacha','diag'])$('tab-'+k).onclick=()=>setTab(k);
  setTab('resource');
  const downloadOne=(fileName,content,mime)=>{const blob=new Blob([content],{type:mime});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=fileName;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500)};
  const labels={new:'無基準',same:'未變動',changed:'已變動',missing:'未取得'};
  renderVersion=()=>{
   const scan=versionScan,compare=versionComparison;
   $('version-scan').disabled=scanBusy||busy||gachaRunning||writeBusy;
   $('version-adopt').disabled=!(scan?.complete&&compare&&report?.ok&&metaVerified&&gearVerified&&!structureBad&&!writeLocked&&!scanBusy&&!gachaRunning&&!busy&&scan.main===report.main);
   if(!scan||!compare)return;
   if(renderedVersion===scan&&renderedComparison===compare)return;renderedVersion=scan;renderedComparison=compare;
   $('version-status').textContent=(versionBase?.source||'無基準')+'｜'+Object.keys(scan.modules).length+' / 7 個模組｜風險初判 '+(compare?.risk||'review').toUpperCase()+'，'+(scan.complete?'掃描完成':'部分模組未取得')+'；尚未自動採用。';
   const list=$('module-list');list.textContent='';
   for(const name of DIAG_NAMES){
    const item=scan.modules[name],d=compare?.differences.find(v=>v.name===name),card=document.createElement('div');card.className='module-row';
    const title=document.createElement('b');title.textContent=name;card.append(title);const detail=document.createElement('small');detail.textContent=(labels[d?.status]||'未取得')+' · '+(item?item.hash.slice(0,12):scan.errors[name]||'無');card.append(detail);
    if(item){const b=document.createElement('button');b.type='button';b.textContent='匯出 '+name;b.onclick=()=>{try{downloadOne('DONG-'+name,item.source,'text/javascript;charset=utf-8')}catch(e){$('version-status').textContent='匯出失敗：'+String(e?.message||e)}};card.append(b)}
    list.append(card);
   }
   $('version-diff').textContent=compare.differences.map(d=>d.name+'｜'+(labels[d.status]||d.status)+'｜'+String(d.risk||'review').toUpperCase()+'｜'+(d.impact||'')).join('\n');
  };
  $('version-scan').onclick=async()=>{
   if(scanBusy||busy||gachaRunning)return;scanBusy=true;versionScan=null;versionComparison=null;versionBase=null;$('version-status').textContent='掃描已載入的原生模組中…';$('module-list').textContent='';renderWrites();
   try{refreshObserved();versionScan=await collectVersionScan({snapshot:readState,seen:()=>{refreshObserved();return [...observed]},loadSource:fetchSource,fingerprint:hexHash});versionBase=readBaseline(localStorage);versionComparison=compareVersionScan(versionScan,versionBase)}
   catch(e){$('version-status').textContent='掃描停止：'+String(e?.message||e)}
   finally{scanBusy=false;renderWrites()}
  };
  $('version-adopt').onclick=()=>{
   if($('version-adopt').disabled||!window.confirm('請確認已完成實機測試。採用新的獨立原生基準？舊版基準不會改動。'))return;
   try{
    sample();refreshObserved();assertSafe(readState());requireObserved(report.specs,[...observed]);
    if(structureBad||writeLocked||versionScan.main!==report.main||!versionScan.complete||!metaVerified||!gearVerified)throw Error('目前連接與候選基準不符。');
    for(const name of DIAG_NAMES.slice(1)){const urls=observedURLs(name,[...observed]);if(urls.length!==1||urls[0]!==versionScan.modules[name].url)throw Error('模組網址已變更。')}
    adoptVersionBaseline(versionScan,localStorage);versionBase=readBaseline(localStorage);versionComparison=compareVersionScan(versionScan,versionBase);renderVersion();$('version-status').textContent='已手動採用新原生基準；舊版基準保留。';
   }catch(e){$('version-status').textContent='未採用：'+String(e?.message||e)}
  };
  renderSync=(summary,memory,expired=false)=>{
   if(!summary)return;
   if(memory){fitBalance($('ticket'),memory.ticket);fitBalance($('coin'),memory.coin)}
   $('sync').textContent='資料同步：'+summary.status+'（取樣 '+summary.samples+' 次）'+(expired?'；觀察已到期':'');
  };
  const nativeReady=()=>!!(report?.ok&&metaVerified&&!writeLocked&&!writeBusy&&!busy&&!scanBusy&&!structureBad&&safeWriteScreen());
  const writeReady=()=>nativeReady()&&!gachaRunning;
  const drawReady=()=>nativeReady()&&gearVerified;
  let rowLog=[];
  function fillGacha(){
   const el=$('gacha-series');el.textContent='';
   if(!gearVerified||!report?.gear)return;
   for(const x of report.gear.GACHA_SERIES){
    if(!Array.isArray(x)||typeof x[0]!=='string'||typeof x[1]!=='string')continue;
    const o=document.createElement('option');o.value=x[0];o.textContent=x[1];o.disabled=!report.gear.gachaOpen(x[0]);el.append(o);
   }
   const first=[...el.options].find(o=>!o.disabled);if(first)el.value=first.value;
  }
  renderWrites=()=>{
   const enabled=writeReady();$('ticket-add').disabled=!enabled;$('coin-apply').disabled=!enabled;
   $('gacha-start').disabled=!drawReady()||gachaRunning;$('gacha-pause').disabled=!gachaRunning;$('gacha-stop').disabled=!gachaRunning;
   $('gacha-series').disabled=gachaRunning;$('gacha-unit').disabled=gachaRunning;$('gacha-total').disabled=gachaRunning;$('gacha-ssr').disabled=gachaRunning;
   $('check').disabled=busy||scanBusy||gachaRunning;renderVersion();
   $('link-status').textContent=busy?'正在連接原生模組…':!report?.ok?'尚未連接或檢查未通過':structureBad?'畫面結構異常，已停止':('原生連接通過｜資源 '+(metaVerified?'PASS':'唯讀')+'｜抽卡 '+(gearVerified?'PASS':'未通過'));
   if(report?.ok&&gearVerified){try{const m=report.readMeta(),max=report.gear.pityMax();$('gacha-pity').textContent='保底：'+m.pity+' / '+max}catch{}}
   if(!gachaRunning&&!gearVerified)$('gacha-msg').textContent='抽卡模組尚未通過指紋核對。';
   $('write-state').textContent=writeLocked?'寫入結果未確認，已鎖定；請勿重複操作。':!report?.ok?'尚未連接原生模組。':!metaVerified?'原生 meta 指紋未通過，維持唯讀。':structureBad?'結構異常，已停止資源操作。':!safeWriteScreen()?'畫面保護：'+screenStatus().reason+'（'+(screenStatus().screens.join(' / ')||'未辨識')+'）':'原生版本已核對；按鈕只會在手動操作時執行。';
  };
  function doResource(kind,mode,input){
   if(!writeReady())return;
   writeBusy=true;renderWrites();
   try{
    sample();refreshObserved();assertSafe(readState());requireObserved(report.specs,[...observed]);
    if(structureBad||!safeWriteScreen())throw Error('原生畫面或結構已變更，未執行。');
    const m=report.readMeta();const plan=planResource(m,kind,mode,input);
    if(kind==='coin'&&mode==='set'&&plan.target<m.coin&&!window.confirm('這會降低目前功勳數量，確認設定？'))return;
    // Recheck immediately after the native confirmation.
    sample();
    if(structureBad||!safeWriteScreen())throw Error('畫面已變更，未執行。');
    const op=applyResource({memory:report.readMeta(),readRaw:()=>localStorage.getItem('mr-meta-v1'),saveNative:report.saveNative,kind,mode,input,onAttempt:()=>{resourceAttempted=true}});
    resourceLog.push({kind,mode,status:op.status});
    $('write-msg').textContent=op.status==='verified'?'原生存檔核對成功。':'數值未變動，沒有存檔。';
    const now=syncSnapshot(report.readMeta());if(now){fitBalance($('ticket'),now.ticket);fitBalance($('coin'),now.coin)}
   }catch(e){
    if(e?.writeUncertain){writeLocked=true;resourceLog.push({kind,mode,status:'uncertain'});}
    else resourceLog.push({kind,mode,status:'blocked'});
    $('write-msg').textContent=String(e?.message||'資源操作停止。');
   }finally{writeBusy=false;renderWrites()}
  }
  function preflightDraw(){
   sample();refreshObserved();assertSafe(readState());requireObserved(report.specs,[...observed]);
   if(!drawReady()||structureBad)throw Error('遊戲畫面或連接已變更，抽卡停止。');
  }
  const sleep=n=>new Promise(resolve=>setTimeout(resolve,n));
  async function runGacha(){
   if(gachaRunning||!drawReady())return;
   const totalText=$('gacha-total').value.trim(),total=Number(totalText),unit=Number($('gacha-unit').value),series=$('gacha-series').value,stopSSR=$('gacha-ssr').checked;
   if(!/^[0-9]+$/.test(totalText)||!Number.isSafeInteger(total)||total<1||total>5000||![1,10].includes(unit)){ $('gacha-msg').textContent='請輸入 1–5000 抽並選擇單抽或十抽。';return }
   gachaRunning=true;gachaPaused=false;gachaStop=false;gachaDone=0;rowLog=[];renderWrites();
   let reason='完成指定抽數';
   try{
    while(gachaDone<total&&!gachaStop){
     preflightDraw();
     if(gachaPaused){await sleep(120);continue}
     const n=nextBatch(unit,total-gachaDone);
     const outcome=applyDraw({memory:report.readMeta(),readRaw:()=>localStorage.getItem('mr-meta-v1'),gear:report.gear,n,series,onAttempt:()=>{resourceAttempted=true}});
     gachaLog.push({n,status:outcome.status});if(gachaLog.length>200)gachaLog.shift();
     if(outcome.status!=='verified'){reason='原生抽卡未執行，已停止';break}
     gachaDone+=outcome.rows.length;
     rowLog.unshift(...outcome.rows.map(row=>row.rar+' ・ '+row.name));rowLog=rowLog.slice(0,60);
     $('gacha-results').textContent=rowLog.join('\n');
     $('gacha-msg').textContent='已完成 '+gachaDone+' / '+total+'，原生存檔核對成功。';
     const now=syncSnapshot(report.readMeta());if(now){fitBalance($('ticket'),now.ticket);fitBalance($('coin'),now.coin)}
     renderWrites();
     if(stopForSSR(outcome.rows,stopSSR)){reason='抽到 SSR，已停止';break}
     if(gachaDone<total&&!gachaStop)await sleep(450);
    }
    if(gachaStop)reason='已手動停止';
   }catch(e){
    if(e?.writeUncertain){writeLocked=true;gachaLog.push({n:0,status:'uncertain'});}
    else gachaLog.push({n:0,status:'blocked'});
    reason=String(e?.message||'抽卡停止。');
   }finally{
    gachaRunning=false;gachaPaused=false;$('gacha-pause').textContent='暫停';
    $('gacha-msg').textContent=reason+'（'+gachaDone+' / '+total+'）';renderWrites();
   }
  }
  $('gacha-start').onclick=runGacha;
  $('gacha-pause').onclick=()=>{if(!gachaRunning)return;gachaPaused=!gachaPaused;$('gacha-pause').textContent=gachaPaused?'繼續':'暫停'};
  $('gacha-stop').onclick=()=>{gachaStop=true;gachaPaused=false};
  document.addEventListener?.('visibilitychange',()=>{if(document.visibilityState!=='visible'&&gachaRunning){gachaStop=true;gachaPaused=false}});
  window.addEventListener?.('pagehide',()=>{gachaStop=true;gachaPaused=false});
  $('ticket-add').onclick=()=>doResource('ticket','add',$('ticket-input').value);
  $('coin-apply').onclick=()=>doResource('coin',$('coin-mode').value,$('coin-input').value);
  $('open').onclick=()=>{$('open').hidden=true;$('panel').hidden=false;renderWrites();if(!report?.ok||!metaVerified||!gearVerified)setTimeout(()=>{if(!busy&&!scanBusy&&!gachaRunning)$('check').onclick()},200)};
  $('close').onclick=()=>{$('panel').hidden=true;$('open').hidden=false};
  $('check').onclick=async()=>{
   if(busy||scanBusy||gachaRunning)return;busy=true;$('check').disabled=true;
   if(watch!==null){clearInterval(watch);watch=null}
   report=null;baselineBook=null;sync=null;metaVerified=false;gearVerified=false;versionScan=null;versionComparison=null;versionBase=null;$('module-list').textContent='';$('version-status').textContent='尚未掃描。';$('version-diff').textContent='掃描後顯示 SHA-256 與差異初判。';renderWrites();$('sync').textContent='等待原生連接。';$('ticket').textContent='—';$('coin').textContent='—';samples=0;maxTabs=0;maxHeads=0;maxMain=0;bookChanged=false;helperSeen=false;structureBad=false;
   $('result').textContent='檢查原生腳本、模組網址與只讀連接中…';
   try{
    refreshObserved();
    report=await checkNative({snapshot:readState,loadSource:fetchSource,seen:()=>{refreshObserved();return [...observed]},importExisting:u=>import(u),importMap:readImportMap});
    baselineBook=report.book;if(report.ok){try{const full=await collectVersionScan({snapshot:readState,seen:()=>{refreshObserved();return [...observed]},loadSource:fetchSource,fingerprint:hexHash});const pass=await reviewedCompatibility(full);metaVerified=gearVerified=pass.ok;report.checks.push(describe('七模組自動相容核對',pass.ok,pass.source+(pass.build?'：'+pass.build:'')));}catch{metaVerified=gearVerified=false}try{fillGacha()}catch{gearVerified=false}sync=createSyncMonitor();startWatch();}
    $('result').textContent=(report.ok?'初步連接通過':'部分檢查未通過')+'\n'+report.checks.map(c=>(c.ok?'✓ ':'✕ ')+c.name).join('\n')+'\n先確認資源或抽卡按鈕是否啟用；只測少量後匯出 TXT。';
   }catch(e){
    report={ok:false,error:String(e?.message||e),checks:e?.probeChecks||[],log:e?.probeLog||[]};
    $('result').textContent='已停止：'+report.error;
   }finally{busy=false;$('check').disabled=false;renderWrites()}
  };
  $('export').onclick=()=>{
   if(busy)return;
   const final=sample();refreshObserved();if(watch!==null)sampleSync();const data=sync?.summary();const screen=screenStatus();
   const observationBad=structureBad||maxMain>1||maxTabs>1||maxHeads>1||bookChanged||helperSeen||final.main.length!==1||final.tabs!==1||final.heads!==1;
   const summary=!report?'尚未檢查':!report.ok?'停止／未通過':observationBad?'初步連接通過，觀察異常':'初步連接通過，取樣無異常';
   const lines=['DONG! 原生資源與正常抽卡候選診斷', '版本：'+VERSION,'時間：'+new Date().toISOString(),'狀態：'+summary,
    '原本助手存在：'+(final.helperActive?'是':'否'),'原生 main 腳本數：'+final.main.length,'book-tabs 數量：'+final.tabs,'book-heads 數量：'+final.heads,'觀察樣本數：'+samples,'自動觀察上限：15 分鐘，每 500ms 取樣；觀察中匯出時再取樣，不代表沒有間歇異常。',
    '期間最高 main / tabs / heads：'+maxMain+' / '+maxTabs+' / '+maxHeads,'book 物件曾改變：'+(bookChanged?'是':'否'),'觀察期間出現原助手：'+(helperSeen?'是':'否'),'觀察期間結構不一致：'+(structureBad?'是':'否'),
    '畫面允許資源操作：'+(screen.ok?'是':'否'),'畫面判斷：'+screen.reason,'原生 on-title：'+(screen.onTitle?'是':'否'),'可見原生畫面：'+(screen.screens.join(', ')||'無'),'畫面遮罩：'+(screen.blockers.join(', ')||'無'),
    '原生 meta 實作指紋核對：'+(metaVerified?'PASS':'未通過'),
    '原生 gear 實作指紋核對：'+(gearVerified?'PASS':'未通過'),'抽卡執行中：'+(gachaRunning?'是':'否'),'本輪已確認抽數：'+gachaDone,'抽卡操作結果（最近 200 批，無品項）：',...gachaLog.map(o=>o.n+' | '+o.status),
    '資源寫入鎖定：'+(writeLocked?'是':'否'),
    '手動資源測試開始：'+(resourceAttempted?'是':'否'),
    '資源操作結果：',...resourceLog.map(o=>o.kind+' | '+o.mode+' | '+o.status),
    '資料同步狀態：'+(resourceAttempted?'手動資源／抽卡操作後停止計入唯讀同步證據':data?.status||'尚未觀察'),
    '資料同步通過：'+(resourceAttempted?'不適用（手動操作）':data?.matched&&!observationBad?'是':'否'),
    '同步樣本：'+(data?.samples||0),'取得一致基準：'+(data?.baseline?'是':'否'),
    '最大連續不一致：'+(data?.maxMismatch||0),'無法讀取樣本：'+(data?.invalid||0),
    '已觀察同步變動欄位：'+(data?.changedFields.join(', ')||'無'),
    ...((report?.checks||[]).map(c=>(c.ok?'PASS':'FAIL')+' | '+c.name+' | '+c.detail)),...((report?.log||[])),
    '七模組版本掃描：'+(versionScan?(versionScan.complete?'完整':'部分'):'尚未掃描'),'比較基準：'+(versionBase?.source||'無'),'整體風險初判：'+(versionComparison?.risk||'未判定'),
    ...(versionScan?DIAG_NAMES.map(n=>n+' | '+(versionScan.modules[n]?versionScan.modules[n].hash+' | '+versionScan.modules[n].url:versionScan.errors[n]||'未取得')):[]),
    ...(versionComparison?.differences||[]).flatMap(d=>[d.name+' | '+d.status+' | '+d.risk+' | '+(d.impact||''),...(d.hunks||[])]),
    ...(versionComparison?.dependencies||[]).map(d=>d.name+' | '+d.impact),
    '資源時序已觀察 URL：',...[...observed].sort(),'錯誤：'+(report?.error||'無'),
    '說明：本工具不執行或替換 main.js；只有手動啟動資源或正常抽卡操作，才呼叫原生 API 並核對本機存檔，不直接寫入遊戲存檔，不自動重試、不修改機率；僅手動採用版本基準時寫入助手獨立基準；不改動 hub 的私有結果畫面。報告不含實際數額或輸入值；未證明所有情境共用同一物件或完整功能相容。'];
   try{const blob=new Blob(['\uFEFF',lines.join('\n')],{type:'text/plain;charset=utf-8'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='DONG-native-probe-'+new Date().toISOString().replace(/[:.]/g,'-')+'.txt';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);$('result').textContent+='\n已匯出 TXT。'}catch(e){$('result').textContent+='\n匯出失敗：'+String(e?.message||e)}
  };
  document.body.append(host);
 }
 mount();
})();

