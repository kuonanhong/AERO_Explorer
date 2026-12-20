import {angle,assists,clamp} from './flight.js';
const el=id=>document.getElementById(id);
const ctx=el('map').getContext('2d');
export const clock=t=>Math.floor(t/60).toString().padStart(2,'0')+':'+Math.floor(t%60).toString().padStart(2,'0');
const text=(id,v)=>{const e=el(id);if(e.textContent!==v)e.textContent=v;};
function radar(w,goal){
  const c=ctx,scale=w.mode==='soccer'?7.55:3;
  c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,360,360);c.translate(180,180);c.scale(scale,scale);
  c.lineWidth=1/scale;c.strokeStyle='#d2edff38';
  const size=w.mode==='soccer'?5:10;
  for(let n=-6;n<=6;n++){
    c.beginPath();c.moveTo(n*size,-60);c.lineTo(n*size,60);c.moveTo(-60,n*size);c.lineTo(60,n*size);c.stroke();
  }
  const circle=(p,r,color)=>{c.fillStyle=color;c.beginPath();c.arc(p.x,p.z,r,0,Math.PI*2);c.fill();};
  const seq=w.markers.length?w.markers:w.gates;
  if(w.mode!=='soccer'){
    c.beginPath();c.strokeStyle='#d4ecff70';c.lineWidth=2.6/scale;c.setLineDash([8/scale,6/scale]);
    seq.forEach(p=>c.lineTo(p.x,p.z));c.stroke();c.setLineDash([]);
  }
  c.strokeStyle='#46cfd2';c.lineWidth=2.8/scale;c.beginPath();
  for(const f of w.trace){if(f[0]>w.elapsed)break;c.lineTo(f[1],f[3]);}c.stroke();
  seq.forEach((v,i)=>{
    const color=w.mode==='soccer'?(i?'#57baff':'#ff6962'):i<w.target?'#7596aa':'#d4edff';
    if(w.gates.length){
      c.save();c.translate(v.x,v.z);c.rotate(v.yaw);c.fillStyle=color;c.fillRect(-v.r,-2/scale,v.r*2,4/scale);c.restore();
    }else circle(v,4/scale,color);
  });
  if(goal){circle(goal,10/scale,'#ffcb62');circle(goal,5/scale,'#422f19');}
  if(w.ghost)circle(w.ghost,8/scale,'#ffffff90');
  w.bots.forEach(b=>circle(b,8/scale,b.team==='red'?'#ff6666':'#7fcaff'));
  c.save();c.translate(w.player.x,w.player.z);c.rotate(w.player.yaw);c.scale(1/scale,1/scale);
  c.fillStyle='#5cf8d1';c.strokeStyle='#042734';c.lineWidth=2;c.beginPath();
  c.moveTo(0,-15);c.lineTo(11,13);c.lineTo(0,8);c.lineTo(-11,13);c.closePath();c.fill();c.stroke();c.restore();
}
export function draw(w,camera,replay){
  const p=w.player,m=w.markers[w.target],g=w.gates[w.target],goal=m||g;
  text('timer',clock(w.limit?Math.ceil(Math.max(0,w.limit-w.elapsed)):w.elapsed));
  text('phase',replay?'回放':w.limit?'剩餘':'時間');
  text('speed',(Math.hypot(p.vx,p.vz)*3.6).toFixed(1));
  text('alt',p.y.toFixed(1));text('course',String(Math.round(360+p.yaw*180/Math.PI)%360));
  text('north','北 ↑ · 西風 '+w.wind+' m/s');
  text('cam',({fpv:'機頭',chase:'跟拍',top:'俯視',stereo:'雙目'})[camera]+' C');
  text('assist',w.craft==='wing'?'固定翼':assists[w.assist]+(w.mode==='race'?' · 鎖定':' M'));
  el('assist').disabled=w.craft==='wing'||w.mode==='race';
  let task='自由飛行',guide=w.craft==='wing'?'壓坡度轉彎 · 推桿俯衝':'W/S 前後 · A/D 側移 · ↑↓ 升降 · ←→ 轉向',progress=0;
  if(goal){
    const dx=goal.x-p.x,dz=goal.z-p.z,d=Math.hypot(dx,dz);
    const bearing=angle(Math.atan2(dx,-dz)-p.yaw)*180/Math.PI;
    let turn=d<.8?'已到位':Math.abs(bearing)<8?'正前方':(bearing>0?'右轉 ':'左轉 ')+Math.round(Math.abs(bearing))+'°';
    let height=goal.y-p.y;
    guide=turn+' · '+d.toFixed(1)+' m · '+(Math.abs(height)<.5?'保持高度':(height>0?'升 ':'降 ')+Math.abs(height).toFixed(1)+' m');
    if(m){
      task=(w.target+1)+'/'+w.markers.length+'　'+m.label;
      progress=w.hold/m.hold;
      if(d<=m.r&&Math.abs(height)<(m.type==='land'?.12:1)){
        guide=m.type==='spin'?'保持位置，按住 ← 或 →　'+Math.floor(progress*360)+'°':'放開方向桿，停穩 '+Math.max(0,m.hold-w.hold).toFixed(1)+' 秒';
      }else if(m.type==='land'&&d>m.r)guide=turn+' · '+d.toFixed(1)+' m · 先回坪再降落';
      else if(m.type==='land')guide='慢慢下降至地面 · '+p.y.toFixed(1)+' m';
    }else if(w.mode==='soccer'){task='藍 '+w.score[0]+'　︰　'+w.score[1]+' 紅';guide='穿紅環得分 · '+guide;progress=w.score[0]/3;}
    else{
      task='穿門 '+(w.target+1)+' / '+w.gates.length;progress=w.target/w.gates.length;
      if((p.x-g.x)*Math.sin(g.yaw)-(p.z-g.z)*Math.cos(g.yaw)>=0)guide='已飛過門面，先退回入口再穿門';
    }
  }else if(w.mode!=='free'){task='完成';guide='';progress=1;}
  text('task',task);text('guide',guide);el('progress').hidden=!goal;el('progress').value=clamp(progress,0,1);
  text('notice',w.hintUntil>w.elapsed&&!replay?w.lastHint:'');
  text('peers',w.mode!=='soccer'&&w.bots.length?'同場 '+(w.bots.length+1)+' 人\n'+w.bots.slice(0,4).map(b=>b.pilot+' · '+(b.finished?'完成 '+b.time.toFixed(1)+' s':b.target+' 站')).join('\n'):'');
  radar(w,goal);
}
