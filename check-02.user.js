// ==UserScript==
// @name         Local Check 02
// @namespace    sg-local-diagnostics
// @version      0.0.2
// @description  Local startup check
// @match        https://summon-gorge.github.io/*
// @run-at       document-start
// @grant        none
// @noframes
// ==/UserScript==
(() => {
 'use strict';
 const W=window, D=document, origin='https://summon-gorge.github.io', VERSION='0.0.2';
 if(W.top!==W.self || location.origin!==origin) return;
 const marker=Symbol.for('sg.startup.observer.002');
 if(Object.prototype.hasOwnProperty.call(W,marker))return;
 try{Object.defineProperty(W,marker,{value:true,configurable:true});}catch{return;}
 const WA=W.WebAssembly, started=Date.now(), hooks=[], counts={calls:0,resolved:0,rejected:0,matches:0}, reportEvents=[];
 let state='not armed', memory=null, timeout=null, capturedBytes=null, lastBytes=null;
 const record=(event)=>{if(reportEvents.length<20)reportEvents.push({elapsedMs:Date.now()-started,event});};
 const own=(o,k)=>{try{const d=Object.getOwnPropertyDescriptor(o,k);return d&&'value' in d?d.value:undefined;}catch{return undefined;}};
 const bytes=()=>{try{return memory?.buffer.byteLength??null;}catch{return null;}};
 function restore(reason){
   const errors=[];
   for(const h of hooks){
     try{
       const current=Object.getOwnPropertyDescriptor(WA,h.name);
       if(current?.value===h.wrapper) Object.defineProperty(WA,h.name,h.desc);
       else errors.push(h.name+': changed elsewhere; not overwritten');
     }catch{errors.push(h.name+': restore failed');}
   }
   if(timeout!==null){clearTimeout(timeout);timeout=null;}
   state=reason+(errors.length?' (restore warning)':'');
   for(const e of errors)record(e);
   record(state);
 }
 function observe(result){
   try{
     if(state!=='armed')return;
     counts.resolved++;
     const instance=result instanceof WA.Instance?result:own(result,'instance');
     if(!(instance instanceof WA.Instance))return;
     const ex=instance.exports;
     // Match only the observed Godot/Emscripten export shape from build 34280891.
     const m=own(ex,'xf'), table=own(ex,'Gf'), runtime=own(ex,'yf'), stack=own(ex,'Lf');
     if(!(m instanceof WA.Memory)||!(table instanceof WA.Table)||typeof runtime!=='function'||typeof stack!=='function')return;
     counts.matches++;memory=m;capturedBytes=bytes();lastBytes=capturedBytes;
     record('matching native instance observed');
     restore('captured; original functions restored');
   }catch{record('observation unavailable');}
 }
 function arm(){
   if(!WA || D.readyState!=='loading'||own(W,'Godot')!==undefined||own(W,'Engine')!==undefined){state='late injection or WebAssembly unavailable; untouched';record(state);return;}
   const methods=['instantiate','instantiateStreaming'];
   try{
     for(const name of methods){
       const desc=Object.getOwnPropertyDescriptor(WA,name);
       if(!desc || typeof desc.value!=='function')continue;
       if(!desc.configurable&&!desc.writable)throw new Error('not replaceable');
       const original=desc.value;
       const wrapper=function(...args){
         // Pass exact arguments and receiver; return the original Promise unchanged.
         if(state==='armed')counts.calls++;
         const result=Reflect.apply(original,this,args);
         try{if(state==='armed')Promise.prototype.then.call(result,observe,()=>{if(state==='armed')counts.rejected++;});}catch{}
         return result;
       };
       Object.defineProperty(WA,name,{...desc,value:wrapper});
       hooks.push({name,desc,wrapper});
     }
     if(!hooks.length){state='no native methods found';record(state);return;}
     state='armed';record('one-time observation armed');
     timeout=setTimeout(()=>{if(state==='armed')restore('timeout; original functions restored');},300000);
   }catch{restore('arm failed; originals restored');}
 }
 arm();
 W.addEventListener('pagehide',()=>{if(state==='armed')restore('page hidden; original functions restored');memory=null;},{once:true});
 function makeReport(){
   lastBytes=bytes();
   const scripts=[...D.querySelectorAll('script[src]')].map(n=>{try{const u=new URL(n.src);return u.origin===origin&&u.pathname==='/game.js'&&/^[a-f0-9]{1,16}$/i.test(u.searchParams.get('v')||'')?u.searchParams.get('v'):null;}catch{return null;}}).filter(Boolean);
   const cap=D.getElementById('canvas'), cover=D.getElementById('cover');
   return JSON.stringify({tool:'SG start observer',version:VERSION,origin,scope:'transient native startup observation; no memory contents, no save access, no new game instance, no network requests',builds:[...new Set(scripts)],state,counts:{...counts},restored:hooks.map(h=>({name:h.name,isOriginal:own(WA,h.name)===h.desc.value})),capturedBytes,currentBytes:lastBytes,canvas:cap?{width:cap.width,height:cap.height}:null,coverHidden:cover?.hidden??null,events:reportEvents},null,2);
 }
 function mount(){
   if(!D.body||D.getElementById('sg-start-observer-002'))return;
   const host=D.createElement('div');host.id='sg-start-observer-002';const s=host.attachShadow({mode:'closed'});
   s.innerHTML=`<style>:host{all:initial;position:fixed;z-index:2147483646;top:calc(env(safe-area-inset-top,0px) + 12px);right:12px;font:14px -apple-system,BlinkMacSystemFont,sans-serif;color:#eee}*{box-sizing:border-box}button{font:inherit;color:inherit;background:#242529;border:1px solid #51525a;border-radius:8px;padding:9px;touch-action:manipulation}section{margin-top:6px;width:min(330px,calc(100vw - 24px));padding:12px;background:#111215;border:1px solid #45464d;border-radius:12px;max-height:70vh;overflow:auto}p{font-size:12px;line-height:1.5}textarea{width:100%;height:100px;color:#eee;background:#191a1e;border:1px solid #444;border-radius:6px;padding:6px}[hidden]{display:none!important}</style><button id="toggle">SG · 啟動</button><section id="panel" hidden><b>SG 啟動觀察 0.0.2</b><p>進入遊戲後按檢查。只觀察啟動結果與記憶體容量。</p><p id="status"></p><button id="refresh">檢查結果</button> <button id="export">匯出 TXT</button> <button id="stop">解除觀察</button><textarea id="report" readonly aria-label="診斷報告"></textarea></section>`;
   const g=k=>s.getElementById(k);
   function refresh(){g('status').textContent=state+'｜命中 '+counts.matches+' 次';g('report').value=makeReport();}
   g('toggle').onclick=()=>{g('panel').hidden=!g('panel').hidden;refresh();};
   g('refresh').onclick=refresh;
   g('stop').onclick=()=>{if(state==='armed')restore('manual stop; original functions restored');refresh();};
   g('export').onclick=()=>{refresh();const u=URL.createObjectURL(new Blob([g('report').value],{type:'text/plain;charset=utf-8'}));const a=D.createElement('a');a.href=u;a.download='SG-startup-0.0.2-report.txt';a.style.display='none';D.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),30000);};
   D.body.append(host);
 }
 if(D.body)mount();else D.addEventListener('DOMContentLoaded',mount,{once:true});
})();
