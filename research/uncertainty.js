import {ENERGY_DEFAULTS, simulateEnergy} from './energy.js'

// Restart Mulberry32 on each run so comparisons use the same perturbations.
const seed = 20261115
const trials = 100

export function sampleUncertainty(config, page, routeMinutes) {
  let state = seed
  function uniform(radius) {
    state = (state + 0x6D2B79F5) >>> 0
    let n = Math.imul(state ^ (state >>> 15), state | 1)
    n ^= n + Math.imul(n ^ (n >>> 7), n | 61)
    const u = ((n ^ (n >>> 14)) >>> 0) / 4294967296
    return (2 * u - 1) * radius
  }
  const base = {...ENERGY_DEFAULTS, ...config}
  const minutes = page === 'explore' ? routeMinutes : base.minutes
  let passed = 0
  // Independent uniform offsets, clipped at physical/model bounds. Each row
  // records the inputs actually evaluated. The route itself stays fixed.
  const rows = Array.from({length:trials}, (_,index) => {
    const run = simulateEnergy({
      ...base, minutes,
      wind:Number(base.wind) + uniform(2),
      tempC:Number(base.tempC) + uniform(5),
      payloadKg:Math.max(0, Number(base.payloadKg) + uniform(0.1))
    })
    if (run.feasible) passed++
    const {reserveMinutes,enduranceMinutes,elapsedMinutes,soc,remainingWh,powerW,feasible,reason} = run
    return {trial:index+1, ...run.config, reserveMinutes,enduranceMinutes,elapsedMinutes,
      soc,remainingWh,powerW,feasible,reason}
  })
  // Linear sample quantiles at rank (N−1)p, retaining trial order for export.
  const sorted = rows.map(r => r.reserveMinutes).sort((a,b) => a-b)
  function quantile(p) {
    const rank = (trials-1)*p
    const i = Math.floor(rank)
    return sorted[i] + (rank-i) * (sorted[i+1]-sorted[i])
  }
  return {seed,trials,passed,p10:quantile(0.1),median:quantile(0.5),p90:quantile(0.9),rows}
}
