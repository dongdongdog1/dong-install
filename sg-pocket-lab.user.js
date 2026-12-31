// ==UserScript==
// @name         SG Pocket Lab
// @namespace    sg-local-diagnostics
// @version      0.6.1
// @description  獨立玩家定位、即時數值與 TXT 診斷
// @match        https://summon-gorge.github.io/*
// @run-at       document-start
// @grant        none
// @noframes
// ==/UserScript==
(() => {
 'use strict';
 const W=window, D=document, origin='https://summon-gorge.github.io', VERSION='0.6.1';
 if(W.top!==W.self || location.origin!==origin) return;
 const marker=Symbol.for('sg.startup.observer.019');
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

 // This version has no game-memory setters, save, network, storage or game actions.
 const KNOWN_BUILDS=new Set(['c2b7a6e9','bdee0d39','fe6cd1a9']);
 const scanBuild=id=>/^[a-f0-9]{1,16}$/i.test(id||'');
 function nextStep(){
   if(!memory)return '尚未連上遊戲，請重新整理';
   if(builds().length!==1)return '無法辨識單一版本';
   if(!ui?.g('guest').checked)return '請先勾選唯讀觀察';
   if(autoScan || playerScan || playerSampling)return '處理中';
   if(playerCandidate)return '核對 HP 與 MP';
   if(!playerProof)return ui.g('listen').checked?'等待遊戲載入或自動重試':'按自動定位玩家';
   return ui.g('listen').checked?'自動記錄中，可收起面板':'自動記錄已暫停';
 }
 const scanStats={};
 const MAX_BYTES=256*1024*1024, WORDS_PER_SLICE=131072;
 let proof=null,ui=null,autoScan=null,autoCandidate=null,autoStatus='尚未定位',autoEvents=[];
 let playerScan=null,playerCandidate=null,playerProof=null,playerSampling=null,playerStatus='尚未定位玩家',playerEvents=[],playerSummary=null;
 const currentBuffer=()=>{try{return memory?.buffer??null;}catch{return null;}};
 function clearProof(){proof=null;autoCandidate=null;playerCandidate=null;playerProof=null;playerSummary=null;}
 function readAllowed(){return Boolean(ui?.g('guest').checked&&!D.hidden&&memory&&state==='captured; original functions restored'&&builds().length===1&&scanBuild(builds()[0]));}
 function readShape(layout,buffer){
   if(!layout||layout.stride!==24||!buffer||!scanBuild(builds()[0])||builds().length!==1)return {ok:false,reason:'build or buffer'};
   const d=new DataView(buffer),goldData=layout.goldData,stride=layout.stride;
   const tag=i=>goldData-8+i*stride,field=i=>goldData+i*stride;
   if(tag(-10)<0||field(126)+8>d.byteLength)return {ok:false,reason:'bounds'};
   const tags=[[-10,2],[-9,2],[-8,2],[-7,2],[-6,27],[-5,2],[-4,27],[-3,4],[-2,3],[0,2],[1,28],[2,27],[3,27],[4,27],[118,1],[119,2],[120,2],[121,1],[122,1],[123,1],[124,1],[125,4],[126,27]];
   if(!tags.every(([i,t])=>d.getUint32(tag(i),true)===t))return {ok:false,reason:'structure tags'};
   // Progress is expected to change while playing; compare exact values only on first activation.
   const gold=d.getBigInt64(field(0),true),level=d.getBigInt64(field(-10),true);
   if(gold<0n||gold>1000000000000n||level<1n||level>1000n)return {ok:false,reason:'progress range'};
   return {ok:true,d};
 }
 function travelState(){
   try{
     if(!proof||!memory||proof.memory!==memory)return null;
     const buffer=currentBuffer(),q=readShape(proof.layout,buffer);
     if(!q.ok)return null;
     const d=q.d,g=proof.layout.goldData,flags=[-11,90].map(i=>{const off=g+i*24;if(off<8||off+1>d.byteLength||d.getUint32(off-8,true)!==1)throw Error('travel type');return d.getUint8(off);});
     if(flags.some(f=>f!==0&&f!==1))return null;
     return {busy:flags.some(f=>f===1),buffer};
   }catch{return null;}
 }
 function autoRecord(event,detail={}){if(autoEvents.length<32)autoEvents.push({event,...detail,time:new Date().toISOString()});}
 function autoValues(layout,buffer){
   const q=readShape(layout,buffer);
   if(!q.ok)return null;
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
   if(!readAllowed()||currentBuffer()!==job.buffer||Date.now()-job.start>45000){autoAbort('定位中斷：頁面或記憶體變更／逾時');return;}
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
       if(job.matches.length>1){autoAbort('找到多組，未自動選擇');return;}
     }
     job.pos=limit;
     if(job.pos<job.end){
       autoStatus='自動定位 '+Math.floor(job.pos/job.end*100)+'%';
       ui.g('autoStatus').textContent=autoStatus;
       job.timer=setTimeout(()=>autoChunk(job),4);return;
     }
     if(job.matches.length!==1){autoAbort('沒有找到完整吻合的資料組');return;}
     job.timer=setTimeout(()=>{
       if(autoScan!==job)return;
       if(!readAllowed()||currentBuffer()!==job.buffer){autoAbort('第二次驗證中斷');return;}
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
   if(autoScan||playerScan||playerSampling||!readAllowed())return;
   const b=builds(),buffer=currentBuffer();
   if(b.length!==1||!scanBuild(b[0])||!buffer||buffer.byteLength===0||buffer.byteLength>MAX_BYTES||buffer.byteLength%8!==0){autoAbort('版本或記憶體未符合定位條件');return;}
   clearProof();autoStatus='開始自動定位（唯讀）';
   autoScan={buffer,pos:60,end:buffer.byteLength/4-762,matches:[],start:Date.now(),timer:null};
   const job=autoScan;update();job.timer=setTimeout(()=>autoChunk(job),0);
 }
 function confirmAuto(){
   const c=autoCandidate;
   if(!c||autoScan||!readAllowed())return;
   if(c.memory!==memory||c.buffer!==currentBuffer()){autoAbort('記憶體已更新，請重新定位');return;}
   const v=autoValues(c.layout,c.buffer);
   if(!v){autoAbort('資料組再次驗證失敗');return;}
   if(v.gold!==c.values.gold||v.level!==c.values.level){
     c.values=v;autoStatus='數值剛變動：金幣 '+v.gold+'、Lv '+v.level+'，請再次核對';update();return;
   }
   proof={layout:c.layout,memory:c.memory};
   autoCandidate=null;autoStatus='畫面核對成功，已讀取本次角色的可見數值';
   autoRecord('user confirmed visible gold and level',{matches:1,level:v.level,gold:v.gold});
   update();
 }
 const PLAYER_TAGS=[[-4,1],[-3,2],[-2,3],[-1,2],[0,3],[1,3],[2,3],[3,3],[4,1],[5,27],[6,2],[7,1],[8,2],[9,2],[10,3],[11,1],[12,27],[13,3],[14,2],[15,3],[16,27],[17,27],[18,3],[19,3],[20,2],[21,2],[22,28],[23,27],[24,2],[25,2],[26,2],[27,3],[28,2],[29,3],[30,3],[31,2],[32,3],[33,3],[34,1],[35,3],[36,3],[37,3],[38,3]];
 function playerRecord(event,detail={}){if(playerEvents.length<30)playerEvents.push({event,...detail,time:new Date().toISOString()});}
 function playerRead(layout,buffer){
   if(!layout||!buffer||builds().length!==1||!scanBuild(builds()[0]))return null;
   const d=new DataView(buffer),tag=i=>layout.mpData-8+i*24,field=i=>layout.mpData+i*24;
   if(tag(-4)<0||field(38)+8>d.byteLength)return null;
   if(!PLAYER_TAGS.every(([i,t])=>d.getUint32(tag(i),true)===t))return null;
   const hp=Number(d.getBigInt64(field(-1),true)),mp=d.getFloat64(field(0),true),attack=d.getFloat64(field(1),true),skill=d.getFloat64(field(2),true);
   if(!Number.isSafeInteger(hp)||hp<0||hp>100000000||![mp,attack,skill].every(Number.isFinite)||mp<0||mp>100000000||attack<0||attack>3600||skill<0||skill>3600)return null;
   const facing=Number(d.getBigInt64(field(-3),true));
   if(![-1,0,1].includes(facing))return null;
   return {hp,mp,attack,skill};
 }
 function playerReady(){return Boolean(readAllowed()&&!autoScan);}
 function stopPlayer(reason,clear=false){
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
       scanStats.player.prefix++;
       const layout={mpData:i*4+8},data=playerRead(layout,job.buffer);
       if(!data)continue;
       scanStats.player.full++;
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
       playerScan=null;
       if(ui.g('listen').checked){
         playerProof={build:builds()[0],layout,memory,buffer:job.buffer};
         playerStatus='唯一候選通過兩次檢查，已自動連接';
         playerRecord('auto verified unique candidate',{elapsedMs:Date.now()-job.start,matches:1});
         update();return;
       }
       playerCandidate={layout,buffer:job.buffer,memory,display:{hp:data.hp,mp:Math.round(data.mp)}};
       playerStatus='找到玩家：HP '+data.hp+'、MP 約 '+Math.round(data.mp)+'，請核對畫面';playerRecord('unique player structure reverified',{elapsedMs:Date.now()-job.start,matches:1});update();
     },250);
   }catch{stopPlayer('玩家定位中斷',true);}
 }
 function findPlayer(){
   if(!playerReady()||playerScan||playerSampling)return;
   const buffer=currentBuffer();if(!buffer||buffer.byteLength>MAX_BYTES||buffer.byteLength%8!==0){stopPlayer('記憶體超出定位條件',true);return;}
   playerCandidate=null;playerProof=null;playerSummary=null;
   scanStats.player={prefix:0,full:0};
   playerScan={buffer,pos:24,end:buffer.byteLength/4-232,matches:[],start:Date.now(),timer:null};playerStatus='開始唯讀定位玩家';update();
   const job=playerScan;job.timer=setTimeout(()=>playerChunk(job),0);
 }
 function confirmPlayer(){
   const c=playerCandidate;if(!c||!playerReady()||playerScan||playerSampling)return;
   const v=c.memory===memory&&c.buffer===currentBuffer()?playerRead(c.layout,c.buffer):null;
   if(!v){stopPlayer('玩家資料已變更，請重新定位',true);return;}
   const mp=Math.round(v.mp);
   if(c.display.hp!==v.hp||c.display.mp!==mp){c.display={hp:v.hp,mp};playerStatus='數值更新：HP '+v.hp+'、MP 約 '+mp+'，請再次核對';update();return;}
   playerProof={build:builds()[0],layout:c.layout,memory:c.memory,buffer:c.buffer};playerCandidate=null;playerStatus='玩家已核對，可正常遊玩';playerRecord('user confirmed visible player values',{hp:v.hp,mp});update();
 }
 const sessions=[];
 function summarize(rows){
   const groups=new Map();
   for(const row of rows){
     const event=row.trace.filter(x=>x.mpDrop>0.01);
     const key=JSON.stringify([row.build,row.role,row.summary.target]);
     if(!groups.has(key))groups.set(key,{build:row.build,role:row.role,target:row.summary.target,count:0,manual:[],gaps:[]});
     const g=groups.get(key);g.count++;
     if(row.secondsFromFirstMPDrop!=null && event.length===1)g.manual.push(row.secondsFromFirstMPDrop);
     for(let i=1;i<event.length;i++)g.gaps.push((event[i].ms-event[i-1].ms)/1000);
   }
   function median(a){
     if(!a.length)return null;
     const b=[...a].sort((x,y)=>x-y),m=Math.floor(b.length/2);
     return +((b[m]+b[b.length-1-m])/2).toFixed(3);
   }
   return [...groups.values()].map(g=>({...g,manualMedian:median(g.manual),gapMedian:median(g.gaps)}));
 }
 function samplePlayer(){
   if(!playerReady()||!playerProof||playerSampling||playerScan)return;
   const p=playerProof;if(p.memory!==memory||p.buffer!==currentBuffer()){stopPlayer('玩家資料已變更，請重新定位',true);return;}
   const start=playerRead(p.layout,p.buffer);if(!start){stopPlayer('玩家資料無法再驗證',true);return;}
   const job={p,start:Date.now(),timer:null,n:0,minMP:start.mp,maxMP:start.mp,lastMP:start.mp,mpDown:0,mpUp:0,maxAttack:0,maxSkill:0,attackPositive:0,skillPositive:0};
   job.role=ui.g('role').value.trim()||'未填職業';
   job.target=ui.g('target').value;
   if(job.target==='其他技能')job.target=ui.g('custom').value.trim()||job.target;
   job.trace=[];job.marked=null;job.lastTimer=start.skill;job.paired=false;
   playerSummary=null;
   playerSampling=job;playerStatus='取樣中，請只施放一次「'+job.target+'」';update();
   function tick(){
     if(playerSampling!==job)return;
     const v=currentPlayer();
     if(!v){stopPlayer('取樣中斷，檢查角色中',false);return;}
     const ms=Date.now()-job.start;
     const drop=job.lastMP-v.mp;
     if(drop>0.01 && v.skill>job.lastTimer+0.05 && job.lastTimer<=0.05)job.paired=true;
     job.lastTimer=v.skill;
     job.trace.push({ms,mp:+v.mp.toFixed(2),mpDrop:+Math.max(0,drop).toFixed(2),observedTimer:+v.skill.toFixed(2)});
     ui.g('playerStatus').textContent=job.target+' · 剩 '+Math.max(0,Math.ceil((15000-ms)/1000))+' 秒｜只施放一次';
     if(drop>0.01)ui.g('mark').disabled=job.marked!==null;
     job.n++;job.minMP=Math.min(job.minMP,v.mp);job.maxMP=Math.max(job.maxMP,v.mp);
     if(v.mp<job.lastMP-0.01)job.mpDown++;if(v.mp>job.lastMP+0.01)job.mpUp++;job.lastMP=v.mp;
     job.maxAttack=Math.max(job.maxAttack,v.attack);job.maxSkill=Math.max(job.maxSkill,v.skill);
     if(v.attack>0)job.attackPositive++;if(v.skill>0)job.skillPositive++;
     if(Date.now()-job.start>=15000){
       playerSampling=null;playerSummary={target:job.target,paired:job.paired,samples:job.n,mpMin:Math.round(job.minMP*100)/100,mpMax:Math.round(job.maxMP*100)/100,mpDecreases:job.mpDown,mpIncreases:job.mpUp,attackPositive:job.attackPositive,candidatePositive:job.skillPositive,maxAttackSeconds:Math.round(job.maxAttack*100)/100,maxCandidateSeconds:Math.round(job.maxSkill*100)/100};
       const first=job.trace.find(x=>x.mpDrop>0.01);
       const interval=first && job.marked>first.ms?(job.marked-first.ms)/1000:null;
       sessions.push({role:job.role,source:'manual label',mpEvents:job.trace.filter(x=>x.mpDrop>0.01).map(x=>({ms:x.ms,netDrop:x.mpDrop})),build:p.build,startedAt:new Date(job.start).toISOString(),summary:playerSummary,manualReadyMs:job.marked,secondsFromFirstMPDrop:interval,trace:job.trace});
       if(sessions.length>20)sessions.shift();
       playerStatus=job.target+' · '+(interval?'首次扣魔至手動標記約 '+interval.toFixed(2)+' 秒':first?'有扣魔，未取得完整手動計時':'未偵測扣魔');playerRecord('player sampling finished');
       update();return;
     }
     job.timer=setTimeout(tick,150);
   }
   job.timer=setTimeout(tick,0);
 }
 function builds(){return [...new Set([...D.querySelectorAll('script[src]')].map(n=>{try{const u=new URL(n.src);return u.origin===origin&&u.pathname==='/game.js'&&/^[a-f0-9]{1,16}$/i.test(u.searchParams.get('v')||'')?u.searchParams.get('v'):null;}catch{return null;}}).filter(Boolean))];}

 function currentPlayer(){
   const p=playerProof;
   if(!p||!readAllowed()||p.build!==builds()[0]||p.memory!==memory||p.buffer!==currentBuffer())return null;
   return playerRead(p.layout,p.buffer);
 }
 const automatic={events:[],dropped:0,periodMs:100};
 let prev=null,run=null,series=0;
 function logObservation(item){
   automatic.events.push({...item,series,build:playerProof.build,at:new Date().toISOString()});
   if(automatic.events.length>300){automatic.events.shift();automatic.dropped++;}
 }
 function resetObservation(){
   if(run)run.status='interrupted';
   run=null;prev=null;
 }
 function observeLive(v){
   const now=performance.now();
   if(!v||!ui.g('listen').checked){resetObservation();return;}
   if(!prev||prev.owner!==playerProof||now-prev.time>400){
     resetObservation();series++;
   }else{
     const gap=Math.round(now-prev.time);
     const delta=prev.mp-v.mp;
     if(delta>0.01)logObservation({kind:'mpDrop',net:+delta.toFixed(2),gapMs:gap});
     if(run){
       run.maxGapMs=Math.max(run.maxGapMs,gap);
       if(v.skill===0){
         run.status='complete';run.durationMs=Math.round(now-run.startMs);
         run.finishedAt=new Date().toISOString();run=null;
       }else if(v.skill>prev.skill+0.01){
         run.status='restarted';run=null;
       }
     }
     if(prev.skill===0&&v.skill>0){
       logObservation({kind:'timer',status:'running',skill:'未辨識',startMs:Math.round(now),firstValue:v.skill,maxGapMs:gap});
       run=automatic.events.at(-1);
     }
   }
   prev={owner:playerProof,mp:v.mp,skill:v.skill,time:now};
 }
 function makeReport(){return JSON.stringify({tool:'SG Pocket Lab',version:VERSION,origin,scope:'read-only',automatic,statistics:summarize(sessions),builds:builds(),sessions,scanStats,live:currentPlayer(),oldBuilds:[...KNOWN_BUILDS],nextStep:nextStep(),injection,phase:phase(),state,counts:{...counts},restored:hooks.map(h=>({name:h.name,isOriginal:own(WA,h.name)===h.desc.value})),capturedBytes,currentBytes:bytes(),autoStatus,autoEvents,playerStatus,playerEvents,playerSummary,events:reportEvents},null,2);}
 function update(){
   if(!ui)return;
   const now=phase();
   if(state==='armed'&&(now.nativeTelemetry||now.coverHidden===true))restore('startup already passed; original functions restored');
   const g=ui.g,build=builds(),valid=build.length===1&&scanBuild(build[0]);
   g('status').textContent=!valid?'版本未確認：'+(build.join(',')||'未偵測')+'；停止定位':state!=='captured; original functions restored'?state:'版本 '+build[0]+'｜唯讀版｜'+Math.round((bytes()||0)/1048576)+' MiB';
   g('step').textContent='下一步｜'+nextStep();
   if(valid&&!KNOWN_BUILDS.has(build[0]))g('status').textContent+='（新版本，尚待核對）';
   g('autoStart').disabled=!readAllowed()||!!autoScan||!!playerScan||!!playerSampling;g('autoConfirm').disabled=!readAllowed()||!autoCandidate||!!autoScan;g('autoStop').disabled=!autoScan;
   g('autoStatus').textContent=autoStatus;g('playerStart').disabled=!playerReady()||!!playerScan||!!playerSampling;g('playerConfirm').disabled=!playerReady()||!playerCandidate||!!playerScan||!!playerSampling;g('playerSample').disabled=!playerReady()||!playerProof||!!playerScan||!!playerSampling;g('playerStop').disabled=!playerScan&&!playerSampling;g('playerStatus').textContent=playerStatus;
   g('summary').textContent=playerSummary?playerSummary.target+'｜MP 下降 '+playerSummary.mpDecreases+' 次｜已存 '+sessions.length+' 組':'';
   g('target').disabled=!!playerSampling;
   g('mark').disabled=!playerSampling||playerSampling.marked!==null||!playerSampling.mpDown;
   g('role').disabled=g('custom').disabled=!!playerSampling;
   g('custom').hidden=g('target').value!=='其他技能';
   g('export').disabled=!!playerSampling;
   g('stats').textContent=summarize(sessions).map(x=>x.target+' · '+x.role+' · '+x.build+'（'+x.count+' 組）\n手動中位 '+(x.manualMedian??'—')+' 秒（'+x.manual.length+'）｜扣魔間隔中位 '+(x.gapMedian??'—')+' 秒').join('\n')||'完成取樣後顯示統計';
   g('report').value=makeReport();
 }
 function clearAll(reason){stopPlayer(reason,true);autoAbort(reason);clearProof();autoStatus=reason;update();}
 W.addEventListener('pagehide',()=>{clearAll('離開頁面');if(state==='armed')restore('page hidden; original functions restored');memory=null;},{once:true});
 function mount(){
   if(!D.body||D.getElementById('sg-check-019'))return;
   const host=D.createElement('div');host.id='sg-check-019';const s=host.attachShadow({mode:'closed'});
   s.innerHTML=`<style>:host{all:initial;position:fixed;z-index:2147483646;left:0;top:0;transform-origin:0 0;pointer-events:none;font:14px -apple-system,BlinkMacSystemFont,sans-serif;color:#eee}*{box-sizing:border-box}.dock{position:absolute;right:8px;top:8px;pointer-events:none}.dock>button,section{pointer-events:auto}.dock>button{touch-action:none;cursor:grab;-webkit-user-select:none;user-select:none}button,input,select{font:inherit;color:inherit;background:#242529;border:1px solid #51525a;border-radius:8px;padding:9px;touch-action:manipulation}button:disabled{opacity:.4}section{margin-top:6px;width:min(340px,calc(var(--sg-width,100vw) - 20px));padding:10px;background:#111215;border:1px solid #45464d;border-radius:12px;max-height:calc(var(--sg-height,100vh) - 60px);overflow:auto;overscroll-behavior:contain}p{font-size:12px;line-height:1.5}textarea{width:100%;height:80px;color:#eee;background:#191a1e;border:1px solid #444;border-radius:6px;padding:6px}input[type=number]{width:100%;margin:5px 0;font-size:16px}.buttons{display:flex;flex-wrap:wrap;gap:5px}[hidden]{display:none!important}section{padding:12px;background:#101824;max-height:calc(var(--sg-height,100vh) - 68px)}
button,summary{min-height:40px}summary{padding:10px 0;color:#a9c4da}
#live{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:10px 0;font-variant-numeric:tabular-nums}
#live span{padding:8px;background:#1c293b;border-radius:8px}
#hp{color:#ffadb6}#mp{color:#89d5ff}
#playerStart,#applyMod,#export{background:#87ead2;color:#10202a;font-weight:bold}
#step{display:block;color:#87ead2;margin:8px 0;font-size:13px}
p{margin:7px 0;font-size:13px}input[type=checkbox]{width:19px;height:19px;vertical-align:middle}
#halt{color:#ffadb6}#status{color:#b8cadb}
#stats{white-space:pre-line;overflow-wrap:anywhere;color:#a5f3e1}input:not([type=checkbox]),select{font-size:16px;max-width:100%}#mark:enabled{color:#111;background:#ffd589}button{min-height:44px}#panel{padding-bottom:18px}</style><div class="dock" id="dock"><button id="toggle" title="點擊開關；按住拖曳">SG · Lab</button><section id="panel" hidden><b>SG Pocket Lab 0.6.1</b><p>保留最近 300 筆自動事件、20 組手動取樣。重新整理前請匯出。</p><label><input id="guest" type="checkbox" checked> 啟用唯讀觀察</label><p id="status"></p><div id="live"><span id="hp">HP —</span><span id="mp">MP —</span><span id="atk">普攻 —</span><span id="skill">計時 —</span></div><b id="step"></b><div class="buttons"><button id="playerStart">自動定位玩家</button><button id="playerConfirm">HP／MP 吻合</button></div><p><label><input id="listen" type="checkbox" checked> 自動定位與記錄</label></p><p id="pulse">等待玩家定位</p><button id="quick">匯出 TXT</button><details><summary>選用 · 手動標記技能</summary><p><input id="role" maxlength="24" placeholder="職業／元素（選填）"></p><p>取樣技能 <select id="target"><option>水爆術</option><option>怒濤連爆</option><option>藍色隕石</option><option>海神祝福</option><option>生命之泉</option><option>潮湧術</option><option>普攻對照</option><option>靜止對照</option><option>其他技能</option></select><input id="custom" maxlength="24" placeholder="技能名稱"></p>
<p>手動選擇僅作紀錄。關閉自動戰鬥，取樣時只放一次，圖示亮起再按「已冷卻」。扣魔後才可標記。</p>
<div class="buttons"><button id="mark">已冷卻</button><button id="playerSample">開始取樣 15 秒</button><button id="playerStop">停止</button></div></details><p id="playerStatus"></p><p id="summary"></p><details open><summary>技能統計 · 僅單次扣魔納入手動中位數</summary><p id="stats"></p><p>扣魔間隔包含等待時間，不代表技能冷卻。</p></details><div class="buttons"><button id="refresh">檢查連接</button><button id="reset">清除定位</button><button id="export">匯出 TXT</button></div><details><summary>選用診斷 · 金幣與等級</summary><div class="buttons"><button id="autoStart">自動定位角色</button><button id="autoConfirm">金幣／等級吻合</button><button id="autoStop">停止定位</button></div><p id="autoStatus"></p></details><details><summary>查看報告</summary><textarea id="report" readonly aria-label="診斷報告"></textarea></details></section></div>`;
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

   g('guest').onchange=()=>{if(!g('guest').checked)clearAll('取消觀察確認');else update();};
   g('autoStart').onclick=startAuto;g('autoConfirm').onclick=confirmAuto;g('autoStop').onclick=()=>autoAbort('手動停止定位');
   g('playerStart').onclick=findPlayer;g('playerConfirm').onclick=confirmPlayer;g('target').onchange=update;
   g('mark').onclick=()=>{
     const j=playerSampling;
     if(!j||j.marked!==null)return;
     j.marked=Date.now()-j.start;g('mark').disabled=true;
   };
   g('playerSample').onclick=samplePlayer;g('playerStop').onclick=()=>stopPlayer('手動取消',!!playerScan);
   g('reset').onclick=()=>{g('listen').checked=false;resetObservation();clearAll('已停止自動定位');};
   g('refresh').onclick=update;
   g('export').onclick=()=>{update();const u=URL.createObjectURL(new Blob([makeReport()],{type:'text/plain;charset=utf-8'}));const a=D.createElement('a');a.href=u;a.download='sg-lab-report.txt';a.style.display='none';D.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),30000);};
   g('quick').onclick=()=>g('export').click();
   g('listen').onchange=()=>{resetObservation();update();};
   let observedBuild=builds().join();
   D.addEventListener('visibilitychange',()=>{
     if(D.hidden)resetObservation();
     if(D.hidden && playerSampling)stopPlayer('切換分頁，已取消本次取樣',false);
     if(!D.hidden)update();
   });
   let retryAt=0;
   function renderLive(){
     if(D.hidden)return;
     if(!playerProof&&!playerScan&&!playerCandidate&&!playerSampling&&g('listen').checked&&playerReady()&&Date.now()>retryAt&&(!D.getElementById('cover')||phase().coverHidden)){
       retryAt=Date.now()+15000;findPlayer();
     }
     const v=currentPlayer();
     if(playerProof&&!v&&!autoScan){
       const same=playerProof.build===builds()[0] && builds().length===1;
       stopPlayer(same?'資料失效，重新搜尋玩家':'版本變更，請重新整理',true);
       if(same && playerReady())findPlayer();
     }
     if(observedBuild!==builds().join()){observedBuild=builds().join();update();}
     observeLive(v);
     if(g('panel').hidden)return;
     const list=automatic.events;
     const done=list.filter(e=>e.status==='complete');
     const last=done.at(-1);
     g('quick').disabled=!!playerSampling;
     g('pulse').textContent=(prev?'自動觀察中':'暫停或等待定位')+' · 本頁保留扣魔 '+list.filter(e=>e.kind==='mpDrop').length+' 次，完整倒數 '+done.length+' 次'+(last?'｜最近未辨識倒數約 '+(last.durationMs/1000).toFixed(2)+' 秒':'');
     g('hp').textContent='HP '+(v?v.hp:'—');
     g('mp').textContent='MP '+(v?Math.round(v.mp):'—');
     g('atk').textContent='普攻 '+(v?v.attack.toFixed(2)+' 秒':'—');
     g('skill').textContent='候選計時 '+(v?v.skill.toFixed(2)+' 秒':'—');
   }
   D.body.append(host);update();
   const timer=setInterval(renderLive,100);
   W.addEventListener('pagehide',e=>{if(!e.persisted)clearInterval(timer);},{once:true});
 }
 if(D.body)mount();else D.addEventListener('DOMContentLoaded',mount,{once:true});
})();
