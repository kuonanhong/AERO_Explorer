import test from 'node:test';
import assert from 'node:assert/strict';
import {start,step,crossing,sample,report,result,venues,subjects} from './flight.js';
const base={craft:'camera',mode:'exam',subject:'basic',map:'school',assist:'position',sensitivity:1,expo:0,wind:0,difficulty:'club',weather:'clear'};
const level={roll:0,pitch:0,throttle:0,yaw:0};
function fly(w,cmd,seconds){
  for(let n=0;n<seconds*100;n++)step(w,{...level,...cmd},.01);
}

test('Race scoring requires forward crossing inside each gate, on all maps',()=>{
  for(const map of Object.keys(venues)){
    const w=start({...base,mode:'race',map});
    for(const g of w.gates){
      const x=Math.sin(g.yaw), z=-Math.cos(g.yaw);
      const before={x:g.x-x,y:g.y,z:g.z-z}, after={x:g.x+x,y:g.y,z:g.z+z};
      assert.equal(crossing(after,before,g),Infinity);
      assert.ok(crossing(before,after,g)<1e-6);
      assert.ok(crossing({...before,y:g.y+5},{...after,y:g.y+5},g)>g.r);
      Object.assign(w.player,{x:g.x-.02*x,y:g.y,z:g.z-.02*z,yaw:g.yaw,vx:6*x,vz:6*z});
      fly(w,{pitch:.6},.03);
    }
    assert.equal(w.end,'全程完賽');assert.equal(w.splits.length,w.gates.length);
    assert.equal(sample(w.trace,w.trace.at(-1)[0]).target,w.gates.length);
  }
});
test('Ordinary pilot input clears the first gate, then motion can be replayed',()=>{
  const w=start({...base,craft:'five',map:'forest',mode:'race'});
  fly(w,{pitch:1},1.45);fly(w,{},.75);
  assert.equal(w.target,1);
  assert.ok(sample(w.trace,1.8).z<13);assert.ok(sample(w.trace,.5).z>13);
  w.end='結束練習';assert.equal(result(w).completed,false);
});
test('Position, heading and dwell criteria can be satisfied for every assessment',()=>{
  for(const subject of Object.keys(subjects)){
    const w=start({...base,subject});
    for(const m of w.markers){
      Object.assign(w.player,{x:m.x,y:m.y,z:m.z});
      if(m.type==='spin'){
        fly(w,{yaw:1},1);fly(w,{yaw:-1},1);
        assert.equal(m.done,false);
        fly(w,{yaw:1},4);
      }else fly(w,{},m.hold+.03);
      assert.equal(m.done,true);
    }
    assert.equal(w.end,'任務完成');assert.equal(result(w).score,100);
  }
});
test('Rescue reports block flight until a decision and affect the debrief',()=>{
  const w=start({...base,mode:'rescue',route:'321',craft:'hexa'});
  assert.equal(w.markers[1].label,'臨時集結點');
  for(const m of w.markers){
    Object.assign(w.player,{x:m.x,y:m.y,z:m.z});
    fly(w,{},m.hold+.05);
    if(m.type==='report'){
      assert.equal(w.question,m);const t=w.elapsed;
      fly(w,{throttle:1},1);assert.equal(w.elapsed,t);
      report(w,w.target!==2);
    }
  }
  const r=result(w);assert.ok(r.completed);assert.equal(r.score,90);assert.equal(r.errors,1);
});
test('Soccer opponent scores independently and a match ends at three',()=>{
  const w=start({...base,mode:'soccer',craft:'ball'});
  w.player.x=8;
  fly(w,{},90);
  assert.equal(w.score[1],3);assert.equal(w.end,'紅隊獲勝');
  const end=w.trace.at(-1)[0];
  assert.deepEqual(sample(w.trace,end).extra.slice(-2),w.score);
  assert.equal(sample(w.trace,end-.001).extra.at(-1),2);
});
test('Free flight never exceeds its envelope or silently wins by timeout',()=>{
  const w=start({...base,mode:'free',wind:4});
  fly(w,{pitch:1,throttle:1},220);
  assert.ok(w.player.y<=28&&w.player.z>=-55&&w.player.x<=52);
  assert.equal(w.end,'');assert.equal(result(w).score,null);assert.ok(w.trace.length<=3600);
});
