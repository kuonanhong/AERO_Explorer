import test from 'node:test'
import assert from 'node:assert/strict'
import {sampleUncertainty} from './uncertainty.js'

test('repeatable draws, ordered quantiles and mixed outcomes near reserve', () => {
  const config = Object.freeze({minutes:38, payloadKg:0.5, tempC:25, wind:2})
  const run = sampleUncertainty(config,'energy',1)
  assert.deepEqual(run,sampleUncertainty(config,'energy',2))
  assert.equal(run.trials,100)
  assert.equal(run.rows.length,100)
  assert.ok(run.p10 < run.median && run.median < run.p90)
  assert.ok(run.passed > 0 && run.passed < 100)
  assert.equal(run.passed,run.rows.filter(r=>r.feasible).length)
  const values = run.rows.map(r=>r.reserveMinutes).sort((a,b)=>a-b)
  assert.ok(Math.abs(run.median-(values[49]+values[50])/2) < 1e-10)
  run.rows.forEach((r,i)=>{
    assert.equal(r.trial,i+1)
    assert.equal(r.minutes,38)
    assert.ok(r.wind>=0 && r.wind<=4 && r.tempC>=20 && r.tempC<=30)
    assert.ok(r.payloadKg>=0.4 && r.payloadKg<=0.6)
  })
})

test('explore fixes fractional route duration and clips negative payload draws', () => {
  const run = sampleUncertainty({payloadKg:0,minutes:1},'explore',150.25)
  assert.equal(run.passed,0)
  assert.ok(run.rows.every(r=>r.minutes===150.25 && r.payloadKg>=0 && r.payloadKg<=0.1))
  assert.ok(run.rows.some(r=>r.payloadKg===0))
  assert.ok(run.rows.some(r=>r.payloadKg>0))
})
