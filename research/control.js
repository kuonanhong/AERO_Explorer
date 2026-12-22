// ST product-page headline specifications. Clock is a maximum, not a measured throughput.
const st = 'https://www.st.com/en/microcontrollers-microprocessors/';
export const chips = [
  {id:'f405', name:'STM32F405RG', mhz:168, core:'Cortex-M4', flashKB:1024, ramKB:192, url:st+'stm32f405rg.html'},
  {id:'f765', name:'STM32F765ZI', mhz:216, core:'Cortex-M7', flashKB:2048, ramKB:512, url:st+'stm32f765zi.html'},
  {id:'h743', name:'STM32H743ZI', mhz:480, core:'Cortex-M7', flashKB:2048, ramKB:1024, url:st+'stm32h743zi.html'}
];
export const references = [
  ...chips.map(c => ({title:'STMicroelectronics · '+c.name, url:c.url})),
  {title:'ArduPilot · Copter Attitude Control', url:'https://ardupilot.org/dev/docs/apmcopter-programming-attitude-control-2.html'},
  {title:'AHRS · Complementary Filter', url:'https://ahrs.readthedocs.io/en/latest/filters/complementary.html'},
  {title:'MathWorks · Step response characteristics', url:'https://www.mathworks.com/help/control/ref/dynamicsystem.stepinfo.html'}
];
export const defaults = {chip:'f405', hz:500, work:100, step:20, kp:1, delay:2, noise:1, disturbance:1};
export const controls = {
  hz:{min:100,max:2000,step:100}, work:{min:20,max:300,step:10}, step:{min:5,max:40,step:5},
  kp:{min:0.3,max:2,step:0.1}, delay:{min:0,max:20,step:1}, noise:{min:0,max:3,step:0.1},
  disturbance:{min:0,max:3,step:0.1}
};
export const method = {
  zh:'單軸剛體採一階馬達、角度 P 外環及角速度 PID 內環，飽和時限制積分。互補濾波融合陀螺儀與重力方向。0.5 秒施加階躍，3 至 3.2 秒加入擾動。上升時間取 10–90%，超越量與 ±2% 安定時間均取擾動前，最後須在帶內至少 0.1 秒。曲線與均方根誤差採 200 Hz。單一任務以上限時脈執行，忙碌時跳過新取樣，負載可超過 100%。混疊欄顯示 90 Hz 振動在有效取樣率下的折疊頻率。晶片規格取自 ST，工作量、延遲及機體參數均為教學假設，沒有實測跑分或實機調參效力。',
  en:'A one-axis rigid body with motor lag, an outer angle P loop, a rate PID with anti-windup and complementary gyro/gravity fusion. The step starts at 0.5 s and the torque pulse lasts from 3 to 3.2 s. Rise (10–90%), overshoot and ±2% settling use the pre-pulse window, with at least 0.1 s in band at the end. Plots and RMSE use 200 Hz. A single job runs at maximum clock and skips releases while busy. Offered load can exceed 100%. The folded frequency is a 90 Hz tone sampled at the effective rate. Only chip specifications come from ST. Workload, latency and airframe values are illustrative, with no hardware benchmarks or aircraft tuning claims.'
};

const rad = Math.PI / 180;
const duration = 6, plotHz = 200, stepTime = 0.5, pulseStart = 3, pulseEnd = 3.2, toneHz = 90;
const clamp = (x, lo, hi) => Math.min(hi,Math.max(lo,x));
function settings(input) {
  const c = {chip:chips.some(p => p.id === input?.chip) ? input.chip : defaults.chip};
  for (const [key,{min,max,step}] of Object.entries(controls)) {
    const raw = input?.[key];
    const n = typeof raw === 'number' || (typeof raw === 'string' && raw.trim()) ? Number(raw) : NaN;
    c[key] = Number.isFinite(n) ? Number((min + step*Math.round((clamp(n,min,max)-min)/step)).toFixed(2)) : defaults[key];
  }
  return c;
}
function performanceMetrics(series, amplitude) {
  let error2 = 0, sensor2 = 0, peakRate = 0, peak = 0, lastOutside = stepTime;
  let ten = null, ninety = null;
  for (let i=0; i<series.time.length; i++) {
    const t = series.time[i], a = series.angle[i];
    error2 += (a-series.target[i])**2;
    sensor2 += (a-series.estimate[i])**2;
    peakRate = Math.max(peakRate,Math.abs(series.speed[i]));
    if (t < stepTime || t >= pulseStart) continue;
    if (ten === null && a >= 0.1*amplitude) ten = t;
    if (ninety === null && a >= 0.9*amplitude) ninety = t;
    peak = Math.max(peak,a);
    if (Math.abs(a-amplitude) > 0.02*amplitude) lastOutside = t;
  }
  const settledAt = lastOutside + 1/plotHz;
  return {
    rmse:Math.sqrt(error2/series.time.length), estimateRmse:Math.sqrt(sensor2/series.time.length),
    overshoot:Math.max(0,100*(peak/amplitude-1)), peakRate,
    rise:ninety === null ? null : ninety-ten,
    settling:settledAt > pulseStart-0.1 ? null : settledAt-stepTime
  };
}

export function simulate(input = {}) {
  const config = settings(input);
  const {hz,work,step,kp,delay,noise,disturbance} = config;
  const {mhz} = chips.find(c => c.id === config.chip);
  // One periodic, non-preemptive job. Skip a release if its predecessor is still computing.
  // kcycles / MHz = ms. The transport delay is external to the CPU.
  const execution = work / (1000*mhz);
  const stride = Math.ceil(work*hz / (1000*mhz)), effectiveHz = hz/stride;
  const period = 1/effectiveHz, latency = execution + delay/1000;
  const series = {time:[],target:[],angle:[],estimate:[],speed:[],command:[],gyro:[]};
  let seed = 0x70ab3105;
  function jitter() {
    seed = (Math.imul(1664525,seed)+1013904223) >>> 0;
    return 2*seed/4294967296-1;
  }

  // SI units inside the model. The idealized accelerometer sees gravity and noise only.
  const J=0.024, damping=0.032, maxTorque=0.75, motorLag=0.035;
  const lambda=damping/J, mu=1/motorLag;
  let angle=0, speed=0, motor=0, command=0, load=0, saturated=0;
  function propagate(dt) {
    // Exact zero-order-hold solution for J*ω' = maxTorque*m + load − damping*ω,
    // m' = (command − m)/motorLag, φ' = ω. Split on every command and load edge.
    if (dt <= 0) return;
    const steady = (maxTorque*command + load)/damping;
    const b = maxTorque*(motor-command)/(J*(lambda-mu));
    const a = speed-steady-b;
    const em = Math.expm1(-mu*dt), ed = Math.expm1(-lambda*dt);
    angle += steady*dt - a*ed/lambda - b*em/mu;
    speed += a*ed + b*em;
    motor += (motor-command)*em;
    if (Math.abs(command) >= 1) saturated += dt;
  }
  let gyro=0, estimate=0, lastGyro=0, derivative=0, integral=0;
  function sample(t, target) {
    const bias = 0.25, vibration = 3.5*Math.sin(2*Math.PI*toneHz*t+0.2);
    gyro = speed + noise*rad*(bias + vibration + 0.85*jitter());
    const ay = Math.sin(angle) + noise*0.022*jitter();
    const az = Math.cos(angle) + noise*0.022*jitter();
    if (t > 0) {
      const predicted = estimate + 0.5*period*(gyro+lastGyro);
      const residual = Math.atan2(ay,az)-predicted;
      estimate = predicted + (1-Math.exp(-period/0.4))*Math.atan2(Math.sin(residual),Math.cos(residual));
      // D on the measured rate avoids derivative kick from the reference step.
      derivative += (1-Math.exp(-period/0.012))*((gyro-lastGyro)/period - derivative);
    }
    lastGyro = gyro;
    const rateGoal = clamp(6.2*(target-estimate), -Math.PI, Math.PI);
    const error = rateGoal - gyro, pd = 0.86*kp*error - 0.012*derivative;
    const trial = clamp(integral + 1.45*error*period,-0.3,0.3);
    if (Math.abs(pd+trial) <= 1 || (pd+trial)*error < 0) integral = trial;
    return clamp(pd+integral,-1,1);
  }

  // Merge independent clocks. A 200 Hz display must not quantize control or CPU latency.
  const queue = [];
  let t = 0, nextSample = 0, nextPlot = 0, nextOutput = 0, edge = 0;
  const events = [stepTime,pulseStart,pulseEnd,Infinity], eps = 1e-11;
  while (nextPlot <= duration*plotHz) {
    const senseTime = nextSample*period, plotTime = nextPlot/plotHz;
    const outTime = nextOutput < queue.length ? nextOutput*period+latency : Infinity;
    const now = Math.min(senseTime,plotTime,outTime,events[edge]);
    propagate(now-t);
    t = now;
    if (events[edge] <= t+eps) {
      if (edge === 1) load = -0.16*disturbance;
      if (edge === 2) load = 0;
      edge++;
    }
    const target = edge > 0 ? step : 0;
    if (outTime <= t+eps) command = queue[nextOutput++];
    if (senseTime <= t+eps) {
      queue.push(sample(senseTime,target*rad));
      nextSample++;
    }
    if (plotTime <= t+eps) {
      series.time.push(plotTime);
      series.target.push(target);
      series.angle.push(angle/rad);
      series.estimate.push(estimate/rad);
      series.speed.push(speed/rad);
      series.command.push(command);
      series.gyro.push(gyro/rad);
      nextPlot++;
    }
  }
  const metrics = {
    ...performanceMetrics(series,step), cpuPct:100*execution*hz, effectiveHz,
    missPct:100*(1-1/stride), aliasHz:Math.abs(toneHz-effectiveHz*Math.round(toneHz/effectiveHz)),
    saturatedPct:100*saturated/duration
  };
  return {series,metrics,config};
}
