import {start,step,report,result,sample,aircraft,venues,modes,subjects,assists,clamp} from './flight.js';
import {createScene} from './scene.js';
import {createControls} from './controls.js';
import {mountTheory} from './theory.js';
import {draw} from './instruments.js';
import {read,save,ghostFor,record,showRecords,escapeText} from './records.js';
import {createRoom} from './room.js';
import {setupAssets} from './assets.js';

const $=id=>document.getElementById(id);
const site=document.body.dataset.site,crew=site==='crew',prefix='fpv.'+site+'.';
const names={settings:'操作設定',room:'多人房間',records:'成績與排行',theory:'理論教室',guidebook:'操作指南',hangar:'裝備櫥窗'};
const icons={
  training:'M5 20V5m0 1c6-6 8 5 15-1v10c-7 6-9-5-15 1',
  free:'M3 11 21 3l-8 18-2-8-8-2Zm8 2L21 3',
  race:'M5 20V4h14v16M9 20V9h6v11M2 20h5m10 0h5',
  soccer:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 7l5 4-2 5H9l-2-5 5-4Zm0 0V3m5 8 4-1M7 11l-4-1m6 6-2 4m8-4 2 4',
  exam:'M8 5H5v16h14V5h-3M9 3h6v4H9zM8 14l3 3 5-6',
  rescue:'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z'
};
for(const [id,dict] of Object.entries({subject:subjects,venueSelect:venues,craft:aircraft,modeSelect:assists,route:{123:'屋頂 → 道路 → 集結點',132:'屋頂 → 集結點 → 道路',213:'道路 → 屋頂 → 集結點',231:'道路 → 集結點 → 屋頂',312:'集結點 → 屋頂 → 道路',321:'集結點 → 道路 → 屋頂'}})){
  for(const [key,title] of Object.entries(dict))$(id).add(new Option(Array.isArray(title)?title[0]:title,key));
}
const defaults={mode:crew?'rescue':'race',subject:'basic',map:crew?'harbor':'forest',craft:crew?'hexa':'five',assist:'position',route:'123',difficulty:'club',wind:0,weather:'clear',fov:85,tilt:0,sensitivity:1,expo:.2,quality:'high',camera:crew?'chase':'fpv',sound:'on',pilot:'飛手 01',roomCode:'CLUB01',network:'off',schoolName:'',names:''};
const cfg={...defaults,...read(prefix+'config.v1',{}),network:'off'};
const params=new URLSearchParams(location.search);
if(Object.hasOwn(modes,params.get('mode')))choose(params.get('mode'));
for(const k of ['map','subject','craft','assist','route','weather','wind','difficulty','network','roomCode'])if(params.has(k))cfg[k]=params.get(k);
function choose(mode){
  cfg.mode=mode;
  cfg.craft=({training:'camera',exam:'camera',free:'micro',soccer:'ball',race:'five',rescue:'hexa'})[mode];
  cfg.map=({training:'school',exam:'stadium',free:'forest',soccer:'stadium',race:'forest',rescue:'harbor'})[mode];
  cfg.assist='position';
}
const fields=Object.keys(defaults).filter(k=>k!=='mode');
const input=k=>$(({map:'venueSelect',assist:'modeSelect'})[k]||k);
const ctx=createScene($('view')),controls=createControls($('sticks'),$('inputSettings')),room=createRoom();
let world,scenery=null,previewCam='chase',state='menu',camera,ghost,settings,shown,prev=0,lastPaint=0,lastHud=0;
let replayData=null,playing=false,audio=null,theoryMounted=false;
const linkable=()=>['race','free','rescue'].includes(cfg.mode);
const cameras=['fpv','chase','top','stereo'];
const title=crew?'CREW LAB':'AERO';
document.title=title+' · FPV 飛行訓練場';
function update(){
  if(!Object.hasOwn(modes,cfg.mode))choose(defaults.mode);
  const soccer=cfg.mode==='soccer',isRace=cfg.mode==='race';
  if(soccer){cfg.map='stadium';cfg.craft='ball';}
  const allowWing=isRace||cfg.mode==='free';
  if(!allowWing&&cfg.craft==='wing')cfg.craft='camera';
  if(cfg.craft==='wing')cfg.assist='level';
  for(const key of fields){
    const e=input(key);
    e.value=cfg[key];
    if(e.tagName==='SELECT'&&!e.value)e.value=defaults[key];
    cfg[key]=e.type==='range'?Number(e.value):e.value;
    if($(key+'Val'))$(key+'Val').textContent=cfg[key]+(key==='wind'?' m/s':['fov','tilt'].includes(key)?'°':'');
  }
  $('venueSelect').disabled=$('craft').disabled=soccer;
  $('craft').querySelector('[value=wing]').disabled=!allowWing;
  $('modeSelect').disabled=cfg.craft==='wing';
  $('subField').hidden=cfg.mode!=='exam';$('routeField').hidden=cfg.mode!=='rescue';
  $('compField').hidden=!(soccer||isRace);
  $('brand').textContent=(cfg.schoolName.trim()||title)+' / FPV';
  $('roster').replaceChildren(...cfg.names.split(/\r?\n/).map(n=>n.trim().slice(0,20)).filter(Boolean).slice(0,100).map(n=>new Option(n,n)));
  for(const btn of $('modes').children)btn.setAttribute('aria-pressed',btn.dataset.mode===cfg.mode);
  $('headline').textContent=modes[cfg.mode][0];$('summary').textContent=modes[cfg.mode][1];
  $('series').textContent=title+'　/　'+cfg.mode.toUpperCase();
  $('venue').textContent=venues[cfg.map]+' · '+aircraft[cfg.craft][0];
  $('brief').textContent=cfg.mode==='exam'?'CAAC 題型練習 · '+subjects[cfg.subject]+'。模擬評分不具考照效力。':cfg.mode==='rescue'?'升至 3 m，按勘查順序到點停穩兩秒，完成三次回報後返回降落。':cfg.mode==='training'?'按 ↑ 升至 3 m 後放開，依序完成前進、平移、爬升與降落。':cfg.mode==='race'?(cfg.craft==='wing'?'固定翼自動前進，A / D 轉向。':'按 W 前進，競速全程鎖定操控模式。')+'每次觸界或擦框加 2 秒。':cfg.mode==='soccer'?'按 W 直攻紅環，碰撞可以阻擋對手。兩分鐘內領先或先取得三分獲勝。':aircraft[cfg.craft][5];
  $('status').textContent=[!ctx.webgl?'目前使用輕量透視畫面。':'',cfg.network!=='off'?(linkable()?'多人房號 '+cfg.roomCode:'此項目為單人練習。'):''].filter(Boolean).join(' ');
  controls.setAircraft(cfg.craft);
  save(prefix+'config.v1',cfg);
  world=start(cfg);world.scenery=scenery;
  if(world.player.y===0)world.player.y=2.7;
  if(state==='menu')ctx.render(world,previewCam,0);
}
for(const key of fields){
  const e=input(key);
  e.addEventListener(e.type==='range'?'input':'change',()=>{cfg[key]=e.value;update();});
}
for(const key of crew?['rescue','training','race','free','soccer','exam']:Object.keys(modes)){
  const b=document.createElement('button');b.dataset.mode=key;
  b.innerHTML=`<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${icons[key]}"/></svg>${modes[key][0]}`;
  b.onclick=()=>{choose(key);update();};$('modes').append(b);
}
$('previewCam').onclick=()=>{previewCam=({chase:'fpv',fpv:'top',top:'chase'})[previewCam];update();};
setupAssets(ctx.webgl,obj=>{scenery=obj;if(state==='menu')update();});
function panel(id,heading=names[id]){
  shown=id;
  for(const node of $('modal').querySelectorAll(':scope > section'))node.hidden=node.id!==id;
  $('dialogTitle').textContent=heading;$('close').hidden=id==='message'&&state==='question';
  if(!$('modal').open)$('modal').showModal();
  $('modal').scrollTop=0;
}
function dismiss(){
  if(state==='question')return;
  $('modal').close();shown=null;
  if(state==='paused')resume();
  else if(state==='results')home();
}
$('close').onclick=dismiss;
$('modal').oncancel=e=>{e.preventDefault();dismiss();};
function info(id){
  if(id==='records')showRecords($('records'),replay);
  if(id==='theory'&&!theoryMounted){
    mountTheory($('theory'),{onFlight(subject){choose('exam');cfg.subject=subject;dismiss();update();$('launch').focus();},
      onResult(r){record({...r,mode:'theory',title:'理論測驗',completed:true},cfg);}});
    theoryMounted=true;
  }
  if(id==='hangar'){
    $('hangar').innerHTML='<p class="explain">依模擬手感比較機型。數據僅供本場練習使用。</p><div class="equipment"></div>';
    for(const [id,[name,speed,lift,yaw,agility,desc]] of Object.entries(aircraft)){
      const node=document.createElement('article');
      node.innerHTML=`<h3>${name}</h3><p>${desc}</p>`+[['巡航',speed,22],['升降',lift,6],['轉向',yaw,3.5],['反應',agility,7]].map(([n,v,max])=>`<div class="bars">${n}<progress value="${v}" max="${max}"></progress></div>`).join('')+'<button>選用機型</button>';
      node.querySelector('button').onclick=()=>{if(cfg.mode==='soccer'||(id==='wing'&&!['free','race'].includes(cfg.mode)))choose('free');cfg.craft=id;dismiss();update();};
      $('hangar').lastChild.append(node);
    }
  }
  panel(id);
}
$('guidebook').innerHTML=`<h3>第一次飛行</h3><p>從「基礎訓練」開始。按 ↑ 升高，↓ 下降，← → 轉向，W / S 前後，A / D 左右平移。手機用畫面下方雙搖桿。連接手把後到「操作設定」校正中點、行程與軸向。</p>
<h3>控制與視角</h3><p>C 切換機頭、跟拍、俯視和雙目分屏。P 或 Esc 暫停，R 在暫停時重來。M 切換輔助，競速時鎖定。定點會快速煞停，定高保留滑行，自穩須自行補償傾斜損失，手動速率放桿會保持當下姿態。這是簡化飛行模型，升降桿採回中設計。固定翼持續前進，↑↓ 加減速，W 俯衝、S 拉升，A/D 壓坡度轉彎。</p>
<h3>過門與考核</h3><p>雷達上方為北，黃點是當前目標。從門的入口按順序穿越。定點與自旋須留在標示範圍、目標高度上下 1 m 內。自旋需同向累積一圈。降落請先對準坪心再緩降。場界、硬著陸或擦框每次扣 4 分，救災判斷修正扣 10 分。完成比例換算為百分制，超過時限 62% 後每 4 秒扣 1 分。</p>
<h3>重播與紀錄</h3><p>結束後可重看航跡，或匯出 JSON。競速使用同組近期最佳航跡作為對照。自由飛行最多保留約六分鐘的尾段。雙目分屏提供左右眼影像，需自行調整觀看裝置。</p>
<p>教育模擬使用原創場景及評分，臺灣 CAA 和中國大陸 CAAC 制度請分別參閱理論教室的官方資料。</p>`;
for(const btn of document.querySelectorAll('[data-open]'))btn.onclick=()=>info(btn.dataset.open);
$('invite').onclick=()=>room.invite(cfg);
function tone(freq){
  if(!audio||cfg.sound==='off')return;
  const n=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime;
  n.frequency.value=freq;g.gain.setValueAtTime(.06,t);g.gain.exponentialRampToValueAtTime(.0001,t+.18);
  n.connect(g);g.connect(audio.destination);n.start();n.stop(t+.2);
}
function flightUI(on,review=false){
  document.body.classList.toggle('flying',on);$('hud').hidden=!on;
  $('playback').hidden=!review;$('flightBar').hidden=review;
  document.body.classList.toggle('stereo',on&&camera==='stereo');
  controls.setActive(on&&!review);
  if(on)document.activeElement?.blur();
  prev=performance.now();lastHud=0;
}
async function launch(){
  if(state==='menu'&&linkable()&&cfg.network!=='off'){
    $('launch').disabled=true;
    const ok=await room.check();$('launch').disabled=false;
    if(!ok){info('room');return;}
  }
  $('modal').close();room.stop();controls.reset();
  settings={...cfg,pilot:cfg.pilot.trim()||'飛手 01',network:linkable()?cfg.network:'off'};
  delete settings.names;delete settings.schoolName;
  world=start(settings);world.scenery=scenery;
  camera=cfg.camera;ghost=cfg.mode==='race'?ghostFor(cfg):null;
  state='live';flightUI(true);
  if(settings.network!=='off')room.start(world);
  if(cfg.sound==='on'&&window.AudioContext){try{audio??=new AudioContext();audio.resume().catch(()=>{});tone(660);}catch{}}
}
$('launch').onclick=launch;
function home(){
  state='menu';$('modal').close();room.stop();controls.reset();flightUI(false);update();
}
function message(title,html,actions){
  $('message').innerHTML=html+'<div class="actions"></div>';
  for(const [label,fn] of actions){
    const b=document.createElement('button');b.textContent=label;b.onclick=fn;
    if(!$('message').lastChild.children.length)b.className='primary';$('message').lastChild.append(b);
  }
  panel('message',title);
}
function resume(){
  state='live';$('modal').close();controls.setActive(true);prev=performance.now();
}
function pause(){
  if(state!=='live')return;
  state='paused';controls.setActive(false);
  message('已暫停','<p>W / S 前後，A / D 側移，方向鍵升降與轉向。C 切換視角，M 切換輔助，競速時鎖定。</p>',[['繼續飛行',resume],['重新開始',launch],['結束並記錄',finish],['返回選單',home]]);
}
function finish(){
  if(!['live','paused'].includes(state))return;
  state='results';controls.setActive(false);
  world.end||='結束練習';room.stop();tone(880);
  const r=record({...result(world),assist:settings.assist},settings,world.trace);
  const headline=r.mode==='soccer'?'藍 '+r.goals[0]+' ︰ '+r.goals[1]+' 紅':r.mode==='race'?r.time+' 秒':r.mode==='free'?r.distance+' m':r.score+' 分';
  const tip=r.contacts?'下次提早減速，接近目標時用短行程修正。':r.errors?'重看救災回報，優先確認位置、避開人群與危險區。':r.completed?'可加強側風或改用進階場地再挑戰。':'從俯視鏡頭觀察目標，再練習對準。';
  message(r.title,`<strong>${headline}</strong><p>${escapeText(r.pilot)} · ${venues[r.map]} · ${r.duration} 秒 · 航程 ${r.distance} m</p>
  <p>${r.mode==='race'?'罰時 '+r.contacts*2+' 秒 · '+(r.personalBest?'本機近期最佳 · ':''):''}${r.total&&r.mode!=='soccer'?'完成 '+r.reached+'/'+r.total+' · ':''}碰撞或觸界 ${r.contacts} 次 · 回報修正 ${r.errors} 次</p><p>${tip}</p>
  ${r.log.length?'<details><summary>查看時間軸</summary>'+r.log.map(([t,msg])=>'<p>'+t+' s　'+escapeText(msg)+'</p>').join('')+'</details>':''}
  ${r.saved?'':'<p>本機儲存空間不足，此次成績暫留在本頁。</p>'}`,
    [['再飛一次',launch],...(world.trace.length>1?[['航跡重播',()=>replay({trace:world.trace,config:settings})]]:[]),['返回選單',home]]);
}
function question(){
  state='question';controls.setActive(false);
  const m=world.question;
  const respond=correct=>{
    report(world,correct);
    if(correct)resume();
    else message('回報修正','<p>'+escapeText(m.ok)+'。已記錄這次修正，扣 10 分。</p>',[['繼續勘查',resume]]);
  };
  const buttons=[[m.ok,()=>respond(true)],[m.no,()=>respond(false)]];
  if(Math.random()<.5)buttons.reverse();
  message('現場回報 · '+m.label,'<p>已在目標上方停穩。請選擇下一項處置。</p>',buttons);
  $('message').querySelector('button').classList.remove('primary');
}
function replay(t){
  $('modal').close();state='replay';replayData=t;
  world=start(t.config);world.scenery=scenery;world.trace=t.trace;camera='chase';
  $('scrub').min=t.trace[0][0];$('scrub').max=t.trace.at(-1)[0];
  seek(t.trace[0][0]);play(true);flightUI(true,true);
}
function seek(time){
  const trace=replayData.trace;time=clamp(time,trace[0][0],trace.at(-1)[0]);
  const pos=sample(trace,time),after=sample(trace,Math.min(time+.1,trace.at(-1)[0]));
  world.elapsed=time;world.player={...pos,vx:(after.x-pos.x)*10,vz:(after.z-pos.z)*10,vy:0};
  world.target=pos.target;world.markers.forEach((m,i)=>m.done=i<world.target);
  if(pos.extra.length){
    const [x,y,z,yaw,b,r]=pos.extra;
    world.bots=[{x,y,z,yaw,roll:0,pitch:0,team:'red'}];world.score=[b,r];
  }
  $('scrub').value=time;if(time>=trace.at(-1)[0])play(false);
}
function play(value){playing=value;$('toggleReplay').textContent=playing?'暫停':'播放';}
$('scrub').oninput=()=>seek(+$('scrub').value);
$('toggleReplay').onclick=()=>{if(world.elapsed>=+$('scrub').max)seek(+$('scrub').min);play(!playing);};
$('closeReplay').onclick=home;
$('pause').onclick=pause;$('finish').onclick=finish;
$('cam').onclick=()=>{camera=cameras[(cameras.indexOf(camera)+1)%cameras.length];document.body.classList.toggle('stereo',camera==='stereo');};
$('assist').onclick=()=>{
  if(world.mode==='race'||world.craft==='wing')return;
  const list=Object.keys(assists);world.assist=list[(list.indexOf(world.assist)+1)%list.length];
};
window.addEventListener('keydown',e=>{
  if(e.repeat||e.altKey||e.metaKey||e.ctrlKey)return;
  if(state==='live'){
    if(['Escape','KeyP'].includes(e.code)){e.preventDefault();pause();}
    if(e.code==='KeyC')$('cam').click();
    if(e.code==='KeyM')$('assist').click();
  }else if(state==='paused'){
    if(e.code==='KeyP')resume();
    if(e.code==='KeyR')launch();
  }else if(state==='replay'){
    if(e.code==='Escape')home();if(e.code==='KeyC')$('cam').click();
  }
});
document.addEventListener('visibilitychange',()=>{if(document.hidden){pause();play(false);}});
// 同瀏覽器分頁可並排觀摩。失焦時清空輸入，切到背景仍會暫停。
window.addEventListener('blur',()=>{if(world?.network!=='local')pause();});
function frame(now){
  const dt=clamp((now-prev)/1000,0,.12);prev=now;
  if(state==='live'){
    const u=controls.read(),target=world.target,goals=world.score.join(),contacts=world.contacts;
    const steps=Math.max(1,Math.ceil(dt*100));
    for(let i=0;i<steps;i++)step(world,u,dt/steps);
    if(world.target!==target||goals!==world.score.join())tone(850);
    else if(contacts!==world.contacts)tone(165);
    if(world.network!=='off')world.bots=room.update(world);
    world.ghost=sample(ghost,world.elapsed);
    if(world.end)finish();else if(world.question)question();
  }else if(state==='replay'&&playing)seek(world.elapsed+dt);
  if(state==='live'||state==='replay'||(state==='menu'&&!$('modal').open&&now-lastPaint>90)){
    const idle=state==='menu';
    if(idle)world.player.yaw=.14*Math.sin(now/6500);
    ctx.render(world,idle?previewCam:camera,now/1000);lastPaint=now;
    if(!idle&&now-lastHud>55){draw(world,camera,state==='replay');lastHud=now;}
  }
  requestAnimationFrame(frame);
}
update();$('launch').disabled=false;$('launch').textContent='開始飛行　→';
requestAnimationFrame(frame);
if(params.get('panel')==='theory')info('theory');
