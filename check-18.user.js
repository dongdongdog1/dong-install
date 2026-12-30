// ==UserScript==
// @name         Local Check 18
// @namespace    sg-local-diagnostics
// @version      0.1.8
// @description  Local session check
// @match        https://summon-gorge.github.io/*
// @run-at       document-start
// @grant        none
// @noframes
// ==/UserScript==
(() => {
 'use strict';
 const W=window, D=document, origin='https://summon-gorge.github.io', VERSION='0.1.8';
 if(W.top!==W.self || location.origin!==origin) return;
 const marker=Symbol.for('sg.startup.observer.018');
 if(Object.prototype.hasOwnProperty.call(W,marker))return;
 try{Object.defineProperty(W,marker,{value:true,configurable:true});}catch{return;}
 const WA=W.WebAssembly, started=Date.now(), hooks=[], counts={calls:0,resolved:0,rejected:0,matches:0}, reportEvents=[];
 let state='not armed', memory=null, timeout=null, capturedBytes=null, lastBytes=null;
 const record=(event)=>{if(reportEvents.length<20)reportEvents.push({elapsedMs:Date.now()-started,event});};
 const own=(o,k)=>{try{const d=Object.getOwnPropertyDescriptor(o,k);return d&&'value' in d?d.value:undefined;}catch{return undefined;}};
 const bytes=()=>{try{return memory?.buffer.byteLength??null;}catch{return null;}};
 function phase(){
   const cover=D.getElementById('cover');
   return {readyState:D.readyState,coverHidden:cover?Boolean(cover.hidden):null,nativeTelemetry:typeof own(W,'__stat')==='string',godotVisible:typeof own(W,'Godot')==='function',engineVisible:typeof own(W,'Engine')==='function'};
 }
 const injection=phase();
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
   if(!WA){state='WebAssembly unavailable; untouched';record(state);return;}
   if(injection.nativeTelemetry||injection.coverHidden===true||(injection.readyState!=='loading'&&injection.coverHidden!==false)){
     state='game already running or loading phase unknown; untouched';record(state);return;
   }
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
 // Local guest comparisons; a separately confirmed single-flag session trial.
 const VERIFIED_BUILDS=new Set(['34280891','14120d9a']);
 const TYPES=['i32','i64','f32','f64'], CAP=120000, MAX_BYTES=256*1024*1024, WORDS_PER_SLICE=131072;
 const MONITOR_MS=2000;let trial=null,proof=null,trialStatus='尚未啟用',trialEvents=[],lastTrialComparisons=[];
 let damage=null,damageStatus='尚未啟用',damageEvents=[];
 let travelWatch=null,reconnect=null,reconnectStatus='未開啟換圖重連',reconnectEvents=[];
 let loot=null,lootStatus='尚未啟用',lootEvents=[];
 let autoScan=null,autoCandidate=null,autoStatus='尚未定位',autoEvents=[];
 let playerScan=null,playerCandidate=null,playerProof=null,playerSampling=null,playerStatus='尚未定位玩家',playerEvents=[],playerSummary=null;
 let playerReconnect=null,playerReconnectTimer=null,playerReconnectStatus='未開啟玩家換圖重連',playerReconnectEvents=[];
 let manaMod=null,cdMod=null,modTimer=null,modStatus='未啟用',modEvents=[],modCounts={manaWrites:0,firstSkillWrites:0};
 const empty=()=>({i32:[],i64:[],f32:[],f64:[]});
 let candidates=null, sessionBuffer=null, scan=null, history=[], scanStatus='尚未比對', ui=null, previousLayouts=[];
 const count=(c)=>Object.fromEntries(TYPES.map(k=>[k,c?.[k].length??0]));
 const currentBuffer=()=>{try{return memory?.buffer??null;}catch{return null;}};
 // Validate a local data structure with several independent type/value anchors.
 // No inferred locations or raw memory contents are exported.
 function checkLayouts(job){
   const d=new DataView(job.buffer),result=[], diagnostics=[];
   const groups={near:[[-10,2],[-9,2],[-8,2],[-7,2],[-6,27],[-5,2],[-4,27],[-3,4],[-2,3],[0,2],[1,28],[2,27],[3,27],[4,27]],debug:[[118,1],[119,2],[120,2],[121,1],[122,1],[123,1],[124,1],[125,4],[126,27]]};
   const stat=(stride,offset)=>({stride,payloadOffset:offset,probes:0,goldTyped:0,goldAndLevel:0,nearFull:0,debugFull:0,boolFull:0,bestNear:0,bestDebug:0,bestDefaults:0,nearLevelOffsets:[]});
   if(job.out.i64.length>512){previousLayouts=[];return {matches:0,strides:{24:0,40:0},sameAsPrevious:null,diagnostics:[],skip:'narrow integer candidates below 512'};}
   for(const stride of [24,40])for(const payloadOffset of [8,4,16]){
     const summary=stat(stride,payloadOffset),levelOffsets=new Set();
     for(const word of job.out.i64){
       const goldData=word*4,tag=i=>goldData-payloadOffset+i*stride,field=i=>goldData+i*stride;
       if(tag(-18)<0||field(126)+8>d.byteLength)continue;
       summary.probes++;
       if(d.getUint32(tag(0),true)!==2||d.getInt32(goldData,true)!==job.value||d.getInt32(goldData+4,true)!==0)continue;
       summary.goldTyped++;
       const levelAt=i=>d.getUint32(tag(i),true)===2&&d.getInt32(field(i),true)===job.level&&d.getInt32(field(i)+4,true)===0;
       const levelMatches=levelAt(-10);
       if(levelMatches)summary.goldAndLevel++;
       for(let i=-18;i<=-4;i++)if(levelAt(i))levelOffsets.add(i);
       const near=groups.near.filter(([idx,type])=>d.getUint32(tag(idx),true)===type).length;
       const debug=groups.debug.filter(([idx,type])=>d.getUint32(tag(idx),true)===type).length;
       const defaults=[118,121,122,123,124].filter(i=>d.getUint32(tag(i),true)===1&&d.getUint8(field(i))===(i===124?1:0)).length;
       summary.bestNear=Math.max(summary.bestNear,near);
       summary.bestDebug=Math.max(summary.bestDebug,debug);
       summary.bestDefaults=Math.max(summary.bestDefaults,defaults);
       if(near===groups.near.length)summary.nearFull++;
       if(debug===groups.debug.length)summary.debugFull++;
       if(defaults===5)summary.boolFull++;
       // Only the previously defined full check can count as a structure match.
       // Alternative payload alignment is diagnostic, not authorization to write.
       if(payloadOffset===8&&levelMatches&&near===groups.near.length&&debug===groups.debug.length&&defaults===5)
         result.push({goldData,stride});
     }
     summary.nearLevelOffsets=[...levelOffsets].sort((a,b)=>a-b);
     diagnostics.push(summary);
   }
   const overlap=result.filter(x=>previousLayouts.some(y=>x.goldData===y.goldData&&x.stride===y.stride)).length;
   previousLayouts=result;
   return {matches:result.length,strides:Object.fromEntries([24,40].map(k=>[k,result.filter(x=>x.stride===k).length])),sameAsPrevious:history.length?overlap:null,checks:'gold, level, 14 nearby tags, 9 debug tags, 5 defaults',diagnostics};
 }
 function trialRecord(event){if(trialEvents.length<30)trialEvents.push({event,time:new Date().toISOString()});}
 function trialShape(layout,buffer,expected,last,strict){
   if(!layout||layout.stride!==24||!buffer||!VERIFIED_BUILDS.has(builds()[0])||builds().length!==1)return {ok:false,reason:'build or buffer'};
   const d=new DataView(buffer),goldData=layout.goldData,stride=layout.stride;
   const tag=i=>goldData-8+i*stride,field=i=>goldData+i*stride;
   if(tag(-10)<0||field(126)+8>d.byteLength)return {ok:false,reason:'bounds'};
   const tags=[[-10,2],[-9,2],[-8,2],[-7,2],[-6,27],[-5,2],[-4,27],[-3,4],[-2,3],[0,2],[1,28],[2,27],[3,27],[4,27],[118,1],[119,2],[120,2],[121,1],[122,1],[123,1],[124,1],[125,4],[126,27]];
   if(!tags.every(([i,t])=>d.getUint32(tag(i),true)===t))return {ok:false,reason:'structure tags'};
   // Progress is expected to change while playing; compare exact values only on first activation.
   const gold=d.getBigInt64(field(0),true),level=d.getBigInt64(field(-10),true);
   if(gold<0n||gold>1000000000000n||level<1n||level>1000n)return {ok:false,reason:'progress range'};
   if(strict&&(!last||gold!==BigInt(last.enteredGold)||level!==BigInt(last.enteredLevel)))return {ok:false,reason:'initial values changed'};
   if(![118,121,122].every(i=>d.getUint8(field(i))===0)||d.getUint8(field(124))!==1)return {ok:false,reason:'other test flags'};
   const actual=d.getUint8(field(123));
   if(actual!==0&&actual!==1)return {ok:false,reason:'flag value'};
   if(expected!==null&&actual!==expected)return {ok:false,reason:'flag changed'};
   return {ok:true,d,flag:field(123),actual};
 }
 function eligible(){
   if(trial||scan||!ui?.g('guest').checked||D.hidden||!memory||state!=='captured; original functions restored')return null;
   try{
     if(proof&&proof.memory===memory){
       const q=trialShape(proof.layout,currentBuffer(),0,null,false);
       if(q.ok)return {layout:proof.layout,memory,strict:false,last:null,check:q};
       return null;
     }
     if(currentBuffer()!==sessionBuffer||history.length<2||previousLayouts.length!==1)return null;
     const last=history.at(-1),prior=history.at(-2),layout=previousLayouts[0];
     if(last.layout?.matches!==1||prior.layout?.matches!==1||last.layout?.sameAsPrevious!==1||last.enteredGold===prior.enteredGold||candidates?.i64.length!==1||!candidates.i32.includes(layout.goldData/4))return null;
     const q=trialShape(layout,sessionBuffer,0,last,true);
     return q.ok?{layout,memory,strict:true,last,check:q}:null;
   }catch{return null;}
 }
 function trialReady(){return Boolean(eligible());}
 function monitor(t){
   if(trial!==t)return;
   try{
     if(memory!==t.memory)throw Error('engine changed');
     const buffer=currentBuffer();
     const q=trialShape(t.layout,buffer,null,null,false);
     if(!q.ok)throw Error(q.reason);
     if(buffer.byteLength!==t.lastSize){t.lastSize=buffer.byteLength;trialRecord('memory capacity changed; structure reverified');}
     if(q.actual===0){trial=null;proof=null;trialStatus='遊戲已自行關閉無傷；請重新驗證';trialRecord('native flag already off');clearProof();update();return;}
     t.timer=setTimeout(()=>monitor(t),MONITOR_MS);
   }catch(e){trial=null;proof=null;clearProof();trialStatus='結構變化，停止操作；請重新整理';trialRecord('monitor stopped: '+String(e.message||'validation failed'));update();}
 }
 function clearProof(){cancelPlayerReconnect('角色狀態驗證已清除');if(travelWatch!==null||reconnect)stopReconnect('角色狀態驗證已清除');if(manaMod||cdMod)stopPlayerMods('角色狀態驗證已清除');candidates=null;sessionBuffer=null;history=[];previousLayouts=[];proof=null;autoCandidate=null;}
 function startTrial(){
   const e=eligible();if(!e){trialStatus='完整驗證未通過；未寫入';update();return;}
   try{
     const q=e.check;
     q.d.setUint8(q.flag,1);
     if(q.d.getUint8(q.flag)!==1){trialStatus='讀回失敗；請重整';trialRecord(trialStatus);clearProof();update();return;}
     if(e.strict)lastTrialComparisons=history.map(x=>({...x}));
     proof={layout:e.layout,memory:e.memory};
     trial={layout:e.layout,memory:e.memory,lastSize:currentBuffer().byteLength,timer:null};
     trialStatus='無傷 ON（本次訪客遊戲）';trialRecord('enabled and readback verified');
     const t=trial;t.timer=setTimeout(()=>monitor(t),MONITOR_MS);
   }catch{trialStatus='測試失敗；請重整';trialRecord(trialStatus);clearProof();}
   update();
 }
 function stopTrial(reason){
   if(!trial)return;
   const t=trial;trial=null;clearTimeout(t.timer);
   try{
     if(memory!==t.memory)throw Error('engine changed');
     const buffer=currentBuffer(),q=trialShape(t.layout,buffer,null,null,false);
     if(!q.ok)throw Error(q.reason);
     if(q.actual===1){q.d.setUint8(q.flag,0);if(q.d.getUint8(q.flag)!==0)throw Error('readback failed');}
     trialStatus=reason+'，原生開關已關閉';trialRecord('restored and readback verified: '+reason);
     // Retain the verified session proof for manual re-enable; only the flag was written.
     proof={layout:t.layout,memory:t.memory};
   }catch(e){trialStatus='安全條件已變化，停止寫入；請立即重新整理遊戲';trialRecord('restore refused: '+String(e.message||'validation failed'));clearProof();}
   update();
 }
 // Separate damage experiment; no monster HP or drop state is modified.
 function damageRecord(event){if(damageEvents.length<30)damageEvents.push({event,time:new Date().toISOString()});}
 function damageShape(layout,buffer){
   const base=trialShape(layout,buffer,null,null,false);
   if(!base.ok)return base;
   const field=layout.goldData-layout.stride;
   if(field<8||field+8>base.d.byteLength||base.d.getUint32(field-8,true)!==3)return {ok:false,reason:'damage field type'};
   const actual=base.d.getFloat64(field,true);
   if(!Number.isFinite(actual)||actual<0.1||actual>2000)return {ok:false,reason:'damage multiplier bounds'};
   return {ok:true,d:base.d,field,actual};
 }
 // Optional, transition-gated reconnect. Never override a native buff outside a verified map transition.
 function recRecord(event){if(reconnectEvents.length<40)reconnectEvents.push({event,time:new Date().toISOString()});}
 function stopReconnect(reason){
   if(travelWatch!==null){clearTimeout(travelWatch);travelWatch=null;}
   if(reconnect)recRecord('cancelled: '+reason);
   reconnect=null;reconnectStatus=reason;
 }
 function travelState(){
   try{
     if(!proof||!memory||proof.memory!==memory)return null;
     const buffer=currentBuffer(),q=trialShape(proof.layout,buffer,null,null,false);
     if(!q.ok)return null;
     const d=q.d,g=proof.layout.goldData,flags=[-11,90].map(i=>{const off=g+i*24;if(off<8||off+1>d.byteLength||d.getUint32(off-8,true)!==1)throw Error('travel type');return d.getUint8(off);});
     if(flags.some(f=>f!==0&&f!==1))return null;
     return {busy:flags.some(f=>f===1),buffer};
   }catch{return null;}
 }
 function reconnectAllowed(){return Boolean(ui?.g('autoReDamage').checked&&ui.g('guest').checked&&!D.hidden&&proof&&proof.memory===memory);}
 function rememberTransition(t){
   if(!reconnectAllowed()||reconnect||!t)return;
   reconnect={memory:t.memory,layout:t.layout,factor:t.factor,started:Date.now(),idleSince:null};
   reconnectStatus='偵測到換圖，等候安全重新連接';recRecord('verified map transition detected');
 }
 function watchTravel(){
   travelWatch=null;
   if(!reconnectAllowed()){stopReconnect('換圖重連已停止');update();return;}
   const st=travelState();
   if(!st){if(reconnect){stopReconnect('資料狀態改變，未自動重開');update();return;}}
   else if(st.busy){if(damage)rememberTransition(damage);if(reconnect)reconnect.idleSince=null;}
   else if(reconnect){
     const t=reconnect;
     if(memory!==t.memory||proof.layout.goldData!==t.layout.goldData||proof.layout.stride!==t.layout.stride||Date.now()-t.started>30000){
       stopReconnect('換圖驗證逾時或角色狀態變動，請手動重開');update();return;
     }
     if(phase().coverHidden===false){t.idleSince=null;}
     else if(t.idleSince===null)t.idleSince=Date.now();
     else if(Date.now()-t.idleSince>=650){
       const q=damageShape(t.layout,st.buffer);
       if(!q.ok){stopReconnect('換圖後傷害結構未通過，請手動重開');update();return;}
       if(damage&&q.actual===damage.target){reconnect=null;reconnectStatus='換圖後原倍率仍有效';recRecord('transition retained native multiplier');}
       else if(q.actual===1.0){
         if(damage){clearTimeout(damage.timer);damage=null;}
         reconnect=null;ui.g('factor').value=String(t.factor);
         startDamage();
         if(damage){reconnectStatus='已安全接回傷害倍率';recRecord('reconnected and readback verified');}
         else {reconnectStatus='重新啟用驗證未通過，請手動開啟';recRecord('reconnect refused');}
       }else{
         reconnect=null;reconnectStatus='原生增益非預設值，未覆蓋；請手動確認';recRecord('native non-default multiplier; no write');
       }
       update();
     }
   }
   if(reconnectAllowed()&&(damage||reconnect)&&travelWatch===null)travelWatch=setTimeout(watchTravel,150);
 }
 function ensureTravelWatch(){if(reconnectAllowed()&&(damage||reconnect)&&travelWatch===null)travelWatch=setTimeout(watchTravel,150);}
 function damageEligible(){
   if(damage||scan||!ui?.g('guest').checked||D.hidden||!memory||state!=='captured; original functions restored')return null;
   try{
     // Both features share only validated session identity; their payloads remain independent.
     const e=proof&&proof.memory===memory?{layout:proof.layout,memory:proof.memory}:eligible();
     if(!e)return null;
     const q=damageShape(e.layout,currentBuffer());
     if(!q.ok||q.actual<0.1||q.actual>10)return null;
     return {layout:e.layout,memory:e.memory,check:q,strict:e.strict??false};
   }catch{return null;}
 }
 function damageReady(){return Boolean(damageEligible());}
 function startDamage(){
   const e=damageEligible(),factor=Number(ui?.g('factor').value);
   if(!e||![10,100,1000].includes(factor)){damageStatus='驗證未通過或原生倍率超出範圍';update();return;}
   try{
     const q=e.check,target=Math.min(1000,q.actual*factor);
     if(!Number.isFinite(target)||target>1000)throw Error('bounded multiplier');
     // Modify only the verified native float; no repeated writes or forced death calls.
     q.d.setFloat64(q.field,target,true);
     if(q.d.getFloat64(q.field,true)!==target)throw Error('readback failed');
     if(e.strict)lastTrialComparisons=history.map(x=>({...x}));
     proof={layout:e.layout,memory:e.memory};
     damage={layout:e.layout,memory:e.memory,original:q.actual,target,factor,timer:null};
     damageStatus='傷害 '+Number((target/q.actual).toFixed(2))+' 倍 ON';damageRecord('enabled and readback verified: requested x'+factor+', actual x'+Number((target/q.actual).toFixed(2)));
     const t=damage;t.timer=setTimeout(()=>monitorDamage(t),MONITOR_MS);ensureTravelWatch();
   }catch(e){damageStatus='倍率測試失敗；請重整';damageRecord('enable failed: '+String(e.message||'validation'));clearProof();}
   update();
 }
 function monitorDamage(t){
   if(damage!==t)return;
   try{
     if(memory!==t.memory)throw Error('engine changed');
     const q=damageShape(t.layout,currentBuffer());
     if(!q.ok)throw Error(q.reason);
     if(q.actual!==t.target){
       if(reconnectAllowed()&&travelState()?.busy)rememberTransition(t);
       damage=null;damageStatus='原生技能或換圖已重設倍率；未覆蓋新狀態';damageRecord('native multiplier changed; no write');ensureTravelWatch();update();return;
     }
     t.timer=setTimeout(()=>monitorDamage(t),MONITOR_MS);
   }catch(e){damage=null;damageStatus='資料結構變化；停止操作並重整';damageRecord('monitor stopped: '+String(e.message||'validation'));clearProof();update();}
 }
 function stopDamage(reason){
   stopReconnect('已手動停止換圖重連');
   if(!damage){update();return;}
   const t=damage;damage=null;clearTimeout(t.timer);
   try{
     if(memory!==t.memory)throw Error('engine changed');
     const q=damageShape(t.layout,currentBuffer());
     if(!q.ok)throw Error(q.reason);
     if(q.actual===t.target){
       q.d.setFloat64(q.field,t.original,true);
       if(q.d.getFloat64(q.field,true)!==t.original)throw Error('readback failed');
       damageStatus=reason+'，原生倍率已還原';damageRecord('restored and readback verified: '+reason);
     }else{damageStatus='原生倍率已變動，保留原生新狀態';damageRecord('native multiplier changed; no write');}
     proof={layout:t.layout,memory:t.memory};
   }catch(e){damageStatus='停止寫入；請立即重新整理';damageRecord('restore refused: '+String(e.message||'validation'));clearProof();}
   update();
 }
 // Native ordinary-equipment chance flag. Build 67 audit: 223 compiled script identifier tables;
 // references limited to the local drop table, state declaration/reset, and developer test panel.
 function lootRecord(event){if(lootEvents.length<30)lootEvents.push({event,time:new Date().toISOString()});}
 function lootShape(layout,buffer){
   const base=trialShape(layout,buffer,null,null,false);
   if(!base.ok)return base;
   const field=layout.goldData+29*layout.stride;
   if(field<8||field+1>base.d.byteLength||base.d.getUint32(field-8,true)!==1)return {ok:false,reason:'ordinary drop flag type'};
   const actual=base.d.getUint8(field);
   if(actual!==0&&actual!==1)return {ok:false,reason:'ordinary drop flag value'};
   return {ok:true,d:base.d,field,actual};
 }
 function lootEligible(){
   if(loot||scan||autoScan||!ui?.g('guest').checked||D.hidden||!memory||state!=='captured; original functions restored')return null;
   // Only the exhaustively audited build is allowed for this separate feature.
   if(builds().length!==1||builds()[0]!=='14120d9a')return null;
   try{
     const e=proof&&proof.memory===memory?{layout:proof.layout,memory:proof.memory}:eligible();
     if(!e)return null;
     const q=lootShape(e.layout,currentBuffer());
     if(!q.ok||q.actual!==0)return null;
     return {layout:e.layout,memory:e.memory,check:q,strict:e.strict??false};
   }catch{return null;}
 }
 function lootReady(){return Boolean(lootEligible());}
 function startLoot(){
   const e=lootEligible();if(!e){lootStatus='未通過一般掉落開關安全檢查';update();return;}
   try{
     const q=e.check;q.d.setUint8(q.field,1);
     if(q.d.getUint8(q.field)!==1)throw Error('readback failed');
     if(e.strict)lastTrialComparisons=history.map(x=>({...x}));
     proof={layout:e.layout,memory:e.memory};
     loot={layout:e.layout,memory:e.memory,timer:null};lootStatus='一般裝備高掉落 ON';lootRecord('enabled and readback verified');
     const t=loot;t.timer=setTimeout(()=>monitorLoot(t),MONITOR_MS);
   }catch(e){lootStatus='開關測試失敗；請重整';lootRecord('enable failed: '+String(e.message||'validation'));clearProof();}
   update();
 }
 function monitorLoot(t){
   if(loot!==t)return;
   try{
     if(memory!==t.memory)throw Error('engine changed');
     const q=lootShape(t.layout,currentBuffer());if(!q.ok)throw Error(q.reason);
     if(q.actual===0){loot=null;lootStatus='原生已關閉；未重複寫入';lootRecord('native flag already off');update();return;}
     t.timer=setTimeout(()=>monitorLoot(t),MONITOR_MS);
   }catch(e){loot=null;lootStatus='資料結構變化，停止操作並重整';lootRecord('monitor stopped: '+String(e.message||'validation'));clearProof();update();}
 }
 function stopLoot(reason){
   if(!loot)return;
   const t=loot;loot=null;clearTimeout(t.timer);
   try{
     if(memory!==t.memory)throw Error('engine changed');
     const q=lootShape(t.layout,currentBuffer());if(!q.ok)throw Error(q.reason);
     if(q.actual===1){q.d.setUint8(q.field,0);if(q.d.getUint8(q.field)!==0)throw Error('readback failed');}
     lootStatus=reason+'，普通掉落已還原';lootRecord('restored and readback verified: '+reason);
     proof={layout:t.layout,memory:t.memory};
   }catch(e){lootStatus='停止寫入；請立即重新整理';lootRecord('restore refused: '+String(e.message||'validation'));clearProof();}
   update();
 }
 // Unique structural search: no user-entered value required; never activate automatically.
 function autoRecord(event,detail={}){if(autoEvents.length<32)autoEvents.push({event,...detail,time:new Date().toISOString()});}
 function autoValues(layout,buffer){
   const q=trialShape(layout,buffer,0,null,false);
   if(!q.ok)return null;
   const boost=damageShape(layout,buffer);
   if(!boost.ok||boost.actual<0.1||boost.actual>10)return null;
   const gold=Number(q.d.getBigInt64(layout.goldData,true));
   const level=Number(q.d.getBigInt64(layout.goldData-10*24,true));
   return {gold,level};
 }
 function autoAbort(reason){
   if(autoScan){clearTimeout(autoScan.timer);autoScan=null;}
   autoCandidate=null;autoStatus=reason;autoRecord('search stopped',{reason});
   update();
 }
 function autoChunk(job){
   if(autoScan!==job)return;
   if(D.hidden||!ui.g('guest').checked||currentBuffer()!==job.buffer||Date.now()-job.start>45000){autoAbort('定位中斷：頁面或記憶體變更／逾時');return;}
   try{
     const a=new Uint32Array(job.buffer);
     const limit=Math.min(job.end,job.pos+WORDS_PER_SLICE);
     for(let i=job.pos;i<limit;i+=2){
       // Cheap, independently known near-field tags before the strict 23-tag check.
       if(a[i]!==2||a[i+6]!==28||a[i+12]!==27||a[i+18]!==27||a[i-60]!==2||a[i-6]!==3||a[i+738]!==1)continue;
       const layout={goldData:i*4+8,stride:24};
       const values=autoValues(layout,job.buffer);
       if(!values)continue;
       job.matches.push({layout,values});
       if(job.matches.length>1){autoAbort('找到多組，未自動選擇；請使用手動比對');return;}
     }
     job.pos=limit;
     if(job.pos<job.end){
       autoStatus='自動定位 '+Math.floor(job.pos/job.end*100)+'%';
       ui.g('autoStatus').textContent=autoStatus;
       job.timer=setTimeout(()=>autoChunk(job),4);return;
     }
     if(job.matches.length!==1){autoAbort('沒有找到完整吻合的資料組；可用手動比對');return;}
     job.timer=setTimeout(()=>{
       if(autoScan!==job)return;
       if(!ui.g('guest').checked||D.hidden||currentBuffer()!==job.buffer){autoAbort('第二次驗證中斷');return;}
       const layout=job.matches[0].layout,values=autoValues(layout,job.buffer);
       if(!values){autoAbort('第二次結構驗證未通過');return;}
       autoScan=null;
       autoCandidate={layout,memory,buffer:job.buffer,values};
       autoStatus='找到唯一資料組：金幣 '+values.gold+'、Lv '+values.level+'。請核對畫面。';
       autoRecord('unique structure reverified',{matches:1,elapsedMs:Date.now()-job.start});
       update();
     },250);
   }catch{autoAbort('自動定位中斷；未操作遊戲');}
 }
 function startAuto(){
   if(trial||damage||loot||scan||autoScan||playerScan||playerSampling||!ui?.g('guest').checked||D.hidden||!memory||state!=='captured; original functions restored')return;
   const b=builds(),buffer=currentBuffer();
   if(b.length!==1||!VERIFIED_BUILDS.has(b[0])||!buffer||buffer.byteLength===0||buffer.byteLength>MAX_BYTES||buffer.byteLength%8!==0){autoAbort('版本或記憶體未符合定位條件');return;}
   clearProof();autoStatus='開始自動定位（唯讀）';
   autoScan={buffer,pos:60,end:buffer.byteLength/4-762,matches:[],start:Date.now(),timer:null};
   const job=autoScan;update();job.timer=setTimeout(()=>autoChunk(job),0);
 }
 function confirmAuto(){
   const c=autoCandidate;
   if(!c||autoScan||trial||damage||loot||scan||!ui?.g('guest').checked||D.hidden)return;
   if(c.memory!==memory||c.buffer!==currentBuffer()){autoAbort('記憶體已更新，請重新定位');return;}
   const v=autoValues(c.layout,c.buffer);
   if(!v){autoAbort('資料組再次驗證失敗');return;}
   if(v.gold!==c.values.gold||v.level!==c.values.level){
     c.values=v;autoStatus='數值剛變動：金幣 '+v.gold+'、Lv '+v.level+'，請再次核對';update();return;
   }
   proof={layout:c.layout,memory:c.memory};
   autoCandidate=null;autoStatus='畫面核對成功，已連接本次訪客角色';
   autoRecord('user confirmed visible gold and level',{matches:1,level:v.level,gold:v.gold});
   update();
 }
 // Independent player-instance observation. Never modifies MP or cooldowns.
 const PLAYER_TAGS=[[-4,1],[-3,2],[-2,3],[-1,2],[0,3],[1,3],[2,3],[3,3],[4,1],[5,27],[6,2],[7,1],[8,2],[9,2],[10,3],[11,1],[12,27],[13,3],[14,2],[15,3],[16,27],[17,27],[18,3],[19,3],[20,2],[21,2],[22,28],[23,27],[24,2],[25,2],[26,2],[27,3],[28,2],[29,3],[30,3],[31,2],[32,3],[33,3],[34,1],[35,3],[36,3],[37,3],[38,3]];
 function playerRecord(event,detail={}){if(playerEvents.length<30)playerEvents.push({event,...detail,time:new Date().toISOString()});}
 function playerRead(layout,buffer){
   if(!layout||!buffer||builds().length!==1||builds()[0]!=='14120d9a')return null;
   const d=new DataView(buffer),tag=i=>layout.mpData-8+i*24,field=i=>layout.mpData+i*24;
   if(tag(-4)<0||field(38)+8>d.byteLength)return null;
   if(!PLAYER_TAGS.every(([i,t])=>d.getUint32(tag(i),true)===t))return null;
   const hp=Number(d.getBigInt64(field(-1),true)),mp=d.getFloat64(field(0),true),attack=d.getFloat64(field(1),true),skill=d.getFloat64(field(2),true);
   if(!Number.isSafeInteger(hp)||hp<0||hp>100000000||![mp,attack,skill].every(Number.isFinite)||mp<0||mp>100000000||attack<0||attack>3600||skill<0||skill>3600)return null;
   const facing=Number(d.getBigInt64(field(-3),true));
   if(![-1,0,1].includes(facing))return null;
   return {hp,mp,attack,skill};
 }
 function playerReady(){
   return Boolean(travelState()?.busy===false&&proof&&memory&&proof.memory===memory&&ui?.g('guest').checked&&!D.hidden&&!autoScan&&!scan&&builds().length===1&&builds()[0]==='14120d9a'&&trialShape(proof.layout,currentBuffer(),null,null,false).ok);
 }
 function stopPlayer(reason,clear=false){
   cancelPlayerReconnect(reason);
   if(manaMod||cdMod)stopPlayerMods(reason);
   if(playerScan){clearTimeout(playerScan.timer);playerScan=null;}
   if(playerSampling){clearTimeout(playerSampling.timer);playerSampling=null;}
   if(clear){playerCandidate=null;playerProof=null;playerSummary=null;}
   playerStatus=reason;playerRecord(reason);update();
 }
 function playerChunk(job){
   if(playerScan!==job)return;
   if(!playerReady()||currentBuffer()!==job.buffer||Date.now()-job.start>45000){stopPlayer('玩家定位中斷，請重試',true);return;}
   try{
     const w=new Uint32Array(job.buffer),end=Math.min(job.end,job.pos+WORDS_PER_SLICE);
     for(let i=job.pos;i<end;i+=2){
       if(w[i]!==3||w[i-6]!==2||w[i+6]!==3||w[i+12]!==3||w[i+24]!==1||w[i+30]!==27||w[i+132]!==28)continue;
       const layout={mpData:i*4+8},data=playerRead(layout,job.buffer);
       if(!data)continue;
       job.matches.push({layout,data});if(job.matches.length>1){stopPlayer('多個玩家結構吻合，未選擇',true);return;}
     }
     job.pos=end;
     if(end<job.end){playerStatus='玩家定位 '+Math.floor(end/job.end*100)+'%';ui.g('playerStatus').textContent=playerStatus;job.timer=setTimeout(()=>playerChunk(job),4);return;}
     if(job.matches.length!==1){stopPlayer('未找到唯一玩家結構',true);return;}
     const layout=job.matches[0].layout;
     job.timer=setTimeout(()=>{
       if(playerScan!==job)return;
       const data=currentBuffer()===job.buffer&&playerReady()?playerRead(layout,job.buffer):null;
       if(!data){stopPlayer('第二次玩家驗證未通過',true);return;}
       playerScan=null;playerCandidate={layout,buffer:job.buffer,memory,display:{hp:data.hp,mp:Math.round(data.mp)}};
       if(playerReconnect){playerReconnect.stage='confirm';playerReconnect.confirmStarted=Date.now();playerReconnectStatus='換圖定位成功：HP '+data.hp+'／MP 約 '+Math.round(data.mp)+'，請核對';}
       playerStatus='找到玩家：HP '+data.hp+'、MP 約 '+Math.round(data.mp)+'，請核對畫面';playerRecord('unique player structure reverified',{elapsedMs:Date.now()-job.start,matches:1});update();
     },250);
   }catch{stopPlayer('玩家定位中斷',true);}
 }
 function findPlayer(){
   if(!playerReady()||playerScan||playerSampling||manaMod||cdMod||(playerReconnect&&playerReconnect.stage!=='locating'))return;
   const buffer=currentBuffer();if(!buffer||buffer.byteLength>MAX_BYTES||buffer.byteLength%8!==0){stopPlayer('記憶體超出定位條件',true);return;}
   playerCandidate=null;playerProof=null;playerSummary=null;
   playerScan={buffer,pos:24,end:buffer.byteLength/4-232,matches:[],start:Date.now(),timer:null};playerStatus='開始唯讀定位玩家';update();
   const job=playerScan;job.timer=setTimeout(()=>playerChunk(job),0);
 }
 function confirmPlayer(){
   const c=playerCandidate;if(!c||!playerReady()||playerScan||playerSampling)return;
   const v=c.memory===memory&&c.buffer===currentBuffer()?playerRead(c.layout,c.buffer):null;
   if(!v){stopPlayer('玩家資料已變更，請重新定位',true);return;}
   const mp=Math.round(v.mp);
   if(c.display.hp!==v.hp||c.display.mp!==mp){c.display={hp:v.hp,mp};playerStatus='數值更新：HP '+v.hp+'、MP 約 '+mp+'，請再次核對';if(playerReconnect)playerReconnectStatus=playerStatus;update();return;}
   playerProof={layout:c.layout,memory:c.memory,buffer:c.buffer};playerCandidate=null;playerStatus='玩家已核對，請開始取樣後自然施放技能';playerRecord('user confirmed visible player values',{hp:v.hp,mp});update();
   if(playerReconnect?.stage==='confirm'){playerReconnect.stage='sampling';playerReconnectStatus='已核對新角色，自動取樣 8 秒';samplePlayer();}
 }
 function samplePlayer(){
   if(!playerReady()||!playerProof||playerSampling||playerScan||manaMod||cdMod)return;
   const p=playerProof;if(p.memory!==memory||p.buffer!==currentBuffer()){stopPlayer('玩家資料已變更，請重新定位',true);return;}
   const start=playerRead(p.layout,p.buffer);if(!start){stopPlayer('玩家資料無法再驗證',true);return;}
   const job={p,start:Date.now(),timer:null,n:0,minMP:start.mp,maxMP:start.mp,lastMP:start.mp,mpDown:0,mpUp:0,maxAttack:0,maxSkill:0,attackPositive:0,skillPositive:0};
   playerSampling=job;playerStatus='取樣中 8 秒：請使用普攻和第一個主動技能';update();
   function tick(){
     if(playerSampling!==job)return;
     const v=playerReady()&&job.p.buffer===currentBuffer()?playerRead(job.p.layout,job.p.buffer):null;
     if(!v){stopPlayer('取樣中斷，請重新定位',true);return;}
     job.n++;job.minMP=Math.min(job.minMP,v.mp);job.maxMP=Math.max(job.maxMP,v.mp);
     if(v.mp<job.lastMP-0.01)job.mpDown++;if(v.mp>job.lastMP+0.01)job.mpUp++;job.lastMP=v.mp;
     job.maxAttack=Math.max(job.maxAttack,v.attack);job.maxSkill=Math.max(job.maxSkill,v.skill);
     if(v.attack>0)job.attackPositive++;if(v.skill>0)job.skillPositive++;
     if(Date.now()-job.start>=8000){
       playerSampling=null;playerSummary={samples:job.n,mpMin:Math.round(job.minMP*100)/100,mpMax:Math.round(job.maxMP*100)/100,mpDecreases:job.mpDown,mpIncreases:job.mpUp,attackPositive:job.attackPositive,firstSkillPositive:job.skillPositive,maxAttackSeconds:Math.round(job.maxAttack*100)/100,maxFirstSkillSeconds:Math.round(job.maxSkill*100)/100};
       ui.g('mpLimit').value=String(Math.round(playerSummary.mpMax));playerStatus='取樣完成，核對最大 MP 後可開啟功能';playerRecord('player sampling finished');
       if(playerReconnect?.stage==='sampling')finishPlayerReconnect();
       update();return;
     }
     job.timer=setTimeout(tick,150);
   }
   job.timer=setTimeout(tick,0);
 }
 // MP and first-skill cooldown only. Never change HP, game-wide time, other skills or rewards.
 // A new player requires a new unique scan, explicit visible confirmation and fresh natural samples.
 function playerRecEvent(event){if(playerReconnectEvents.length<60)playerReconnectEvents.push({event,time:new Date().toISOString()});}
 function cancelPlayerReconnect(reason){
   if(playerReconnectTimer!==null){clearTimeout(playerReconnectTimer);playerReconnectTimer=null;}
   if(playerReconnect){playerRecEvent('cancelled: '+reason);playerReconnect=null;playerReconnectStatus=reason;}
 }
 function beginPlayerReconnect(){
   const st=travelState();
   if(!ui?.g('autoRePlayer').checked||!ui.g('guest').checked||D.hidden||!st?.busy||!proof||(!manaMod&&!cdMod)||playerReconnect)return;
   playerReconnect={memory,global:proof.layout.goldData,stride:proof.layout.stride,started:Date.now(),idleSince:null,stage:'waiting',manaLimit:manaMod?.limit??null,cd:Boolean(cdMod)};
   playerReconnectStatus='已停用舊玩家功能，等待換圖';playerRecEvent('verified transition; previous modes retained');
   playerReconnectTimer=setTimeout(watchPlayerReconnect,150);
 }
 function playerReconnectValid(t){
   return Boolean(t&&playerReconnect===t&&ui?.g('autoRePlayer').checked&&ui.g('guest').checked&&!D.hidden&&memory===t.memory&&proof?.memory===memory&&proof.layout.goldData===t.global&&proof.layout.stride===t.stride&&builds().length===1&&builds()[0]==='14120d9a');
 }
 function watchPlayerReconnect(){
   playerReconnectTimer=null;
   const t=playerReconnect;if(!t)return;
   const st=travelState();
   if(D.hidden){stopPlayer('頁面進入背景，已安全取消重連',true);return;}
   if(!playerReconnectValid(t)||!st){stopPlayer('換圖重連安全驗證失敗，請手動定位',true);return;}
   if((t.stage==='waiting'&&Date.now()-t.started>30000)||(t.stage==='locating'&&Date.now()-t.started>75000)||(t.stage==='confirm'&&Date.now()-t.confirmStarted>180000)||(t.stage==='sampling'&&Date.now()-t.confirmStarted>210000)){stopPlayer('重連等待逾時，請手動定位',true);return;}
   if(t.stage==='waiting'){
     if(st.busy||phase().coverHidden===false)t.idleSince=null;
     else if(t.idleSince===null)t.idleSince=Date.now();
     else if(Date.now()-t.idleSince>=650){
       t.stage='locating';playerReconnectStatus='換圖完成，重新唯讀定位玩家';playerRecEvent('map idle; fresh locator started');
       findPlayer();if(!playerScan){stopPlayer('無法開始重新定位，請手動定位',true);return;}
     }
   }else if(st.busy||phase().coverHidden===false){stopPlayer('再次換圖，取消未完成的重連',true);return;}
   else if(t.stage==='confirm'){
     const c=playerCandidate;
     const v=c&&c.memory===memory&&c.buffer===currentBuffer()?playerRead(c.layout,c.buffer):null;
     if(!v||v.hp<=0){stopPlayer('新角色資料變更，請重新定位',true);return;}
     c.display={hp:v.hp,mp:Math.round(v.mp)};
     playerStatus='找到玩家：HP '+v.hp+'、MP 約 '+c.display.mp+'，請核對畫面';
     playerReconnectStatus='HP '+v.hp+'／MP 約 '+c.display.mp+'；與遊戲一致才按確認';
   }
   if(playerReconnect===t)playerReconnectTimer=setTimeout(watchPlayerReconnect,150);
   update();
 }
 function finishPlayerReconnect(){
   const t=playerReconnect;
   if(!playerReconnectValid(t)||travelState()?.busy!==false||!playerGuard()){stopPlayer('新角色驗證失敗，不重開功能',true);return;}
   if(playerReconnectTimer!==null){clearTimeout(playerReconnectTimer);playerReconnectTimer=null;}
   playerReconnect=null;
   let notes=[];
   // The old, explicitly confirmed cap cannot be increased, even if the new MP is higher.
   if(t.manaLimit!==null&&playerSummary?.mpDecreases>0&&t.manaLimit<=Math.ceil(playerSummary.mpMax)){
     ui.g('mpLimit').value=String(t.manaLimit);startMana();if(manaMod)notes.push('補魔');
   }
   if(t.cd&&playerSummary?.firstSkillPositive>0){startCD();if(cdMod)notes.push('首技能 CD');}
   const expected=Number(t.manaLimit!==null)+Number(t.cd);
   playerReconnectStatus=notes.length===expected?'已安全接回 '+notes.join('／'):'僅接回 '+(notes.join('／')||'無')+'；其餘缺少新取樣證據，需手動確認';
   playerRecEvent('fresh confirmation and sampling; mana '+Boolean(manaMod)+', first CD '+Boolean(cdMod));
 }
 function modRecord(event){if(modEvents.length<40)modEvents.push({event,time:new Date().toISOString()});}
 function stopPlayerMods(reason){
   if(manaMod||cdMod)modRecord('stopped: '+reason);
   manaMod=null;cdMod=null;
   if(modTimer!==null){clearTimeout(modTimer);modTimer=null;}
   modStatus=reason;
 }
 function playerGuard(){
   try{
     if(!playerReady()||!playerProof||playerSampling||playerScan||playerProof.memory!==memory||playerProof.buffer!==currentBuffer())return null;
     const p=playerProof,d=new DataView(p.buffer),v=playerRead(p.layout,p.buffer);
     if(!v||v.hp<=0)return null;
     // The verified, ordinary state flags must indicate a live, non-transitioning character.
     const g=proof.layout.goldData;
     for(const i of [-11,90]){
       const off=g+i*24;
       if(off<8||off+1>d.byteLength||d.getUint32(off-8,true)!==1||d.getUint8(off)!==0)return null;
     }
     return {d,p,v};
   }catch{return null;}
 }
 function manaLimit(){
   const v=Number(ui?.g('mpLimit').value||0);
   return Number.isInteger(v)&&v>=2&&v<=1000000&&playerSummary&&v<=Math.ceil(playerSummary.mpMax)+1?v:null;
 }
 function canMana(){return !manaMod&&Boolean(playerSummary?.mpDecreases>0&&playerGuard())&&manaLimit()!==null;}
 function canCD(){return !cdMod&&Boolean(playerSummary?.firstSkillPositive>0&&playerGuard());}
 function modTick(){
   modTimer=null;
   if(!manaMod&&!cdMod)return;
   const q=playerGuard();
   if(!q){beginPlayerReconnect();stopPlayerMods('玩家結構或場景已變更，停止補魔及 CD；請重新定位');playerProof=null;playerSummary=null;update();return;}
   try{
     if(manaMod&&q.v.mp<manaMod.limit-0.01){q.d.setFloat64(q.p.layout.mpData,manaMod.limit,true);if(q.d.getFloat64(q.p.layout.mpData,true)!==manaMod.limit)throw Error('MP readback');modCounts.manaWrites++;}
     if(cdMod&&q.v.skill>cdMod.limit){const off=q.p.layout.mpData+48;q.d.setFloat64(off,cdMod.limit,true);if(q.d.getFloat64(off,true)!==cdMod.limit)throw Error('CD readback');modCounts.firstSkillWrites++;}
   }catch{stopPlayerMods('寫入讀回失敗，停止並重新定位');playerProof=null;playerSummary=null;update();return;}
   modTimer=setTimeout(modTick,150);
 }
 function startMana(){
   if(!canMana()){modStatus='請先完成耗魔取樣，核對並填寫已觀察到的最大 MP';update();return;}
   manaMod={limit:manaLimit()};modStatus='補魔已啟用';modRecord('mana enabled after visible cap confirmation');
   if(modTimer===null)modTick();update();
 }
 function startCD(){
   if(!canCD()){modStatus='請先取樣並確認首技能計時器出現';update();return;}
   cdMod={limit:0.5};modStatus='首技能 CD 0.5 秒已啟用';modRecord('first skill cap enabled');
   if(modTimer===null)modTick();update();
 }
 function stopMana(){if(playerReconnect)stopPlayer('手動取消玩家換圖重連',true);if(manaMod){manaMod=null;modRecord('mana manually disabled');}if(!cdMod&&modTimer!==null){clearTimeout(modTimer);modTimer=null;}modStatus='補魔已關閉；保留當前 MP';update();}
 function stopCD(){if(playerReconnect)stopPlayer('手動取消玩家換圖重連',true);if(cdMod){cdMod=null;modRecord('first skill cap manually disabled');}if(!manaMod&&modTimer!==null){clearTimeout(modTimer);modTimer=null;}modStatus='首技能縮短已關閉；後續技能使用原生冷卻';update();}
 function update(){
   if(!ui)return;
   const now=phase();
   if(state==='armed'&&(now.nativeTelemetry||now.coverHidden===true))restore('startup already passed; original functions restored');
   const {g}=ui;
   const available=Boolean(memory)&&counts.matches===1&&state==='captured; original functions restored';
   const checked=g('guest').checked===true;
   const build=builds();
   const validBuild=build.length===1&&VERIFIED_BUILDS.has(build[0]);
   g('status').textContent=!available?(state==='armed'?'正在等待原生引擎':state.includes('already')?'啟動時機已錯過；請關閉分頁重新開啟':state):!validBuild?('版本未驗證：'+(build.join(',')||'未偵測')+'；暫停比對'):!checked?'請先確認訪客模式':(scanStatus+'｜容量 '+Math.round((bytes()||0)/1048576)+' MiB');
   const ready=available&&checked&&validBuild&&!D.hidden;
   g('first').disabled=!ready||!!scan||!!trial||!!damage||!!loot||!!autoScan;
   g('next').disabled=!ready||!!scan||!!trial||!!damage||!!loot||!!autoScan||!candidates;
   g('cancel').disabled=!scan&&!autoScan;
   g('reset').disabled=!!scan||!!trial||!!damage||!!loot||!!autoScan;
   g('autoStart').disabled=!ready||!!scan||!!trial||!!damage||!!loot||!!autoScan||!!playerScan||!!playerSampling;g('autoConfirm').disabled=!ready||!autoCandidate||!!autoScan||!!trial||!!damage||!!loot;g('autoStatus').textContent=autoStatus;g('autoStop').disabled=!autoScan;
   g('playerStart').disabled=!!playerReconnect||!playerReady()||!!playerScan||!!playerSampling||!!manaMod||!!cdMod;g('playerConfirm').disabled=!playerCandidate||!!playerScan||!!playerSampling;g('playerSample').disabled=!playerProof||!!playerScan||!!playerSampling||!!manaMod||!!cdMod;g('playerStop').disabled=!playerScan&&!playerSampling&&!playerReconnect;g('playerStatus').textContent=playerStatus;g('manaOn').disabled=!canMana();g('manaOff').disabled=!manaMod||!!playerReconnect;g('cdOn').disabled=!canCD();g('cdOff').disabled=!cdMod||!!playerReconnect;g('mpLimit').disabled=!!manaMod;g('modStatus').textContent=modStatus;g('playerReconnectStatus').textContent=playerReconnectStatus;
   g('reconnectBox').hidden=!playerReconnect;
   g('reconnectLive').textContent=playerReconnectStatus;
   g('reconnectConfirm').disabled=playerReconnect?.stage!=='confirm'||!playerCandidate||!playerReady();
   g('reconnectHint').textContent=playerReconnect?.stage==='confirm'?'暫停自動戰鬥，核對 HP／MP 後按下確認；接著恢復自動戰鬥約 8 秒。':playerReconnect?.stage==='sampling'?'正在取樣，請保持遊戲在前景並自然施放技能。':'等待換圖及定位，無需操作其他按鈕。';g('modLive').textContent='補魔 '+(manaMod?'ON':'OFF')+'／首技能 CD '+(cdMod?'0.5s':'OFF');
   g('lootOn').disabled=!lootReady();g('lootOff').disabled=!loot;g('lootStatus').textContent=lootStatus;
   g('damageOn').disabled=!damageReady();g('damageOff').disabled=!damage&&!reconnect;g('damageStatus').textContent=damageStatus;g('factor').disabled=!!damage||!!reconnect;g('reconnectStatus').textContent=reconnectStatus;
   g('trialOn').disabled=!trialReady();g('trialOff').disabled=!trial;g('trialStatus').textContent=trialStatus;g('toggle').textContent=playerReconnect?(playerReconnect.stage==='confirm'?'SG · 待確認 HP／MP':'SG · 重新連接中'):'SG · '+(trial?'無傷 ON ':'無傷 OFF ')+(damage?'×'+damage.factor:'')+(loot?' · 掉落 ON':'');
   g('result').textContent=TYPES.map(k=>k+': '+(candidates?count(candidates)[k]:'—')).join('  ');
   g('report').value=makeReport();
 }
 function builds(){return [...new Set([...D.querySelectorAll('script[src]')].map(n=>{try{const u=new URL(n.src);return u.origin===origin&&u.pathname==='/game.js'&&/^[a-f0-9]{1,16}$/i.test(u.searchParams.get('v')||'')?u.searchParams.get('v'):null;}catch{return null;}}).filter(Boolean))];}
 function makeReport(){
   return JSON.stringify({tool:'Local numeric check',version:VERSION,origin,scope:'guest only; local numeric comparisons and explicitly enabled session boolean bounded native damage multiplier and audited ordinary-drop flag; no raw memory or addresses, no save or network access',builds:builds(),verifiedBuilds:[...VERIFIED_BUILDS],injection,phase:phase(),orientation:own(W,'__turned')===true?'rotated':'native',state,counts:{...counts},restored:hooks.map(h=>({name:h.name,isOriginal:own(WA,h.name)===h.desc.value})),capturedBytes,currentBytes:bytes(),scanStatus,candidateCounts:count(candidates),comparisons:history,layoutMatches:previousLayouts.length,trialStatus,trialActive:Boolean(trial),sessionProofAvailable:Boolean(proof),autoStatus,autoEvents,playerStatus,playerEvents,playerSummary,playerReconnectStatus,playerReconnectEvents,playerReconnectPending:Boolean(playerReconnect),modStatus,modCounts,modEvents,manaActive:Boolean(manaMod),firstSkillCDActive:Boolean(cdMod),damageStatus,damageActive:Boolean(damage),damageEvents,reconnectStatus,reconnectEvents,reconnectPending:Boolean(reconnect),lootStatus,lootActive:Boolean(loot),lootEvents,trialEvents,lastTrialComparisons,events:reportEvents},null,2);
 }
 function inputValue(){
   const raw=ui.g('hp').value.trim();
   if(!/^\d{1,8}$/.test(raw))return null;
   const v=Number(raw);return Number.isInteger(v)&&v>=2&&v<=10000000?v:null;
 }
 function levelValue(){const v=Number(ui.g('level').value.trim());return Number.isInteger(v)&&v>=1&&v<=1000?v:null;}
 function cancel(reason,invalid=false){
   if(autoScan)autoAbort(reason);
   if(scan){clearTimeout(scan.timer);scan=null;}
   if(invalid)clearProof();
   scanStatus=reason;update();
 }
 function reset(){if(scan||trial||damage||loot||autoScan)return;clearProof();autoStatus='已清除定位';scanStatus='已清除比對';update();}
 function finish(job){
   if(scan!==job)return;
   scan=null;
   candidates=job.out;sessionBuffer=job.buffer;
   let layout;
   try{layout=checkLayouts(job);}catch{layout={matches:0,error:'layout check unavailable'};previousLayouts=[];}
   history.push({step:history.length+1,enteredGold:job.value,enteredLevel:job.level,counts:count(candidates),layout,durationMs:Date.now()-job.start,kind:job.mode});
   scanStatus='比對完成 '+history.length+' 次｜結構吻合 '+previousLayouts.length+' 組（唯讀）';
   update();
 }
 function add(job,k,i){if(job.out[k].length>=CAP)throw new Error('too many');job.out[k].push(i);}
 function chunk(job){
   if(scan!==job)return;
   if(D.hidden||!ui.g('guest').checked){cancel('頁面離開或訪客確認取消');return;}
   if(currentBuffer()!==job.buffer||job.buffer.byteLength!==job.size){cancel('記憶體容量變動，請重新初次比對',true);return;}
   if(Date.now()-job.start>45000){cancel('比對逾時，請重試');return;}
   const v=job.value;
   try{
     // Typed array views only; there is no snapshot, copying, or memory modification.
     const i32=new Int32Array(job.buffer), f32=new Float32Array(job.buffer), f64=new Float64Array(job.buffer);
     const test=(k,i)=>k==='i32'?i32[i]===v:k==='i64'?i32[i]===v&&i32[i+1]===0:k==='f32'?f32[i]===v:f64[i/2]===v;
     if(job.mode==='first'){
       const end=Math.min(job.pos+WORDS_PER_SLICE,i32.length);
       for(let i=job.pos;i<end;i++){
         if(i32[i]===v){add(job,'i32',i);if((i&1)===0&&i+1<i32.length&&i32[i+1]===0)add(job,'i64',i);}
         if(f32[i]===v)add(job,'f32',i);
         if((i&1)===0&&i/2<f64.length&&f64[i/2]===v)add(job,'f64',i);
       }
       job.pos=end;
       if(end===i32.length){finish(job);return;}
       scanStatus='初次比對 '+Math.floor(end/i32.length*100)+'%';
     }else{
       let budget=WORDS_PER_SLICE;
       while(job.typeIndex<TYPES.length&&budget>0){
         const k=TYPES[job.typeIndex],arr=job.input[k];
         while(job.pos<arr.length&&budget>0){
           const i=arr[job.pos++];budget--;
           if(test(k,i))add(job,k,i);
         }
         if(job.pos===arr.length){job.typeIndex++;job.pos=0;}
       }
       if(job.typeIndex===TYPES.length){finish(job);return;}
       scanStatus='縮小候選中';
     }
     ui.g('status').textContent=scanStatus;
     job.timer=setTimeout(()=>chunk(job),4);
   }catch(e){cancel(e?.message==='too many'?'候選過多，請換較大的金幣數值 後重試':'比對中斷，請重試');}
 }
 function start(mode){
   if(scan||trial||damage||loot||autoScan||playerScan||playerSampling||!ui?.g('guest').checked||D.hidden)return;
   if(!memory||counts.matches!==1||state!=='captured; original functions restored'){scanStatus='尚未連接原生記憶體';update();return;}
   const b=builds();if(b.length!==1||!VERIFIED_BUILDS.has(b[0])){scanStatus='遊戲版本不同，停止比對';update();return;}
   const v=inputValue(),level=levelValue(),buffer=currentBuffer();
   if(level===null){scanStatus='請輸入畫面上的角色等級';update();return;}
   if(v===null){scanStatus='請輸入畫面當前金幣（整數 2 至 10000000）';update();return;}
   if(!buffer||buffer.byteLength===0||buffer.byteLength>MAX_BYTES||buffer.byteLength%8!==0){scanStatus='記憶體超過安全比對上限或未就緒';update();return;}
   if(mode==='next'){
     if(!candidates||buffer!==sessionBuffer){cancel('候選已失效，請初次比對',true);return;}
     if(history.at(-1)?.enteredGold===v){scanStatus='請先讓金幣變成另一個數值';update();return;}
     if(history.length>=12){scanStatus='已達 12 次比對上限，請匯出結果';update();return;}
   }else{clearProof();}
   scan={mode,value:v,level,buffer,size:buffer.byteLength,pos:0,typeIndex:0,out:empty(),input:candidates,start:Date.now(),timer:null};
   scanStatus='準備比對，請保持金幣不變';update();
   const job=scan;job.timer=setTimeout(()=>chunk(job),0);
 }
 W.addEventListener('pagehide',()=>{stopPlayer('離開頁面',true);stopLoot('離開頁面');stopDamage('離開頁面');stopTrial('離開頁面');cancel('頁面離開',true);if(state==='armed')restore('page hidden; original functions restored');memory=null;},{once:true});
 function mount(){
   if(!D.body||D.getElementById('sg-check-018'))return;
   const host=D.createElement('div');host.id='sg-check-018';const s=host.attachShadow({mode:'closed'});
   s.innerHTML=`<style>:host{all:initial;position:fixed;z-index:2147483646;left:0;top:0;transform-origin:0 0;pointer-events:none;font:14px -apple-system,BlinkMacSystemFont,sans-serif;color:#eee}*{box-sizing:border-box}.dock{position:absolute;right:8px;top:8px;pointer-events:none}.dock>button,section{pointer-events:auto}.dock>button{touch-action:none;cursor:grab;-webkit-user-select:none;user-select:none}button,input,select{font:inherit;color:inherit;background:#242529;border:1px solid #51525a;border-radius:8px;padding:9px;touch-action:manipulation}button:disabled{opacity:.4}section{margin-top:6px;width:min(340px,calc(var(--sg-width,100vw) - 20px));padding:10px;background:#111215;border:1px solid #45464d;border-radius:12px;max-height:calc(var(--sg-height,100vh) - 60px);overflow:auto;overscroll-behavior:contain}p{font-size:12px;line-height:1.5}textarea{width:100%;height:80px;color:#eee;background:#191a1e;border:1px solid #444;border-radius:6px;padding:6px}input[type=number]{width:100%;margin:5px 0;font-size:16px}.buttons{display:flex;flex-wrap:wrap;gap:5px}[hidden]{display:none!important}</style><div class="dock" id="dock"><button id="toggle" title="點擊開關；按住拖曳">SG · 比對</button><section id="panel" hidden><b>SG 本機戰鬥測試 0.1.8</b><p>請輸入金幣和角色等級，初次比對後正常取得少量金幣，再縮小候選。拖曳上方 SG 按鈕可移動面板。勾選訪客後可自動定位。確認顯示的金幣及等級與遊戲相同，才會開啟功能；手動比對仍可使用。離開訪客前先關閉功能。</p><label><input id="guest" type="checkbox"> 我正在使用未登入的訪客模式</label><div id="reconnectBox" hidden style="padding:10px;margin:8px 0;background:#172e25;border:1px solid #5bb987;border-radius:10px"><b>換圖後重新連接</b><p id="reconnectLive"></p><p id="reconnectHint"></p><button id="reconnectConfirm" style="width:100%;background:#265e45;font-weight:bold">HP／MP 一致，確認並接回</button><button id="reconnectCancel" style="margin-top:6px;width:100%">取消重連</button></div><div class="buttons"><button id="autoStart">自動定位</button><button id="autoConfirm">畫面一致，確認</button><button id="autoStop">停止定位</button></div><p id="autoStatus"></p><details><summary>手動比對（備用）</summary><input id="hp" type="number" min="2" max="10000000" inputmode="numeric" placeholder="目前金幣"><input id="level" type="number" min="1" max="1000" inputmode="numeric" placeholder="角色等級"><div class="buttons"><button id="first">初次比對</button><button id="next">縮小候選</button><button id="cancel">停止</button><button id="reset">重設</button></div></details><p id="status"></p><p id="result"></p><div class="buttons"><button id="trialOn">開啟無傷</button><button id="trialOff">立即關閉</button></div><p id="trialStatus"></p><div class="buttons"><select id="factor"><option value="10">傷害 ×10</option><option value="100">傷害 ×100</option><option value="1000">傷害 ×1000（上限1000）</option></select><button id="damageOn">開啟倍率</button><button id="damageOff">關閉倍率</button></div><p id="damageStatus"></p><label><input id="autoReDamage" type="checkbox"> 換圖後自動接回傷害（驗證通過才開啟）</label><p id="reconnectStatus"></p><div class="buttons"><button id="lootOn">一般裝備高掉落</button><button id="lootOff">關閉高掉落</button></div><p id="lootStatus"></p><p>原生一般裝備機率 ×100；不加點數、商城品或材料數量。</p><details id="playerDetails"><summary>玩家戰鬥資料診斷（唯讀）</summary><div class="buttons"><button id="playerStart">自動定位玩家</button><button id="playerConfirm">HP／MP 吻合</button><button id="playerSample">取樣 8 秒</button><button id="playerStop">停止</button></div><p id="playerStatus"></p></details><div><b>玩家魔力與首技能 CD</b><p>先完成玩家定位與取樣。核對下方補魔上限不超過目前最大 MP。</p><input id="mpLimit" type="number" min="2" max="1000000" inputmode="numeric" placeholder="核對最大 MP"><div class="buttons"><button id="manaOn">開啟補魔</button><button id="manaOff">關閉補魔</button><button id="cdOn">首技能 CD 0.5 秒</button><button id="cdOff">恢復原生 CD</button></div><p id="modLive"></p><p id="modStatus"></p><label><input id="autoRePlayer" type="checkbox"> 換圖後重新定位補魔／首技能 CD（需核對 HP／MP 一次）</label><p id="playerReconnectStatus"></p></div><div class="buttons"><button id="refresh">檢查連接</button><button id="export">匯出 TXT</button></div><textarea id="report" readonly aria-label="診斷報告"></textarea></section></div>`;
   const g=k=>s.getElementById(k);ui={g};
   const dock=g('dock'),handle=g('toggle');
   let logicalW=0,logicalH=0,screenW=0,turned=false,position=null,drag=null,suppressClick=false;
   const clamp=(n,min,max)=>Math.min(Math.max(n,min),Math.max(min,max));
   function place(){
     const dw=dock.offsetWidth||100,dh=dock.offsetHeight||36;
     const maxX=Math.max(0,logicalW-dw-6),maxY=Math.max(0,logicalH-dh-6);
     const p=position||{x:maxX,y:8};
     p.x=clamp(p.x,4,maxX);p.y=clamp(p.y,4,maxY);
     dock.style.left=p.x+'px';dock.style.top=p.y+'px';dock.style.right='auto';
     if(position)position=p;
   }
   function layout(){
     const w=W.innerWidth||D.documentElement?.clientWidth||0,h=W.innerHeight||D.documentElement?.clientHeight||0;
     turned=own(W,'__turned')===true;screenW=w;
     logicalW=turned?h:w;logicalH=turned?w:h;
     host.style.width=logicalW+'px';host.style.height=logicalH+'px';
     host.style.transform=turned?'translateX('+w+'px) rotate(90deg)':'none';
     host.style.setProperty('--sg-width',logicalW+'px');host.style.setProperty('--sg-height',logicalH+'px');
     place();
   }
   function point(e){return turned?{x:e.clientY,y:screenW-e.clientX}:{x:e.clientX,y:e.clientY};}
   handle.addEventListener('pointerdown',e=>{
     if(e.isPrimary===false||e.button!==0||drag)return;
     const p=point(e);
     drag={id:e.pointerId,start:p,x:parseFloat(dock.style.left)||0,y:parseFloat(dock.style.top)||0,moved:false};
     try{handle.setPointerCapture(e.pointerId);}catch{}
   });
   W.addEventListener('pointermove',e=>{
     if(!drag||e.pointerId!==drag.id)return;
     const p=point(e),dx=p.x-drag.start.x,dy=p.y-drag.start.y;
     if(!drag.moved&&Math.hypot(dx,dy)<6)return;
     drag.moved=true;position={x:drag.x+dx,y:drag.y+dy};place();
     if(e.cancelable)e.preventDefault();
   },{passive:false});
   function endDrag(e){
     if(!drag||e.pointerId!==drag.id)return;
     if(drag.moved){suppressClick=true;setTimeout(()=>{suppressClick=false;},400);}
     drag=null;
     try{handle.releasePointerCapture(e.pointerId);}catch{}
   }
   W.addEventListener('pointerup',endDrag,{passive:true});
   W.addEventListener('pointercancel',endDrag,{passive:true});
   W.addEventListener('resize',layout,{passive:true});
   W.addEventListener('orientationchange',()=>setTimeout(layout,150),{passive:true});
   layout();
   handle.onclick=()=>{if(suppressClick){suppressClick=false;return;}g('panel').hidden=!g('panel').hidden;layout();update();};
   g('guest').onchange=()=>{if(!g('guest').checked){stopPlayer('訪客確認取消',true);stopLoot('訪客確認取消');stopDamage('訪客確認取消');stopTrial('訪客確認取消');cancel('未確認訪客模式',true);}else update();};
   g('autoStart').onclick=startAuto;g('autoConfirm').onclick=confirmAuto;g('autoStop').onclick=()=>autoAbort('手動停止定位');
   g('first').onclick=()=>start('first');g('next').onclick=()=>start('next');
   g('cancel').onclick=()=>cancel('已停止');g('reset').onclick=reset;
   g('trialOn').onclick=startTrial;g('trialOff').onclick=()=>stopTrial('手動關閉');
   g('damageOn').onclick=startDamage;g('damageOff').onclick=()=>stopDamage('手動關閉');
   g('autoReDamage').onchange=()=>{if(!g('autoReDamage').checked)stopReconnect('未開啟換圖重連');else{reconnectStatus='已允許安全換圖重連';ensureTravelWatch();}update();};
   g('lootOn').onclick=startLoot;g('lootOff').onclick=()=>stopLoot('手動關閉');
   g('playerStart').onclick=findPlayer;g('playerConfirm').onclick=confirmPlayer;g('playerSample').onclick=samplePlayer;g('playerStop').onclick=()=>stopPlayer('手動停止');
   g('reconnectConfirm').onclick=()=>{if(playerReconnect?.stage==='confirm')confirmPlayer();};
   g('reconnectCancel').onclick=()=>{if(playerReconnect)stopPlayer('手動取消玩家換圖重連',true);};
   g('autoRePlayer').onchange=()=>{if(!g('autoRePlayer').checked&&playerReconnect)stopPlayer('已取消玩家自動重連',true);playerReconnectStatus=g('autoRePlayer').checked?'已允許安全玩家重連':'未開啟玩家換圖重連';update();};
   g('mpLimit').oninput=update;g('manaOn').onclick=startMana;g('manaOff').onclick=stopMana;g('cdOn').onclick=startCD;g('cdOff').onclick=stopCD;
   g('refresh').onclick=update;
   g('export').onclick=()=>{update();const u=URL.createObjectURL(new Blob([makeReport()],{type:'text/plain;charset=utf-8'}));const a=D.createElement('a');a.href=u;a.download='local-check-18-report.txt';a.style.display='none';D.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),30000);};
   D.body.append(host);update();
 }
 if(D.body)mount();else D.addEventListener('DOMContentLoaded',mount,{once:true});
})();
