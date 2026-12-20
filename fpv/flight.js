export const aircraft = {
  five:   ['5 吋穿越機', 21, 6, 2.9, 5.8, '短軸高反應，適合計時穿門。'],
  micro:  ['微型穿越機', 12, 4, 3.3, 7, '輕巧好轉向，適合短距離練習。'],
  camera: ['航拍四軸', 10, 4, 1.8, 4.2, '回中柔和，適合定點與航線。'],
  hexa:   ['救援六軸', 8, 3, 1.4, 3.2, '較慢的加減速，練習帶載煞停。'],
  ball:   ['球籠四軸', 14, 5, 2.6, 6, '可與對手碰撞，整機穿環得分。'],
  wing:   ['固定翼教練機', 18, 6, 1.9, 3, '持續前進，左右壓坡度轉彎，向前推桿俯衝。']
};
export const venues = {forest:'山林溪谷',harbor:'港灣聚落',stadium:'運動場',school:'校園操場',factory:'工業園區'};
export const assists = {position:'定點',altitude:'定高',level:'自穩',rate:'手動速率'};
export const subjects = {basic:'基礎連考', advanced:'進階連考', rise:'起飛與降落', hover:'定點懸停', spin:'原地自旋', box:'矩形航線', eight:'水平八字'};
export const modes = {
  training:['基礎訓練','從起飛開始，依引導逐站停穩。'],
  free:['自由飛行','自由探索場地，切換鏡頭與操控模式。'],
  race:['穿門競速','依序穿過亮起的門，挑戰自己的最佳航跡。'],
  soccer:['無人機足球','駕駛藍隊球機，穿越紅環得分。搶先拿下 3 分。'],
  exam:['模擬考核','按順序完成動作，依停穩、用時與偏差評分。'],
  rescue:['救災演練','勘查受災點、辨識現況，最後返航降落。']
};
export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const {sin,cos,hypot,atan2,PI}=Math, tau=2*PI;
export const angle=a=>atan2(sin(a),cos(a));
const pose=(x,y,z,yaw=0)=>({x,y,z,yaw,roll:0,pitch:0,vx:0,vy:0,vz:0});
const marker=(x,y,z,label,hold=.45,r=2.7,type='visit')=>({x,y,z,r,label,hold,type,done:false});
const ground=()=>marker(0,0,30,'降落坪',.8,2.5,'land');
const rise=()=>marker(0,3,30,'垂直起飛',1,2.5);
const point=(x,z,name='航點')=>marker(x,3,z,name,.18,3);
const hold=()=>marker(0,3,30,'定點懸停',5,1.7);
const spin=()=>marker(0,3,30,'原地自旋一圈',tau,2.2,'spin');
function tasks(s) {
  if(s.mode==='rescue'){
    const sites=[[-14,6,8,'屋頂求援','確認人員位置並回報','靠近人員上方降落'],
      [16,5,-15,'道路淹水','回報封路及替代動線','引導車輛涉水通過'],
      [-12,4,-30,'臨時集結點','標記空曠集結區','將人群引向起降坪']];
    return [rise(),...Array.from(s.route||'123',i=>{
      const [x,y,z,label,ok,no]=sites[+i-1];
      return {...marker(x,y,z,label,2,3.4,'report'),ok,no};
    }),ground()];
  }
  if(s.mode==='training')return [rise(),point(0,12,'向前飛行'),marker(12,3,12,'向右平移',1),marker(12,6,-6,'爬升巡航',1),marker(0,3,12,'回到中線',1),ground()];
  if(s.mode!=='exam')return [];
  const box=[[0,0],[16,0],[16,30],[0,30]].map(([x,z],i)=>point(x,z,'矩形 '+(i+1)+'/4'));
  const eight=[[-9,20],[-14,15],[-9,10],[0,15],[9,20],[14,15],[9,10],[0,15],[0,30]].map(([x,z],i)=>point(x,z,'八字 '+(i+1)+'/9'));
  const sections={basic:[hold(),...box],advanced:[hold(),spin(),...eight,...box],rise:[],hover:[hold()],spin:[spin()],box,eight};
  return [rise(),...sections[s.subject],ground()];
}
function course(s){
  if(s.mode==='soccer')return [{x:0,y:4,z:-19,yaw:0,r:2.5},{x:0,y:4,z:19,yaw:PI,r:2.5}];
  if(s.mode!=='race')return [];
  const layouts={
    forest:[[0,3,13],[0,4,-13],[13,6,-30],[30,5,-15],[26,4,10],[12,4,26],[-16,3,24],[-24,5,0],[-17,4,-22],[0,3,-31]],
    harbor:[[0,3,12],[-12,4,-6],[-25,6,-25],[0,4,-34],[25,4,-25],[14,5,-6],[0,4,7],[-20,3,24],[-32,4,5]],
    stadium:[[0,3,12],[0,3,-18],[14,4,-31],[28,4,-16],[28,4,16],[14,4,30],[-14,4,30],[-28,4,16],[-28,3,-16],[-14,3,-31]],
    school:[[0,3,15],[9,3,0],[0,3,-15],[-9,3,-30],[-23,3,-15],[-25,3,12],[-8,3,23]],
    factory:[[0,3,14],[-7,6,-3],[6,4,-19],[20,7,-28],[27,5,-6],[19,3,8],[5,5,24],[-13,4,20],[-21,7,-4]]
  };
  let last=[0,3,32];
  return layouts[s.map].map(([x,y,z])=>{
    const yaw=atan2(x-last[0],last[2]-z);last=[x,y,z];
    return {x,y,z,yaw,r:s.difficulty==='sport'?2.1:2.9};
  });
}
export function start(s) {
  const markers=tasks(s), soccer=s.mode==='soccer', p=soccer?pose(0,4,10):markers.length?pose(0,0,30):pose(0,3,32);
  return {...s,player:p,gates:course(s),markers,target:0,elapsed:0,hold:0,spin:0,penalty:0,
    nextPenalty:0,contacts:0,errors:0,log:[],distance:0,end:'',trace:[],splits:[],lastHint:'',hintUntil:0,
    score:[0,0],bots:soccer?[{...pose(2,4,-10,PI),team:'red'}]:[],ghost:null,
    limit:({free:0,training:210,exam:s.subject==='advanced'?300:180,soccer:120,race:180,rescue:240})[s.mode]};
}
function note(w,text){w.lastHint=text;w.hintUntil=w.elapsed+2;w.log.push([+w.elapsed.toFixed(2),text]);}
function fault(w,text) {
  if(w.elapsed<w.nextPenalty)return;
  w.penalty+=4;w.contacts++;w.nextPenalty=w.elapsed+2;
  note(w,text+(w.mode==='race'?' · 加 2 秒':w.mode==='free'?'':' · 扣 4 分'));
}
const ease=(v,to,rate,dt)=>v+(to-v)*(1-Math.exp(-rate*dt));
function steer(w,u,dt){
  const [,speed,lift,yawRate,response]=aircraft[w.craft], p=w.player;
  const curve=x=>w.sensitivity*((1-w.expo)*x+w.expo*x*x*x);
  const f=curve(u.pitch),r=curve(u.roll),a=curve(u.yaw),t=curve(u.throttle);
  const wing=w.craft==='wing',rate=w.assist==='rate'&&!wing;
  if(rate){
    p.roll=angle(p.roll+dt*r*3.4);p.pitch=angle(p.pitch+dt*f*3.4);
  }else{
    p.pitch=ease(p.pitch,f*(wing?.46:.52),response,dt);
    p.roll=ease(p.roll,r*(wing?.96:.54),response,dt);
  }
  p.yaw=angle(p.yaw+(wing?(p.roll+a*.48):a)*yawRate*dt);
  const s=sin(p.yaw),c=cos(p.yaw);
  const wind=w.wind*(1+(w.weather==='rain'?.32:.12)*sin(w.elapsed*1.7)), drift=w.assist==='position'&&!wing?.035:1;
  if(wing){
    const cruise=speed*(.67+.3*t);
    p.vx=ease(p.vx,s*cruise,3,dt);p.vz=ease(p.vz,-c*cruise,3,dt);
    p.vy=ease(p.vy,-sin(p.pitch)*cruise,3,dt);
  }else{
    const hf=sin(p.pitch)*speed*1.95,hr=sin(p.roll)*speed*1.95;
    const momentum=w.assist==='position'?1.12:w.assist==='altitude'?.56:.34;
    p.vx=ease(p.vx,s*hf+c*hr,response*momentum,dt);
    p.vz=ease(p.vz,-c*hf+s*hr,response*momentum,dt);
    if(rate||w.assist==='level'){
      p.vy=clamp(p.vy+dt*((9.81+t*lift*2)*cos(p.roll)*cos(p.pitch)-9.81-.66*p.vy),-10,10);
    }else p.vy=ease(p.vy,t*lift,response,dt);
  }
  const dx=(p.vx+(p.y>.15?wind*drift:0))*dt,dz=p.vz*dt;
  if(p.y>.04||p.vy>0){p.x+=dx;p.z+=dz;w.distance+=hypot(dx,dz);}
  p.y+=p.vy*dt;
  const soccer=w.mode==='soccer', mx=soccer?12:52,mz=soccer?22:55,my=soccer?10:28;
  if(p.y<0){
    if(wing||p.vy< -2.35||hypot(p.vx,p.vz)>3.2)fault(w,'接地過快');
    p.y=0;p.vy=0;
    if(wing){p.y=3;p.pitch=0;p.roll=0;}
  }
  if(Math.abs(p.x)>mx||Math.abs(p.z)>mz||p.y>my){
    fault(w,'觸及場界');p.x=clamp(p.x,-mx,mx);p.z=clamp(p.z,-mz,mz);p.y=Math.min(p.y,my);
    if(wing)p.yaw=atan2(-p.x,p.z);
  }
}
// Interpolate the gate-plane crossing. Proximity alone cannot clear a gate.
export function crossing(before,p,g){
  const s=sin(g.yaw),c=cos(g.yaw);
  const plane=q=>(q.x-g.x)*s-(q.z-g.z)*c;
  const a=plane(before), b=plane(p);
  if(a>=0||b<0)return Infinity;
  const t=-a/(b-a),x=before.x+(p.x-before.x)*t-g.x,z=before.z+(p.z-before.z)*t-g.z;
  return hypot(x*c+z*s,before.y+(p.y-before.y)*t-g.y);
}
function soccer(w,old,dt){
  const p=w.player,bot=w.bots[0],prev={...bot},pace=w.difficulty==='sport'?6.4:4.6;
  const guard=bot.z< -7&&p.z< -6&&w.elapsed%12<7;
  const aim=guard?[clamp(p.x,-2,2),clamp(p.y,2,6),-17]:[Math.sin(w.elapsed)*Math.min(3,Math.abs(19-bot.z)*.25),4,21];
  const dx=aim[0]-bot.x, dz=aim[2]-bot.z, dy=aim[1]-bot.y;
  const k=Math.min(1,pace*dt/Math.max(.01,hypot(dx,dy,dz)));
  bot.x+=dx*k;bot.z+=dz*k;bot.y+=dy*k;bot.yaw=atan2(dx,-dz);
  let bx=p.x-bot.x,bz=p.z-bot.z,by=p.y-bot.y;
  const d=hypot(bx,by,bz);
  if(d<1.6){
    const j=(1.61-d)/(d||1);if(d===0)bx=1;
    p.x+=bx*j*.42;p.z+=bz*j*.42;p.y+=by*j*.42;
    bot.x-=bx*j*.58;bot.z-=bz*j*.58;bot.y-=by*j*.58;
  }
  let team=crossing(old,p,w.gates[0])<2.05?0:crossing(prev,bot,w.gates[1])<2.05?1:-1;
  if(team>=0){
    w.score[team]++;note(w,team?'紅隊得分':'藍隊得分！');
    Object.assign(p,pose(0,4,10));Object.assign(bot,pose(2,4,-10,PI));
    if(w.score[team]>=3)w.end=team?'紅隊獲勝':'藍隊獲勝';
  }
}
function advance(w){
  const m=w.markers[w.target];m.done=true;note(w,'完成 '+m.label);
  w.splits.push(+w.elapsed.toFixed(2));w.target++;w.hold=w.spin=0;
  if(w.target===w.markers.length)w.end='任務完成';
}
export function report(w,correct){
  if(!w.question)return;
  if(!correct){w.penalty+=10;w.errors++;note(w,'判斷修正 · 扣 10 分');}
  w.question=null;advance(w);
}
export function step(w,u,dt){
  if(w.end||w.question)return;
  const p=w.player,old={...p};w.elapsed+=dt;
  steer(w,u,dt);
  if(w.mode==='race'){
    const g=w.gates[w.target],d=crossing(old,p,g);
    if(d<g.r-.24){
      w.splits.push(+w.elapsed.toFixed(2));w.target++;note(w,'通過第 '+w.target+' 門');
      if(w.target===w.gates.length)w.end='全程完賽';
    }else if(d<g.r+.65){fault(w,'擦到門框，退後重穿');p.x=old.x;p.z=old.z;p.vx=p.vz=0;}
  }else if(w.mode==='soccer')soccer(w,old,dt);
  else if(w.markers.length){
    const m=w.markers[w.target], inside=hypot(m.x-p.x,m.z-p.z)<=m.r&&Math.abs(m.y-p.y)<(m.type==='land'?.12:1);
    if(m.type==='spin'){
      if(inside)w.spin+=angle(p.yaw-old.yaw);
      else w.spin=0;
      w.hold=Math.abs(w.spin);
    }else if(inside&&(m.hold<.4||hypot(p.vx,p.vy,p.vz)<1.5))w.hold+=dt;
    else w.hold=0;
    if(w.hold>=m.hold){
      if(m.type==='report')w.question=m;
      else advance(w);
    }
  }
  if(w.limit&&w.elapsed>=w.limit&&!w.end)w.end=w.mode==='soccer'?(w.score[0]===w.score[1]?'平手':w.score[0]>w.score[1]?'藍隊獲勝':'紅隊獲勝'):'時間到';
  if(!w.trace.length||w.elapsed-w.trace.at(-1)[0]>=.1||w.end){
    const data=[w.elapsed,p.x,p.y,p.z,p.yaw,p.pitch,p.roll,w.target];
    if(w.bots.length&&w.mode==='soccer'){const b=w.bots[0];data.push(b.x,b.y,b.z,b.yaw,...w.score);}
    w.trace.push(data.map(v=>+v.toFixed(3)));
    if(w.trace.length>3600)w.trace.shift();
  }
}
export function result(w){
  const total=w.markers.length||w.gates.length, timeout=w.end==='時間到';
  let score=total?Math.round(w.target*100/total)-w.penalty-Math.floor(Math.max(0,w.elapsed-w.limit*.62)/4):0;
  if(w.mode==='soccer')score=50+(w.score[0]-w.score[1])*15-w.penalty;
  if(w.mode==='free')score=null;
  return {mode:w.mode,subject:w.subject,craft:w.craft,map:w.map,assist:w.assist,weather:w.weather,wind:w.wind,difficulty:w.difficulty,
    duration:+w.elapsed.toFixed(2),time:+(w.elapsed+w.contacts*2).toFixed(2),distance:Math.round(w.distance),
    score:score===null?null:clamp(score,0,100),goals:w.score.slice(),reached:w.target,total,completed:!timeout&&!!w.end&&w.end!=='結束練習',
    contacts:w.contacts,errors:w.errors,log:w.log.slice(),splits:w.splits.slice(),title:w.end};
}
export function sample(trace,t){
  if(!trace?.length||t<trace[0][0]||t>trace.at(-1)[0])return null;
  let lo=0,hi=trace.length-1;
  while(hi-lo>1){const mid=(lo+hi)>>1;if(trace[mid][0]<=t)lo=mid;else hi=mid;}
  const b=trace[hi],a=t>=b[0]?b:trace[lo],q=(t-a[0])/(b[0]-a[0]||1);
  const v=i=>a[i]+(b[i]-a[i])*q;
  return {x:v(1),y:v(2),z:v(3),yaw:a[4]+angle(b[4]-a[4])*q,pitch:v(5),roll:v(6),target:a[7],extra:a.slice(8)};
}
