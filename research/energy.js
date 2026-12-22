// A steady, level flight experiment. All simulated packs, limits and coefficients
// below are hypothetical. Manufacturer references supply scale only.
export const PACKS = Object.freeze({
  lipo: Object.freeze({label:'鋰聚合物', labelEn:'LiPo', whKg:155, resistance:0.019}),
  liion: Object.freeze({label:'鋰離子', labelEn:'Li-ion', whKg:205, resistance:0.036}),
  experimental: Object.freeze({label:'實驗型矽負極', labelEn:'Experimental Si anode', whKg:340, resistance:0.066})
})

export const ENERGY_DEFAULTS = Object.freeze({
  pack:'liion', packKg:1.5, payloadKg:0.5, minutes:20, speed:5, wind:2, altitudeM:100, tempC:25
})

export const ENERGY_SOURCES = [
  {title:'DJI FPV · 44.4 Wh / ≈295 g ≈ 151 Wh/kg (pack)', url:'https://repair.dji.com/help/content?customId=en-us03400006564&lang=en&re=US&spaceId=34'},
  {title:'Molicel INR-21700-P45B · 242 Wh/kg (cell)', url:'https://www.molicel.com/wp-content/uploads/INR21700P45B_1.4_Product-Data-Sheet-of-INR-21700-P45B-80109.pdf'},
  {title:'Amprius · 500 Wh/kg (experimental cell, 2023)', url:'https://amprius.com/the-all-new-amprius-500-wh-kg-battery-platform-is-here/'},
  {title:'Zeng, Xu & Zhang · Rotary-wing propulsion power', url:'https://arxiv.org/abs/1804.02238'},
  {title:'NASA Glenn · Atmospheric pressure and density', url:'https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/earth-atmosphere-equation-metric/'},
  {title:'PyBaMM · Thévenin equivalent circuit and thermal model', url:'https://docs.pybamm.org/en/stable/source/api/models/equivalent_circuit/thevenin.html'}
]

export const ENERGY_METHOD = {
  zh:'以 3.2 kg 六旋翼機體加上電池與酬載，依氣壓、氣溫及相對風速估算定高飛行的誘導功率、槳葉功率與機身阻力。全程採等速，正風速代表逆風。電池組比能量乘質量得到 Wh，除以標稱 22.2 V 得到 Ah。每秒由開路電壓與內阻求負載電流，累計電量、I²R 熱損與散熱。保留 20% 電量，遇低壓、過熱或供電不足提前截止。各組比能量、內阻及門檻均為教學假設。廠商單顆電芯數據僅供比較，整組另含結構與電路。未納入爬升、轉彎、陣風或老化，不能用於實際放飛決策。',
  en:'A 3.2 kg hexacopter plus pack and payload flies level at constant speed. Pressure, temperature and airspeed (positive wind = headwind) determine induced, blade profile and drag power. Pack Wh/kg × mass gives Wh, divided by 22.2 V for Ah. A one-second resistive circuit model tracks charge, voltage sag, I²R loss and cooling. The scenario reserves 20% charge, subject to earlier voltage, temperature or power limits. Pack values and limits are assumptions. Manufacturer cell data exclude pack structure and electronics. Climbs, turns, gusts and aging are omitted. For study only, never for flight dispatch.'
}

const limits = {
  packKg:[0.1,10], payloadKg:[0,30], minutes:[0,240], speed:[0,35],
  wind:[-25,25], altitudeM:[-500,6500], tempC:[-30,55]
}

function normalize(input) {
  const key = input?.pack
  const config = {pack:typeof key === 'string' && Object.hasOwn(PACKS,key) ? key : ENERGY_DEFAULTS.pack}
  for (const [name,[min,max]] of Object.entries(limits)) {
    const raw = input?.[name]
    const n = typeof raw === 'string' && raw.trim() ? Number(raw) : raw
    config[name] = Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : ENERGY_DEFAULTS[name]
  }
  return config
}

function rotorDemand({packKg,payloadKg,speed,wind,altitudeM,tempC}) {
  const totalMassKg = 3.2 + packKg + payloadKg
  const airSpeed = Math.abs(speed + wind)
  const pressurePa = 101325 * (1 - 2.25577e-5 * altitudeM) ** 5.25588
  const airDensity = pressurePa / (287.05 * (273.15 + tempC))
  const diskArea = 6 * Math.PI * (0.381 / 2) ** 2
  const dragN = 0.5 * airDensity * 0.10 * airSpeed ** 2
  const thrustN = Math.hypot(totalMassKg * 9.80665, dragN)
  const inducedVelocity = Math.sqrt(thrustN / (2 * airDensity * diskArea))
  const x = 0.5 * (airSpeed / inducedVelocity) ** 2
  // Rationalized forward-flight factor avoids cancellation at large x.
  const inducedW = 1.15 * thrustN * inducedVelocity / Math.sqrt(Math.hypot(1,x) + x)
  const profileW = 65 * (airDensity / 1.225) * (1 + 3 * (airSpeed / 125) ** 2)
  const dragW = dragN * airSpeed
  const powerW = (inducedW + profileW + dragW) / 0.86 + 18
  return {totalMassKg,airSpeed,airDensity,inducedW,profileW,dragW,powerW}
}

// OCV = 6 × (3.2 + SOC) volts. Its integral from 0 to 1 is 22.2 V.
// Thus charge fraction and remaining chemical energy fraction differ.
const reserve = 0.20
const nominalV = 22.2
const ocv = soc => 19.2 + 6 * soc

export function simulateEnergy(input = {}) {
  const config = normalize(input)
  const pack = PACKS[config.pack]
  const rotor = rotorDemand(config)
  const {powerW} = rotor
  const nominalWh = pack.whKg * config.packKg
  const capacityAh = nominalWh / nominalV
  const coulombs = capacityAh * 3600
  const heatCapacity = 900 * config.packKg // J/K
  const cooling = 4 * (config.packKg / 1.5) ** (2/3) // W/K
  const requested = config.minutes * 60
  const series = []

  function state(seconds, soc, tempC) {
    // Reference resistance in ohms at 1.5 kg, 25 °C and full charge.
    const resistance = pack.resistance * (1.5 / config.packKg) *
      (1 + 0.018 * Math.max(0,25-tempC)) * (1 + 0.35 * (1-soc) ** 2)
    const openCircuitV = ocv(soc)
    const discriminant = openCircuitV ** 2 - 4 * resistance * powerW
    // No real operating point means an open circuit and no delivered power.
    const currentA = discriminant < 0 ? 0 : 2 * powerW / (openCircuitV + Math.sqrt(discriminant))
    const voltageV = openCircuitV - currentA * resistance
    const cutoff = discriminant < 0 ? 'power' : voltageV <= 18 ? 'voltage' :
      tempC >= 60 ? 'thermal' : soc <= 0 ? 'empty' : null
    return {seconds,soc,tempC,openCircuitV,resistance,currentA,voltageV,cutoff}
  }

  function step(s, dt) {
    // Solve P = I × (OCV_mid − I R) using the smaller root. With linear
    // OCV, this conserves chemical energy = terminal energy + I²R loss.
    const rMid = s.resistance + 3 * dt / coulombs
    const d = s.openCircuitV ** 2 - 4 * rMid * powerW
    const amps = 2 * powerW / (s.openCircuitV + Math.sqrt(Math.max(0,d)))
    const heatW = amps ** 2 * s.resistance
    const deltaC = (config.tempC + heatW / cooling - s.tempC) * -Math.expm1(-cooling * dt / heatCapacity)
    return state(s.seconds + dt, Math.max(0,s.soc - amps * dt / coulombs), s.tempC + deltaC)
  }

  function snapshot(s) {
    const {seconds,soc,tempC,openCircuitV,currentA,voltageV,resistance} = s
    const remainingWh = capacityAh * soc * (19.2 + 3 * soc)
    const usedWh = Math.max(0, nominalWh - remainingWh)
    const deliveredWh = powerW * seconds / 3600
    return {minutes:seconds/60,soc,tempC,powerW,openCircuitV,voltageV,currentA,
      lossW:currentA**2*resistance,remainingWh,usedWh,deliveredWh,lossWh:Math.max(0,usedWh-deliveredWh)}
  }

  // Locate a cutoff or reserve crossing within one second. Using a fixed
  // time grid keeps endurance independent of the requested mission length.
  function crossing(s, reached) {
    let lo = 0, hi = 1
    for (let i=0; i<32; i++) {
      const dt = (lo + hi) / 2
      if (reached(step(s,dt))) hi = dt
      else lo = dt
    }
    return step(s,hi)
  }

  let s = state(0,1,config.tempC)
  let reserveAt
  let mission = requested === 0 ? s : null
  series.push(snapshot(s))
  while (!s.cutoff) {
    let next = step(s,1)
    if (next.cutoff) next = crossing(s,p => p.cutoff)
    if (reserveAt == null && next.soc <= reserve) {
      reserveAt = crossing(s,p => p.soc <= reserve).seconds
    }
    if (!mission && requested <= next.seconds) {
      mission = requested === next.seconds ? next : step(s,requested-s.seconds)
    }
    s = next
    if (!mission && !s.cutoff && s.seconds % 10 === 0) series.push(snapshot(s))
  }

  mission ??= s
  const end = snapshot(mission)
  if (mission.seconds > 0) series.push(end)
  const reason = mission.cutoff || (mission.soc + 1e-10 < reserve ? 'reserve' : 'ok')
  return {pack,config,...rotor,nominalWh,capacityAh,...end,reserve,
    reserveMinutes:(reserveAt ?? s.seconds) / 60, enduranceMinutes:s.seconds / 60,
    elapsedMinutes:end.minutes, feasible:reason === 'ok', reason, cutoffReason:s.cutoff, series}
}
