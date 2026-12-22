import {chips,method,references} from './control.js';
import {ENERGY_METHOD,ENERGY_SOURCES} from './energy.js';
export const explainReason={
  ok:'全程達到預留目標|Reserve met',
  reserve:'完成時低於預留電量|Below reserve at finish',
  voltage:'負載電壓過低，模擬截止|Low voltage cutoff',
  power:'電池組無法供應需求功率|Pack cannot supply demand',
  thermal:'達熱模型上限，模擬截止|Thermal cutoff',
  empty:'電量耗盡|Depleted'
};
export function narration(page,c,r,lang){
  const en=lang==='en',v=(n,p=1)=>n.toFixed(p);
  const m=r.control?.metrics,e=r.energy,a=r.route;
  if(page==='control')return en?[
    'What happens when the flight controller requests more samples than its processor can handle?',
    `The current task asks for ${c.hz} updates per second. At the specified workload the model completes ${v(m.effectiveHz)} updates per second.`,
    `At half a second, the roll command steps to ${c.step} degrees. At three seconds a short torque pulse disturbs the airframe.`,
    `The root mean square tracking error is ${v(m.rmse,2)} degrees. The estimator error is ${v(m.estimateRmse,3)} degrees. These measure different things.`,
    'Pin this result. Raise the task rate and compare the three chips at the same workload. A faster clock only helps if the processor is a bottleneck.',
    'This is a single-axis numerical experiment. Workload and delay are assumptions. The values are not hardware benchmarks.'
  ]:[
    '如果飛控要求的取樣次數，超過晶片來得及處理的次數，姿態控制會有什麼變化？',
    `目前設定每秒取樣 ${c.hz} 次。以這次的運算量估算，實際每秒能處理 ${v(m.effectiveHz)} 次。`,
    `在零點五秒時，機體接到滾轉 ${c.step} 度的指令。到第三秒時，短暫的外力讓機體偏轉。`,
    `追蹤誤差的均方根是 ${v(m.rmse,2)} 度，姿態估測誤差的均方根是 ${v(m.estimateRmse,3)} 度。前者衡量跟隨指令的能力，後者衡量感測估算的準確度。`,
    '先固定這次數據，再提高排程頻率。在相同工作量下比較三款晶片，觀察什麼條件下提高時脈才有幫助。',
    '這項單軸實驗的運算量與延遲都是假設，結果不能當作實機跑分。'
  ];
  if(page==='energy')return en?[
    'Will a pack with higher specific energy always keep the aircraft airborne longer?',
    `This pack stores a nominal ${v(e.nominalWh)} watt hours. The modeled aircraft weighs ${v(e.totalMassKg)} kilograms and requires ${v(e.powerW,0)} watts.`,
    'The battery voltage drops under load. Heat loss grows with the square of current. An early voltage or temperature limit can leave charge unused.',
    `The modeled time before the twenty percent reserve or an earlier cutoff is ${v(e.reserveMinutes)} minutes. ${explainReason[e.reason].split('|')[1]}.`,
    'Keep mass constant and compare all three packs. Then change only payload. Manufacturer cell specifications do not include the mass of the complete pack.'
  ]:[
    '比能量更高的電池組，一定能飛得更久嗎？',
    `電池組的標稱能量是 ${v(e.nominalWh)} 瓦時。整機質量 ${v(e.totalMassKg)} 公斤，模型需要 ${v(e.powerW,0)} 瓦的功率。`,
    '電池帶負載後電壓會下降，熱損失隨電流的平方增加。即使還有電，也可能先碰到低壓或溫度上限。',
    `到達百分之二十預留電量或更早截止的時間是 ${v(e.reserveMinutes)} 分鐘。這次的判讀為，${explainReason[e.reason].split('|')[0]}。`,
    '請固定電池質量，比較三種電池組，再單獨增加酬載。原廠電芯的比能量，還要考慮外殼與保護電路的重量才能換算成電池組比能量。'
  ];
  const visited=r.stats[6][1];
  return en?[
    c.pattern==='rescue'?'Four observation sites lie across a flooded valley. Can one flight photograph all four and still return with reserve?':'How much ground can we photograph before the reserve is reached? Follow the aircraft above the river valley.',
    `The planned route is ${v(a.length/1000,2)} kilometres. Its duration is ${v(a.seconds/60)} minutes at the selected ground speed.`,
    `At ${c.height} metres above the ground, each pixel spans ${v(a.gsd,2)} centimetres. Orange markers turn green when a photo covers them.`,
    `The simulation images ${visited} out of four sites. ${explainReason[e.reason].split('|')[1]}. The battery model assumes steady level flight.`,
    'Pin this run. Increase the survey height and inspect image detail. Compare a grid with a crosshatch, then change the battery to see how the energy limit changes coverage.'
  ]:[
    c.pattern==='rescue'?'洪水過後，河谷中有四個觀測點。能不能在拍到四個地點後，還保留足夠的返航餘量？':'在預留電量的條件下，能拍到多少地面？請沿著河谷觀察無人機的航跡。',
    `這條航線規劃飛行 ${v(a.length/1000,2)} 公里。依目前地速，預計需要 ${v(a.seconds/60)} 分鐘。`,
    `在離地 ${c.height} 公尺的高度，每個像素約涵蓋 ${v(a.gsd,2)} 公分。當相片涵蓋觀測點時，橘色標記會變成綠色。`,
    `模擬拍到四個觀測點中的 ${visited} 個。${explainReason[e.reason].split('|')[0]}。電池模型以等速平飛估算。`,
    '先固定這次數據。提高測繪高度，看看能辨識的細節怎麼變。再比較平行和交叉航線，換不同電池，檢查實際拍攝範圍。'
  ];
}
const mapping={
  zh:'虛構河谷採局部公尺座標，範圍 500 × 500 m。相機垂直向下，感光元件 13.2 × 8.8 mm、焦距 8.8 mm、影像寬 5472 px。航線依離地高度取樣，平面影像足跡以 5 m 方格中心估算聯集。畫面色帶只示意連續掃幅，數字依個別照片計算。各邊依單軸估測均方根誤差向內縮減橫向範圍，這只是一種敏感度測試。動態模糊估算不含振動。救災模式沿四點連線拍攝，不使用旁向重疊。全程從空中出發並返回原點，以等速平飛估算能量，不含爬升與轉彎成本。預留量只作提示，實際回放到模擬截止或返航。這套模型未執行飛控韌體。',
  en:'Local coordinates in a fictional valley. The 500 × 500 m area uses a 5 m cell-centre union of individual photo footprints. The nadir camera has a 13.2 × 8.8 mm sensor, 8.8 mm focal length and 5,472 pixels across. Height follows the terrain, footprints assume local flat ground. Continuous strips only illustrate the pass. Each lateral edge is trimmed by the projected roll estimator RMSE as a sensitivity test. Smear excludes vibration. Rescue photographs four connected sites without side overlap. Routes start and end airborne. Energy assumes level cruise, excluding climbs and turns. Reserve is advisory, playback ends at cutoff or return. No flight firmware runs here.'
};
const refs=[{title:'QGroundControl · Survey patterns',url:'https://docs.qgroundcontrol.com/master/en/qgc-user-guide/plan_view/pattern_survey.html'},{title:'Pix4D · Ground sampling distance',url:'https://support.pix4d.com/hc/en-us/articles/202557469'},{title:'PX4 · Simulation',url:'https://docs.px4.io/main/en/simulation/'}];
export function sources(lang){
  const items=[[lang==='zh'?'地形與影像':'Terrain & imagery',mapping,'GSD = H × Sw / (f × N) · Δx = H tan(RMSE) · blur = v × t / GSD',refs],
    [lang==='zh'?'飛控與取樣':'Control & sampling',method,'Jφ″ = τmotor + τext − bφ′ · load = cycles × Hz / clock',references],
    [lang==='zh'?'電池與動力':'Battery & propulsion',ENERGY_METHOD,'E = m × Wh/kg · P = I (Voc − IR) · Ploss = I²R',ENERGY_SOURCES]];
  return items.map(([name,m,math,src])=>`<article><h3>${name}</h3><p>${m[lang]}</p><code>${math}</code>${src.map(s=>`<a href="${s.url}" target="_blank" rel="noopener noreferrer">${s.title} ↗</a>`).join('')}</article>`).join('');
}
export function hardware(c){
  const chip=chips.find(p=>p.id===c.chip);
  return `${chip.core} · ${chip.mhz} MHz · ${chip.flashKB} KB Flash · ${chip.ramKB} KB SRAM`;
}
