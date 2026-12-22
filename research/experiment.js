import {simulate,defaults,controls,chips} from './control.js';
import {simulateEnergy,ENERGY_DEFAULTS,PACKS} from './energy.js';
import {SURVEY_DEFAULTS,planSurvey} from './survey.js';

export const standard={...defaults,...ENERGY_DEFAULTS,...SURVEY_DEFAULTS};
export const options={pattern:{grid:'平行測繪|Parallel survey',cross:'交叉測繪|Crosshatch',rescue:'災後四點勘查|Four-site rescue survey'},
  chip:Object.fromEntries(chips.map(p=>[p.id,p.name+' · '+p.mhz+' MHz'])),
  pack:Object.fromEntries(Object.entries(PACKS).map(([k,p])=>[k,`${p.label} · ${p.whKg} Wh/kg|${p.labelEn} · ${p.whKg} Wh/kg`]))};
export const ranges={...Object.fromEntries(Object.entries(controls).map(([k,v])=>[k,[v.min,v.max,v.step]])),
  packKg:[.4,4,.1],payloadKg:[0,4,.1],minutes:[1,90,1],speed:[0,14,1],wind:[-6,12,1],altitudeM:[0,3500,100],tempC:[-10,40,1],
  height:[50,120,5],side:[20,80,5],front:[40,85,5],shutter:[100,2000,100]};
export const labels={
  pattern:'任務航線|Route',height:'離地高度|Height AGL',side:'旁向重疊|Side overlap',front:'航向重疊|Forward overlap',shutter:'快門|Shutter',
  chip:'飛控微控制器|Microcontroller',hz:'排程頻率|Task rate',work:'每次運算量|Cycles per job',step:'滾轉指令|Roll step',kp:'角速度 P 倍率|Rate P gain',delay:'額外延遲|Extra delay',noise:'感測雜訊|Sensor noise',disturbance:'外力擾動|Disturbance',
  pack:'電池組情境|Pack scenario',packKg:'電池質量|Pack mass',payloadKg:'酬載質量|Payload',minutes:'任務時長|Duration',speed:'地速|Ground speed',wind:'逆風分量|Headwind',altitudeM:'參考海拔|Elevation',tempC:'環境溫度|Ambient temp.'};
export const units={height:'m',side:'%',front:'%',hz:'Hz',work:'k cycles',step:'°',kp:'×',delay:'ms',noise:'×',disturbance:'×',packKg:'kg',payloadKg:'kg',minutes:'min',speed:'m/s',wind:'m/s',altitudeM:'m',tempC:'°C'};
export const fields={explore:['pattern','height','side','front','shutter','speed','pack','packKg','payloadKg'],control:Object.keys(defaults),energy:Object.keys(ENERGY_DEFAULTS)};
export function normalize(source,crew=false){
  const c={...standard,pattern:crew?'rescue':'grid'};
  for(const k of Object.keys(c)){
    const v=source[k];
    if(options[k]){if(Object.hasOwn(options[k],v)&&typeof v==='string')c[k]=v;continue;}
    if(v==null||v===''||!Number.isFinite(+v))continue;
    const [min,max,step]=ranges[k];
    c[k]=+Math.min(max,Math.max(min,min+step*Math.round((v-min)/step))).toFixed(3);
  }
  return c;
}
export function run(page,c,ground){
  if(page==='control'){
    const control=simulate(c),m=control.metrics;
    return {control,duration:6,stats:[
      ['追蹤誤差 RMS|Tracking RMSE',m.rmse,'°',2],['超越量|Overshoot',m.overshoot,'%',1],
      ['安定時間|Settling time',m.settling,'s',3],['排程負載|CPU demand',m.cpuPct,'%',1],
      ['有效頻率|Effective rate',m.effectiveHz,'Hz',1],['漏取樣率|Skipped jobs',m.missPct,'%',1],
      ['估測誤差 RMS|Estimator RMSE',m.estimateRmse,'°',3],['振動折疊頻率|Aliased tone',m.aliasHz,'Hz',1],
      ['上升時間|Rise time',m.rise,'s',3],['峰值角速度|Peak rate',m.peakRate,'°/s',1],['致動器飽和|Saturation',m.saturatedPct,'%',2]]};
  }
  if(page==='energy'){
    const e=simulateEnergy(c);
    return {energy:e,duration:e.elapsedMinutes,stats:[
      ['可用時間¹|Time to limit¹',e.reserveMinutes,'min',1],['截止時間|Cutoff',e.enduranceMinutes,'min',1],
      ['需求功率|Power demand',e.powerW,'W',0],['終點電量|End charge',100*e.soc,'%',1],
      ['起飛質量|Total mass',e.totalMassKg,'kg',1],['標稱能量|Nominal energy',e.nominalWh,'Wh',1],['終點溫度|Final temp.',e.tempC,'°C',1],
      ['內阻熱損|Heat loss',e.lossWh,'Wh',2],['實際模擬時間|Simulated time',e.elapsedMinutes,'min',2],
      ['電池容量|Capacity',e.capacityAh,'Ah',1],['空氣密度|Air density',e.airDensity,'kg/m³',3],['負載電壓|Loaded voltage',e.voltageV,'V',2]]};
  }
  const control=simulate(c),route=planSurvey({...c,speed:Math.max(3,c.speed)},ground,control.metrics.estimateRmse);
  const energy=simulateEnergy({...c,speed:Math.max(3,c.speed),minutes:route.seconds/60});
  const duration=energy.elapsedMinutes===0?0:Math.min(route.seconds,energy.elapsedMinutes*60+1e-8);
  return {energy,route,control,duration,stats:[
    ['規劃航程|Planned route',route.length/1000,'km',2],['規劃時長|Planned time',route.seconds/60,'min',1],
    ['影像覆蓋|Area imaged',duration?route.at(duration):0,'%',1],['終點電量|End charge',energy.soc*100,'%',1],
    ['地面解析度|GSD',route.gsd,'cm/px',2],['動態模糊|Motion smear',route.smear,'px',2],
    ['涵蓋觀測點|Sites imaged',route.hits.filter(t=>duration>0&&t<=duration).length,'/4',0],
    ['影像張數|Exposures',route.frames.filter(f=>duration>0&&f.t<=duration).length,'',0],
    ['單側誤差帶|Edge trim',route.margin,'m',2],['規劃爬升|Total ascent',route.climb,'m',1],
    ['飛至截止或返航|Time flown',duration/60,'min',1],['可用時間¹|Time to limit¹',energy.reserveMinutes,'min',1]]};
}
export const choices={explore:['pattern','height','side','front','speed','pack'],control:['chip','hz','work','kp','delay','noise'],energy:['pack','packKg','payloadKg','speed','wind','tempC']};
export function levels(k,c){
  if(options[k])return Object.keys(options[k]);
  const [min,max,step]=ranges[k];
  const delta=Math.max(1,Math.round((max-min)/6/step))*step;
  return [...new Set([-2,-1,0,1,2].map(i=>+Math.min(max,Math.max(k==='speed'&&c.pattern&&c.speed>=3?3:min,c[k]+i*delta)).toFixed(2)))];
}
export function csvOf(r){
  let headers,rows;
  if(r.route){
    headers=['time_s','east_m','height_m','south_m','along_x','along_z','captured'];
    rows=r.route.frames.map(p=>[p.t,p.x,p.y,p.z,p.dx,p.dz,+(r.duration>0&&p.t<=r.duration)]);
  }else if(r.energy){
    headers=Object.keys(r.energy.series[0]);rows=r.energy.series.map(s=>headers.map(k=>s[k]));
  }else{
    const s=r.control.series;headers=Object.keys(s);rows=s.time.map((_,i)=>headers.map(k=>s[k][i]));
    headers=['time_s','target_deg','roll_deg','estimate_deg','rate_deg_s','command','gyro_deg_s'];
  }
  return [headers,...rows].map(row=>row.join(',')).join('\r\n');
}

// Keep the on-disk schema independent of DOM and browser download APIs.
export function jsonOf(page,inputs,result,baseline,transcript,key,rows){
  const {route,...data}=result;
  if(route){
    const {first,at,...other}=route;
    data.route={...other,plannedFirstPhotoSeconds:Array.from(first),
      capturedPhotoSeconds:Array.from(first,t=>result.duration>0&&t<=result.duration?t:null),
      gridCellMetres:5};
  }
  return JSON.stringify({version:1,page,inputs,data,baseline,transcript,sweep:{key,rows}},null,1);
}
