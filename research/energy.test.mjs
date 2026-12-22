import test from 'node:test'
import assert from 'node:assert/strict'
import {simulateEnergy, ENERGY_DEFAULTS, PACKS} from './energy.js'

function near(value, expected, tolerance=1e-7) {
  assert.ok(Math.abs(value-expected) <= tolerance, [value,expected].join(' ≠ '))
}

test('repeatable partial input, invalid numbers and unknown chemistry fall back safely', () => {
  const config = Object.freeze({pack:'constructor', minutes:'20', tempC:NaN, wind:null, speed:Infinity})
  const run = simulateEnergy(config)
  assert.deepEqual(run.config,ENERGY_DEFAULTS)
  assert.deepEqual(run,simulateEnergy())
  assert.equal(run.feasible,true)
  assert.equal(run.reason,'ok')
})

test('pack energy, charge capacity and total mass have distinct units', () => {
  const a = simulateEnergy({packKg:1})
  const b = simulateEnergy({packKg:2})
  near(a.nominalWh, PACKS.liion.whKg)
  near(b.nominalWh, 2 * a.nominalWh)
  near(a.capacityAh * 22.2, a.nominalWh)
  near(a.totalMassKg, 3.2 + 1 + 0.5)
  near(b.totalMassKg, a.totalMassKg + 1)
  assert.ok(b.powerW > a.powerW)
  assert.ok(b.enduranceMinutes < 2 * a.enduranceMinutes)
})

test('equal pack mass keeps rotor demand fixed while chemistry affects endurance and losses', () => {
  const [low,mid,high] = ['lipo','liion','experimental'].map(pack => simulateEnergy({pack}))
  near(low.powerW,mid.powerW)
  near(mid.powerW,high.powerW)
  assert.ok(low.enduranceMinutes < mid.enduranceMinutes && mid.enduranceMinutes < high.enduranceMinutes)
  assert.ok(low.lossWh < mid.lossWh && mid.lossWh < high.lossWh)
})

test('hover uses relative airspeed, density and payload', () => {
  const base = {speed:0,wind:0,altitudeM:0,tempC:15}
  const hover = simulateEnergy(base)
  near(hover.airDensity,1.225,0.001)
  near(hover.dragW,0)
  near(simulateEnergy({...base,speed:8,wind:-8}).powerW,hover.powerW)
  near(simulateEnergy({...base,speed:4,wind:4}).powerW,simulateEnergy({...base,speed:8}).powerW)
  const mountain = simulateEnergy({...base,altitudeM:3500})
  assert.ok(mountain.airDensity < hover.airDensity && mountain.powerW > hover.powerW)
  assert.ok(simulateEnergy({...base,payloadKg:1}).powerW > hover.powerW)
})

test('fractional duration, sag, heat, energy conservation and monotone time series', () => {
  const minutes = 17.035
  const run = simulateEnergy({minutes})
  near(run.elapsedMinutes,minutes)
  near(run.series.at(-1).minutes,minutes)
  near(run.series[0].remainingWh,run.nominalWh)
  near(run.series[0].soc,1)
  assert.ok(run.tempC > run.config.tempC)
  for (const [index,p] of run.series.entries()) {
    assert.ok(p.openCircuitV > p.voltageV)
    near(p.voltageV * p.currentA,p.powerW)
    near(p.currentA * (p.openCircuitV-p.voltageV),p.lossW)
    near(p.deliveredWh,p.powerW * p.minutes / 60)
    near(p.usedWh,p.deliveredWh + p.lossWh)
    near(p.remainingWh + p.usedWh,run.nominalWh)
    if (index === 0) continue
    const prev = run.series[index-1]
    assert.ok(p.minutes > prev.minutes && p.soc < prev.soc && p.lossWh > prev.lossWh)
  }
})

test('reserve is a charge threshold, endurance is a separate physical cutoff', () => {
  const initial = simulateEnergy({minutes:0})
  assert.equal(initial.series.length,1)
  near(initial.usedWh,0)
  const border = simulateEnergy({minutes:initial.reserveMinutes})
  near(border.soc,0.2)
  assert.equal(border.feasible,true)
  const late = simulateEnergy({minutes:initial.reserveMinutes+0.1})
  assert.equal(late.reason,'reserve')
  assert.equal(late.feasible,false)
  const long = simulateEnergy({minutes:240})
  near(long.elapsedMinutes,initial.enduranceMinutes)
  near(long.series.at(-1).minutes,long.elapsedMinutes)
  assert.equal(long.reason,'empty')
  near(long.soc,0)
  near(long.lossWh+long.deliveredWh,long.nominalWh)
})

test('voltage and thermal limits can stop flight with charge still in reserve', () => {
  for (const [input,reason] of [[{packKg:0.4},'voltage'],[{tempC:55,wind:15},'thermal']]) {
    const run = simulateEnergy(input)
    assert.equal(run.reason,reason)
    assert.equal(run.feasible,false)
    assert.ok(run.soc > run.reserve)
    near(run.reserveMinutes,run.enduranceMinutes)
    near(run.elapsedMinutes,run.enduranceMinutes)
    if (reason === 'voltage') near(run.voltageV,18)
    else near(run.tempC,60)
  }
})

test('infeasible constant power at t=0 yields an open circuit and finite outputs', () => {
  const run = simulateEnergy({packKg:0.1,payloadKg:30})
  assert.equal(run.reason,'power')
  assert.equal(run.feasible,false)
  assert.equal(run.series.length,1)
  near(run.elapsedMinutes,0)
  near(run.currentA,0)
  near(run.usedWh,0)
  assert.ok(Object.values(run.series[0]).every(Number.isFinite))
})
