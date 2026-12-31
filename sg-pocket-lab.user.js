// ==UserScript==
// @name         SG Pocket Lab
// @namespace    sg-local-diagnostics
// @version      0.6.3
// @description  獨立玩家定位、即時數值與 TXT 診斷
// @match        https://summon-gorge.github.io/*
// @run-at       document-start
// @grant        none
// @noframes
// ==/UserScript==
(() => {
 'use strict';
 const W=window, D=document, origin='https://summon-gorge.github.io', VERSION='0.6.3';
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
 const KNOWN_BUILDS=new Set(['c2b7a6e9','bdee0d39','fe6cd1a9','3a3e0a87']);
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
       job.matches.push({layout,data});if(job.matches.length>1){stopPlayer('至少兩組相似資料，無法確認角色',true);return;}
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
 const catalog=[["揮打","初心者","",null,0.5],["靈魂衝擊","初心者","",8,3.0],["斬擊","劍士","",null,0.5],["流水斬","劍士","水",null,0.5],["炎斬","劍士","火",null,0.5],["霜斬","劍士","冰",null,0.5],["雷光斬","劍士","雷",null,0.5],["毒牙斬","劍士","毒",null,0.5],["念動斬","劍士","念力",null,0.5],["剛力斬","劍士","格鬥",null,0.5],["旋風斬","劍士","",14,4.0],["漩渦斬","劍士","水",14,4.0],["火旋斬","劍士","火",14,4.0],["冰旋斬","劍士","冰",14,4.0],["雷旋斬","劍士","雷",14,4.0],["毒旋斬","劍士","毒",14,4.0],["引力旋斬","劍士","念力",14,4.0],["霸王旋斬","劍士","格鬥",14,4.0],["裂地波","劍士","",16,5.0],["怒濤裂地","劍士","水",16,5.0],["熔岩裂地","劍士","火",16,5.0],["冰河裂地","劍士","冰",16,5.0],["雷走大地","劍士","雷",16,5.0],["腐蝕裂地","劍士","毒",16,5.0],["重力裂地","劍士","念力",16,5.0],["崩山裂地","劍士","格鬥",16,5.0],["戰神怒吼","劍士","",20,18.0],["海神怒吼","劍士","水",20,18.0],["炎魔怒吼","劍士","火",20,18.0],["寒霜戰吼","劍士","冰",20,18.0],["雷神怒吼","劍士","雷",20,18.0],["瘴氣戰吼","劍士","毒",20,18.0],["心靈戰吼","劍士","念力",20,18.0],["鬥神怒吼","劍士","格鬥",20,18.0],["天崩巨劍","劍士","",45,20.0],["滄海巨劍","劍士","水",45,20.0],["焚天巨劍","劍士","火",45,20.0],["冰封巨劍","劍士","冰",45,20.0],["天雷巨劍","劍士","雷",45,20.0],["萬毒巨劍","劍士","毒",45,20.0],["星墜巨劍","劍士","念力",45,20.0],["破天巨劍","劍士","格鬥",45,20.0],["射箭","弓箭手","",null,0.5],["水箭","弓箭手","水",null,0.5],["火箭","弓箭手","火",null,0.5],["冰箭","弓箭手","冰",null,0.5],["雷箭","弓箭手","雷",null,0.5],["毒箭","弓箭手","毒",null,0.5],["念力箭","弓箭手","念力",null,0.5],["重箭","弓箭手","格鬥",null,0.5],["箭雨","弓箭手","",16,5.0],["甘霖箭雨","弓箭手","水",16,5.0],["火焰箭雨","弓箭手","火",16,5.0],["冰錐箭雨","弓箭手","冰",16,5.0],["落雷箭雨","弓箭手","雷",16,5.0],["毒針箭雨","弓箭手","毒",16,5.0],["引力箭雨","弓箭手","念力",16,5.0],["破甲箭雨","弓箭手","格鬥",16,5.0],["五連散射","弓箭手","",15,4.0],["五連水箭","弓箭手","水",15,4.0],["五連火箭","弓箭手","火",15,4.0],["五連冰箭","弓箭手","冰",15,4.0],["五連雷箭","弓箭手","雷",15,4.0],["五連毒箭","弓箭手","毒",15,4.0],["五連追心箭","弓箭手","念力",15,4.0],["五連重箭","弓箭手","格鬥",15,4.0],["穿雲箭","弓箭手","",18,6.0],["穿浪箭","弓箭手","水",18,6.0],["爆炎穿雲箭","弓箭手","火",18,6.0],["極寒穿雲箭","弓箭手","冰",18,6.0],["閃電穿雲箭","弓箭手","雷",18,6.0],["蝕骨穿雲箭","弓箭手","毒",18,6.0],["虛空穿雲箭","弓箭手","念力",18,6.0],["破城箭","弓箭手","格鬥",18,6.0],["流星箭雨","弓箭手","",45,20.0],["海嘯箭雨","弓箭手","水",45,20.0],["流火箭雨","弓箭手","火",45,20.0],["暴雪箭雨","弓箭手","冰",45,20.0],["天雷箭雨","弓箭手","雷",45,20.0],["瘟疫箭雨","弓箭手","毒",45,20.0],["星塵箭雨","弓箭手","念力",45,20.0],["千鈞箭雨","弓箭手","格鬥",45,20.0],["飛鏢","盜賊","",null,0.4],["水月鏢","盜賊","水",null,0.4],["火鏢","盜賊","火",null,0.4],["冰鏢","盜賊","冰",null,0.4],["雷鏢","盜賊","雷",null,0.4],["毒鏢","盜賊","毒",null,0.4],["念力鏢","盜賊","念力",null,0.4],["重鏢","盜賊","格鬥",null,0.4],["影襲","盜賊","",10,3.0],["水影襲","盜賊","水",10,3.0],["炎影襲","盜賊","火",10,3.0],["霜影襲","盜賊","冰",10,3.0],["閃電影襲","盜賊","雷",10,3.0],["毒影襲","盜賊","毒",10,3.0],["瞬移影襲","盜賊","念力",10,3.0],["破防影襲","盜賊","格鬥",10,3.0],["飛鏢風暴","盜賊","",16,6.0],["激流飛鏢陣","盜賊","水",16,6.0],["火輪飛鏢陣","盜賊","火",16,6.0],["冰刃飛鏢陣","盜賊","冰",16,6.0],["雷輪飛鏢陣","盜賊","雷",16,6.0],["毒煙飛鏢陣","盜賊","毒",16,6.0],["引力飛鏢陣","盜賊","念力",16,6.0],["旋風飛鏢陣","盜賊","格鬥",16,6.0],["暗影連斬","盜賊","",20,8.0],["水鏡連斬","盜賊","水",20,8.0],["爆炎連斬","盜賊","火",20,8.0],["凍影連斬","盜賊","冰",20,8.0],["雷閃連斬","盜賊","雷",20,8.0],["蝕心連斬","盜賊","毒",20,8.0],["幻影連斬","盜賊","念力",20,8.0],["無影連打","盜賊","格鬥",20,8.0],["影界滅殺","盜賊","",45,20.0],["深海滅殺","盜賊","水",45,20.0],["火獄滅殺","盜賊","火",45,20.0],["冰界滅殺","盜賊","冰",45,20.0],["雷獄滅殺","盜賊","雷",45,20.0],["毒界滅殺","盜賊","毒",45,20.0],["虛空滅殺","盜賊","念力",45,20.0],["修羅滅殺","盜賊","格鬥",45,20.0],["靈光擊","法師","",null,0.6],["水球術","法師","水",null,0.6],["火球術","法師","火",null,0.6],["冰球術","法師","冰",null,0.6],["雷球術","法師","雷",null,0.6],["毒球術","法師","毒",null,0.6],["念力球","法師","念力",null,0.6],["氣功彈","法師","格鬥",null,0.6],["元素爆發","法師","",18,5.0],["水爆術","法師","水",18,5.0],["炎爆術","法師","火",18,5.0],["冰爆術","法師","冰",18,5.0],["雷爆術","法師","雷",18,5.0],["毒爆術","法師","毒",18,5.0],["心靈爆破","法師","念力",18,5.0],["氣爆術","法師","格鬥",18,5.0],["隕石術","法師","",22,6.0],["水彈隕落","法師","水",22,6.0],["隕火術","法師","火",22,6.0],["冰隕術","法師","冰",22,6.0],["雷隕術","法師","雷",22,6.0],["毒隕術","法師","毒",22,6.0],["星隕術","法師","念力",22,6.0],["岩隕術","法師","格鬥",22,6.0],["聖光祝福","法師","",24,16.0],["海神祝福","法師","水",24,16.0],["火神祝福","法師","火",24,16.0],["冰神祝福","法師","冰",24,16.0],["雷神祝福","法師","雷",24,16.0],["毒霧祝福","法師","毒",24,16.0],["星辰祝福","法師","念力",24,16.0],["武神祝福","法師","格鬥",24,16.0],["元素審判","法師","",50,20.0],["海嘯審判","法師","水",50,20.0],["業火審判","法師","火",50,20.0],["寒冰審判","法師","冰",50,20.0],["天雷審判","法師","雷",50,20.0],["劇毒審判","法師","毒",50,20.0],["虛空審判","法師","念力",50,20.0],["鬥神審判","法師","格鬥",50,20.0],["破浪斬","劍士","水",12,6.0],["潮汐戰泉","劍士","水",24,16.0],["深海漩渦斬","劍士","水",48,22.0],["水龍箭","弓箭手","水",12,6.0],["甘霖泉箭","弓箭手","水",24,16.0],["萬流歸宗","弓箭手","水",48,22.0],["水遁突襲","盜賊","水",12,6.0],["霧隱泉","盜賊","水",24,16.0],["血潮漩渦","盜賊","水",48,22.0],["潮湧術","法師","水",12,6.0],["生命之泉","法師","水",24,16.0],["海神大漩渦","法師","水",48,22.0],["烈焰裂地","劍士","火",12,6.0],["狂焰之軀","劍士","火",24,20.0],["煉獄天火","劍士","火",48,22.0],["燎原火箭","弓箭手","火",12,6.0],["炎神附體","弓箭手","火",24,20.0],["火流星雨","弓箭手","火",48,22.0],["火遁焰道","盜賊","火",12,6.0],["燃血","盜賊","火",24,20.0],["焚天炎獄","盜賊","火",48,22.0],["火牆術","法師","火",12,6.0],["炎魔之心","法師","火",24,20.0],["末日隕火","法師","火",48,22.0],["寒冰震","劍士","冰",14,8.0],["冰霜戰甲","劍士","冰",24,20.0],["凍土崩滅","劍士","冰",50,24.0],["冰封箭","弓箭手","冰",14,8.0],["冰晶護盾","弓箭手","冰",24,20.0],["極寒箭陣","弓箭手","冰",50,24.0],["霜影步","盜賊","冰",14,8.0],["冰刃環","盜賊","冰",24,20.0],["凍界無聲","盜賊","冰",50,24.0],["冰霜新星","法師","冰",14,8.0],["寒冰屏障","法師","冰",24,20.0],["絕對零度","法師","冰",50,24.0],["雷霆連斬","劍士","雷",13,5.0],["雷神之力","劍士","雷",24,20.0],["萬雷天牢","劍士","雷",50,24.0],["連鎖雷箭","弓箭手","雷",13,5.0],["電光疾走","弓箭手","雷",24,20.0],["雷暴箭域","弓箭手","雷",50,24.0],["閃電飛鏢","盜賊","雷",13,5.0],["迅雷身法","盜賊","雷",24,20.0],["雷獄殺陣","盜賊","雷",50,24.0],["連鎖閃電","法師","雷",13,5.0],["雷光加速","法師","雷",24,20.0],["天罰雷暴","法師","雷",50,24.0],["腐蝕劍氣","劍士","毒",12,7.0],["瘟疫印記","劍士","毒",24,16.0],["萬毒爆發","劍士","毒",48,22.0],["毒霧箭","弓箭手","毒",12,7.0],["寄生之箭","弓箭手","毒",24,16.0],["毒界崩解","弓箭手","毒",48,22.0],["毒煙彈","盜賊","毒",12,7.0],["蠱毒傳染","盜賊","毒",24,16.0],["百毒引爆","盜賊","毒",48,22.0],["劇毒之雲","法師","毒",12,7.0],["瘟疫蔓延","法師","毒",24,16.0],["冥毒審判","法師","毒",48,22.0],["重力劍域","劍士","念力",14,8.0],["懸空劍陣","劍士","念力",24,18.0],["天墜","劍士","念力",48,22.0],["引力箭","弓箭手","念力",14,8.0],["浮游光箭","弓箭手","念力",24,18.0],["星落","弓箭手","念力",48,22.0],["虛空束縛","盜賊","念力",14,8.0],["分身飛鏢","盜賊","念力",24,18.0],["千斤墜","盜賊","念力",48,22.0],["黑洞","法師","念力",14,8.0],["念力浮游","法師","念力",24,18.0],["隕星墜落","法師","念力",48,22.0],["霸王連擊","劍士","格鬥",12,6.0],["鬥氣全開","劍士","格鬥",22,20.0],["天崩地裂拳","劍士","格鬥",48,22.0],["疾風連射","弓箭手","格鬥",12,6.0],["鷹眼專注","弓箭手","格鬥",22,20.0],["百箭連穿","弓箭手","格鬥",48,22.0],["影舞連打","盜賊","格鬥",12,6.0],["殺意覺醒","盜賊","格鬥",22,20.0],["無影百裂","盜賊","格鬥",48,22.0],["鬥氣連彈","法師","格鬥",12,6.0],["武神降臨","法師","格鬥",22,20.0],["元氣爆拳","法師","格鬥",48,22.0],["血潮狂旋","劍士","水",18,8.0],["血海魔爪","劍士","水",48,24.0],["煉獄狂旋","劍士","火",18,8.0],["獄炎魔爪","劍士","火",48,24.0],["血冰狂旋","劍士","冰",18,8.0],["極凍魔爪","劍士","冰",48,24.0],["狂雷亂斬","劍士","雷",18,8.0],["魔雷裂爪","劍士","雷",48,24.0],["腐血狂旋","劍士","毒",18,8.0],["萬毒魔爪","劍士","毒",48,24.0],["狂念血渦","劍士","念力",18,8.0],["虛空魔爪","劍士","念力",48,24.0],["修羅亂舞","劍士","格鬥",18,8.0],["鬼神裂地爪","劍士","格鬥",48,24.0],["聖泉壁壘","劍士","水",20,12.0],["滄海聖劍","劍士","水",48,24.0],["炎陽聖域","劍士","火",20,12.0],["日輪聖劍","劍士","火",48,24.0],["冰晶聖壁","劍士","冰",20,12.0],["霜天聖劍","劍士","冰",48,24.0],["雷光聖域","劍士","雷",20,12.0],["天雷聖劍","劍士","雷",48,24.0],["淨毒聖域","劍士","毒",20,12.0],["罪業聖劍","劍士","毒",48,24.0],["心靈聖域","劍士","念力",20,12.0],["星界聖劍","劍士","念力",48,24.0],["金剛聖壁","劍士","格鬥",20,12.0],["武神聖劍","劍士","格鬥",48,24.0],["水鏡狙擊","弓箭手","水",20,8.0],["潮月七星箭","弓箭手","水",50,24.0],["爆炎狙擊","弓箭手","火",20,8.0],["焚月七星箭","弓箭手","火",50,24.0],["絕對冰點","弓箭手","冰",20,8.0],["霜月七星箭","弓箭手","冰",50,24.0],["雷光一閃","弓箭手","雷",20,8.0],["雷月七星箭","弓箭手","雷",50,24.0],["蝕心狙擊","弓箭手","毒",20,8.0],["蝕月七星箭","弓箭手","毒",50,24.0],["念動狙擊","弓箭手","念力",20,8.0],["幻月七星箭","弓箭手","念力",50,24.0],["破甲重狙","弓箭手","格鬥",20,8.0],["碎月七星箭","弓箭手","格鬥",50,24.0],["水龍捲箭","弓箭手","水",18,8.0],["滄浪風龍","弓箭手","水",46,23.0],["火龍捲箭","弓箭手","火",18,8.0],["炎嵐風龍","弓箭手","火",46,23.0],["暴雪龍捲箭","弓箭手","冰",18,8.0],["霜嵐風龍","弓箭手","冰",46,23.0],["雷雲龍捲箭","弓箭手","雷",18,8.0],["雷嵐風龍","弓箭手","雷",46,23.0],["瘴氣龍捲箭","弓箭手","毒",18,8.0],["瘴嵐風龍","弓箭手","毒",46,23.0],["引力龍捲箭","弓箭手","念力",18,8.0],["幻嵐風龍","弓箭手","念力",46,23.0],["真空龍捲箭","弓箭手","格鬥",18,8.0],["鬥嵐風龍","弓箭手","格鬥",46,23.0],["水月分身","盜賊","水",18,8.0],["溺魂死鐮","盜賊","水",48,23.0],["炎影分身","盜賊","火",18,8.0],["焚魂死鐮","盜賊","火",48,23.0],["冰魄分身","盜賊","冰",18,8.0],["凍魂死鐮","盜賊","冰",48,23.0],["雷遁分身","盜賊","雷",18,8.0],["雷獄死鐮","盜賊","雷",48,23.0],["毒霧分身","盜賊","毒",18,8.0],["腐魂死鐮","盜賊","毒",48,23.0],["念動殘像","盜賊","念力",18,8.0],["滅念死鐮","盜賊","念力",48,23.0],["百烈分身","盜賊","格鬥",18,8.0],["修羅死鐮","盜賊","格鬥",48,23.0],["潮汐飛牌","盜賊","水",16,7.0],["海盜的寶藏","盜賊","水",46,24.0],["爆炎飛牌","盜賊","火",16,7.0],["熔金火雨","盜賊","火",46,24.0],["霜晶飛牌","盜賊","冰",16,7.0],["冰鑽大劫案","盜賊","冰",46,24.0],["電光飛牌","盜賊","雷",16,7.0],["雷金風暴","盜賊","雷",46,24.0],["淬毒飛牌","盜賊","毒",16,7.0],["詛咒的黃金","盜賊","毒",46,24.0],["念動飛牌","盜賊","念力",16,7.0],["時空大劫案","盜賊","念力",46,24.0],["鐵拳飛牌","盜賊","格鬥",16,7.0],["黃金鐵拳雨","盜賊","格鬥",46,24.0],["怒濤連爆","法師","水",22,8.0],["滄海星界","法師","水",54,26.0],["炎獄連爆","法師","火",22,8.0],["恆星爆發","法師","火",54,26.0],["冰華連爆","法師","冰",22,8.0],["零度星雲","法師","冰",54,26.0],["萬雷連爆","法師","雷",22,8.0],["雷暴星雲","法師","雷",54,26.0],["瘟毒連爆","法師","毒",22,8.0],["毒沼星雲","法師","毒",54,26.0],["星塵連爆","法師","念力",22,8.0],["黑洞奇點","法師","念力",54,26.0],["崩拳連爆","法師","格鬥",22,8.0],["隕星鬥界","法師","格鬥",54,26.0],["水靈奔襲","法師","水",20,12.0],["萬靈滄海祭","法師","水",52,26.0],["火狐奔襲","法師","火",20,12.0],["萬靈焚天祭","法師","火",52,26.0],["雪狐奔襲","法師","冰",20,12.0],["萬靈飛雪祭","法師","冰",52,26.0],["雷獸奔襲","法師","雷",20,12.0],["萬靈雷鳴祭","法師","雷",52,26.0],["幽毒奔襲","法師","毒",20,12.0],["萬靈幽毒祭","法師","毒",52,26.0],["夢狐奔襲","法師","念力",20,12.0],["萬靈星夢祭","法師","念力",52,26.0],["鬥靈奔襲","法師","格鬥",20,12.0],["萬靈鬥魂祭","法師","格鬥",52,26.0],["天刃破軍斬","劍士","",40,26.0],["萬劍星落陣","劍士","",60,40.0],["創世神劍・開天","劍士","",90,60.0],["九曜追星箭","弓箭手","",40,25.0],["銀河箭瀑","弓箭手","",60,40.0],["神木聖弓・穿星","弓箭手","",90,60.0],["千影瞬獄殺","盜賊","",38,24.0],["血月處刑場","盜賊","",58,38.0],["無相・虛空抹殺","盜賊","",88,58.0],["星辰崩落","法師","",44,27.0],["七曜天穹陣","法師","",66,42.0],["創世咒・宇宙歸零","法師","",99,62.0]];
 function compareDrops(events){
   const prevByCost=new Map();
   return events.filter(e=>e.kind==='mpDrop').map(e=>{
     const cost=Math.round(e.net),key=[e.series,e.build,cost].join('/');
     const time=Date.parse(e.at),last=prevByCost.get(key);
     prevByCost.set(key,time);
     const candidates=[];
     for(const [name,job,element,mp,seconds] of catalog){
       const ref=name==='水彈隕落'?39:name==='怒濤連爆'?44:null;
       const panel=ref!==null&&cost===ref;
       if(panel||(mp>0&&mp===cost))candidates.push({name,job,element,seconds,basis:panel?'舊角色面板':'圖鑑基礎耗魔'});
     }
     return {at:e.at,series:e.series,net:e.net,gapMs:last===undefined?null:time-last,candidates};
   });
 }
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
 function compatibility(){
   const ids=builds(),id=ids.length===1?ids[0]:null;
   const hpRead=!id?'無法識別單一版本':!memory?'等待遊戲載入':playerScan?'定位中':currentPlayer()?'資料可讀，未測試鎖血':playerCandidate?'等待核對':playerStatus;
   const legacy=['34280891','14120d9a'].includes(id);
   return {build:id,hpRead,damage:!id?'版本未知':legacy?'舊版曾支援，未實測':'此版本未驗證',legacy,writeTested:false};
 }
 function makeReport(){return JSON.stringify({tool:'SG Pocket Lab',version:VERSION,origin,scope:'read-only',compatibility:compatibility(),automatic,comparison:{catalogBuild:'3a3e0a87',basis:'rounded net MP drop, not verified casts or cooldowns',matches:compareDrops(automatic.events)},statistics:summarize(sessions),builds:builds(),sessions,scanStats,live:currentPlayer(),oldBuilds:[...KNOWN_BUILDS],nextStep:nextStep(),injection,phase:phase(),state,counts:{...counts},restored:hooks.map(h=>({name:h.name,isOriginal:own(WA,h.name)===h.desc.value})),capturedBytes,currentBytes:bytes(),autoStatus,autoEvents,playerStatus,playerEvents,playerSummary,events:reportEvents},null,2);}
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
#stats{white-space:pre-line;overflow-wrap:anywhere;color:#a5f3e1}input:not([type=checkbox]),select{font-size:16px;max-width:100%}#mark:enabled{color:#111;background:#ffd589}button{min-height:44px}#panel{padding-bottom:18px}</style><div class="dock" id="dock"><button id="toggle" title="點擊開關；按住拖曳">SG · Lab</button><section id="panel" hidden><b>SG Pocket Lab 0.6.3</b><p>保留最近 300 筆自動事件、20 組手動取樣。重新整理前請匯出。</p><label><input id="guest" type="checkbox" checked> 啟用唯讀觀察</label><p id="status"></p><p id="compat" style="white-space:pre-line;color:#87ead2"></p><div id="live"><span id="hp">HP —</span><span id="mp">MP —</span><span id="atk">普攻 —</span><span id="skill">計時 —</span></div><b id="step"></b><div class="buttons"><button id="playerStart">自動定位玩家</button><button id="playerConfirm">HP／MP 吻合</button></div><p><label><input id="listen" type="checkbox" checked> 自動定位與記錄</label></p><p id="guess">等待扣魔</p><p>依 MP 淨下降四捨五入比對。間隔不是冷卻時間，候選不代表已辨識。</p><p id="pulse">等待玩家定位</p><button id="quick">匯出 TXT</button><details><summary>選用 · 手動標記技能</summary><p><input id="role" maxlength="24" placeholder="職業／元素（選填）"></p><p>取樣技能 <select id="target"><option>水爆術</option><option>怒濤連爆</option><option>藍色隕石</option><option>海神祝福</option><option>生命之泉</option><option>潮湧術</option><option>普攻對照</option><option>靜止對照</option><option>其他技能</option></select><input id="custom" maxlength="24" placeholder="技能名稱"></p>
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
     const check=compatibility();
     const message='HP 定位 · '+check.hpRead+'\n傷害倍率 · '+check.damage;
     if(g('compat').textContent!==message)g('compat').textContent=message;
     const list=automatic.events;
     const done=list.filter(e=>e.status==='complete');
     const last=done.at(-1);
     const latest=list.filter(e=>e.kind==='mpDrop').at(-1);
     if(latest&&g('guess').dataset.at!==latest.at){
       const x=compareDrops(list).at(-1);
       g('guess').dataset.at=latest.at;
       const names=x.candidates.sort((a,b)=>Number(b.basis==='舊角色面板')-Number(a.basis==='舊角色面板')).map(c=>c.name);
       g('guess').textContent='最近 MP −'+x.net+'｜'+(names.length?'候選 '+names.slice(0,3).join('、')+(names.length>3?' 等 '+names.length+' 筆':''):'未辨識')+(x.gapMs===null?'':'｜同耗魔間隔 '+(x.gapMs/1000).toFixed(2)+' 秒');
     }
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
