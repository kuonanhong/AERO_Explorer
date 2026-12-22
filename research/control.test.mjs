import test from 'node:test';
import assert from 'node:assert/strict';
import {chips, simulate} from './control.js';

test('a repeatable six-second trace captures the step, latency, and motor inertia', () => {
  const input = {delay:20, noise:0, disturbance:0};
  const {series:s} = simulate(input);
  assert.equal(s.time.length,1201);
  assert.equal(s.time.at(-1),6);
  assert.equal(s.target[99],0);
  assert.equal(s.target[100],20);
  assert.ok(s.angle.slice(0,105).every(x => x === 0));
  assert.equal(s.command[104],0);
  assert.equal(s.command[105],1);
  // A zero-lag actuator would already rotate at >7°/s by this point.
  assert.ok(s.speed[105]>0 && s.speed[105]<1);
  assert.deepEqual(simulate({noise:2}),simulate({noise:2}));
});

test('the measured step window is isolated from the later torque pulse', () => {
  const base = simulate({noise:0,disturbance:0,step:40});
  const hit = simulate({noise:0,disturbance:3,step:40});
  assert.deepEqual(hit.series.angle.slice(0,601),base.series.angle.slice(0,601));
  assert.ok(hit.series.angle[640] < base.series.angle[640]-2);
  assert.ok(Math.abs(hit.series.angle.at(-1)-40)<0.1);
  assert.ok(hit.metrics.rmse > base.metrics.rmse);
  for (const m of ['rise','settling','overshoot']) assert.equal(hit.metrics[m],base.metrics[m]);
  assert.ok(hit.metrics.rise > 0 && hit.metrics.rise < hit.metrics.settling);
  assert.ok(hit.metrics.saturatedPct > 0 && hit.metrics.saturatedPct < 10);
});

test('the scheduler distinguishes offered load, completed samples, and folding', () => {
  const exact = simulate({chip:'f405',hz:600,work:280}).metrics;
  assert.equal(exact.missPct,0);
  assert.equal(exact.effectiveHz,600);
  const slow = simulate({chip:'f405',hz:2000,work:300}).metrics;
  const fast = simulate({chip:'h743',hz:2000,work:300}).metrics;
  assert.ok(slow.cpuPct>350 && slow.cpuPct<360);
  assert.equal(slow.effectiveHz,500);
  assert.equal(slow.missPct,75);
  assert.equal(fast.effectiveHz,1000);
  assert.equal(fast.missPct,50);
  assert.equal(simulate({hz:100}).metrics.aliasHz,10);
  assert.equal(simulate({hz:200}).metrics.aliasHz,90);
});

test('stress settings stay finite and can fail to settle', () => {
  for (const chip of chips) {
    const {series, metrics} = simulate({
      chip:chip.id, hz:100, work:300, delay:20, noise:3, kp:2, disturbance:3, step:40
    });
    for (const a of Object.values(series)) {
      assert.equal(a.length,series.time.length);
      assert.ok(a.every(Number.isFinite));
    }
    assert.ok(series.command.every(x => Math.abs(x)<=1));
    assert.equal(metrics.settling,null);
    assert.ok(metrics.overshoot > 0 && metrics.saturatedPct > 15);
  }
});

test('invalid external configuration cannot create a broken sampling clock', () => {
  const {config,metrics} = simulate({hz:0,work:Infinity,chip:'unknown',step:1e9,delay:'bad',noise:null});
  assert.equal(config.hz,100);
  assert.equal(config.step,40);
  assert.equal(config.chip,'f405');
  assert.ok(Number.isFinite(metrics.rmse) && metrics.effectiveHz>0);
});
