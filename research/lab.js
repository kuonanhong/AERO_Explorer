import {createExpedition,terrain} from './expedition.js';
import {createNarrator} from './narrator.js';
import {run,normalize,labels,ranges,units,fields,options,choices,levels,csvOf,jsonOf} from './experiment.js';
import {interpolate} from './survey.js';
import {narration,hardware,explainReason,sources} from './guide.js';
import {plot} from './plots.js';
import {runTrials,resetTrials} from './variation.js';

const $=id=>document.getElementById(id);
const crew=document.body.dataset.site==='crew',query=new URLSearchParams(location.search);
const pages=['explore','control','energy'],storeKey='research.v1.'+document.body.dataset.site;
const read=key=>{try{return JSON.parse(localStorage.getItem(storeKey+key));}catch{return null;}};
const save=(key,x)=>{try{localStorage.setItem(storeKey+key,JSON.stringify(x));return true;}catch{return false;}};
let page=pages.includes(query.get('lab'))?query.get('lab'):'explore';
let lang=(query.get('lang')||read('lang'))==='en'?'en':'zh';
let cfg=normalize(Object.fromEntries(query),crew),r,baseline,scene,script,clock=0,playing=false,last=0,job;
let graph=null,sweepRows=[],sweepTimer,trialKey='',trialResult;
const local=s=>String(s).split('|')[lang==='en'?1:0]||String(s).split('|')[0];
const fmt=(v,n)=>Number.isFinite(v)?v.toFixed(n):'—';
const val=(k,v)=>options[k]?local(options[k][v]):k==='shutter'?'1/'+v+' s':v+' '+units[k];
const states={control:'滾轉響應|Roll response',energy:'放電與熱損|Battery discharge',explore:'河谷測繪|Valley survey'};
const rates={explore:[1,5,15,30,60,120],control:[.1,.25,.5,1,2],energy:[1,10,30,60,120,240]};
const views={explore:{overview:'全景|Overview',chase:'跟拍|Chase',fpv:'機頭|FPV'},control:{angle:'滾轉角|Roll angle',speed:'角速度|Roll rate',command:'控制輸出|Actuator'},energy:{soc:'剩餘電量|Charge',voltageV:'負載電壓|Voltage',tempC:'電池溫度|Temperature',currentA:'電流|Current',lossW:'熱損功率|Heat loss'}};
const select=(el,dict,active)=>{el.replaceChildren(...Object.entries(dict).map(([k,s])=>new Option(local(s),k)));el.value=active;};
function syncText(){
  document.documentElement.lang=lang==='zh'?'zh-Hant':'en';
  document.querySelectorAll('[data-t]').forEach(el=>el.textContent=local(el.dataset.t));
  document.querySelectorAll('[data-page],[data-lang]').forEach(el=>el.setAttribute('aria-pressed',el.dataset.page===page||el.dataset.lang===lang));
  $('brand').textContent=crew?'CREW LAB / R&D':'AERO / R&D';
  $('fpv').href='../fpv/index.html?mode='+(crew?'rescue':'training');
  const sim=(crew?'../sim/':'../')+'index.html?lang='+(lang==='zh'?'zh-Hant':'en');
  $('simLink').href=sim+'#lab/'+({control:'chip',energy:'batt',explore:'endu'})[page];
  $('schoolLink').href=sim+'#school';
  $('figure').textContent=local(page==='explore'&&cfg.pattern==='rescue'?'災後河谷勘查|Flood survey':states[page]);
  document.title=$('figure').textContent+' · '+local('飛行研究室|Flight research lab');
  for(const [k,v] of Object.entries({view:'顯示內容|Display',time:'回放進度|Timeline',rate:'回放速度|Playback rate',voiceRate:'口白速度|Speech rate',variable:'比較變因|Compare variable',map:'地形與影像範圍|Survey map',plot:'模擬曲線|Simulation graph'}))$(k).setAttribute('aria-label',local(v));
  const cams=page==='explore'&&!scene?.webgl?{overview:'俯視圖|Map',chase:'航向圖|Heading up',fpv:'近距航向圖|Close-up map'}:views[page];
  select($('view'),cams,Object.hasOwn(cams,$('view').value)?$('view').value:Object.keys(cams)[0]);
  select($('rate'),Object.fromEntries(rates[page].map(v=>[v,v+'×'])),rates[page].includes(+$('rate').value)?$('rate').value:{control:1,energy:60,explore:30}[page]);
  const vars=choices[page].filter(k=>k!=='side'||cfg.pattern!=='rescue');
  select($('variable'),Object.fromEntries(vars.map(k=>[k,labels[k]])),vars.includes($('variable').value)?$('variable').value:vars[0]);
  $('methods').innerHTML=sources(lang);
}
function inputs(){
  const root=$('inputs');root.replaceChildren();
  for(const k of fields[page]){
    if(k==='side'&&cfg.pattern==='rescue')continue;
    if(page==='explore'&&k==='pack'){
      const line=document.createElement('div');line.className='sub';
      line.innerHTML=`<span>${local('共用電池條件|Shared pack')}</span><button>${local('風速與氣溫 ↗|Wind & air ↗')}</button>`;
      line.lastChild.onclick=()=>switchPage('energy');root.append(line);
    }
    const label=document.createElement('label'),el=document.createElement(options[k]?'select':'input');
    label.className='field'+(options[k]?' wide':'');el.id='cfg-'+k;el.setAttribute('aria-label',local(labels[k]));
    label.innerHTML=`<span>${local(labels[k])} <output for="cfg-${k}"></output></span>`;
    if(options[k])select(el,options[k],cfg[k]);
    else{
      const [min,max,step]=ranges[k];Object.assign(el,{type:'range',min:page==='explore'&&k==='speed'?3:min,max,step,value:cfg[k]});
      const out=label.querySelector('output');
      (el.oninput=()=>out.textContent=val(k,el.value))();
    }
    el.onchange=()=>{cfg[k]=options[k]?el.value:+el.value;recompute(k==='pattern');};
    label.append(el);root.append(label);
  }
}
function summary(){
  const e=r.energy,m=r.control?.metrics,a=r.route;
  const state=e?local(explainReason[e.reason]):'';
  $('metrics').innerHTML=r.stats.slice(0,8).map(([label,v,u,n],i)=>{
    const base=baseline?.stats[i][1],d=Number.isFinite(base)&&Number.isFinite(v)?v-base:null;
    return `<div class="stat"><span>${local(label)}</span><b>${fmt(v,n)}</b><small>${u}</small>${baseline?`<em>Δ ${d>0?'+':''}${fmt(d,n)}${d===null?'':u}</em>`:''}</div>`;
  }).join('');
  let text;
  if(a)text=`${state} · ${local('可用|Usable')} ${fmt(e.reserveMinutes,1)} min<br>${local('誤差帶|Edge trim')} ±${fmt(a.margin,2)} m · ${local('逆風|Headwind')} ${cfg.wind} m/s · ${cfg.tempC} °C<br>${local('依等速平飛估算，不計爬升與轉彎。|Level cruise estimate excludes turns and climbs.')}`;
  else if(e)text=`${state} · ${fmt(e.elapsedMinutes,1)} / ${cfg.minutes} min<br>¹ ${local('預留 20% 或提前截止，以先到者為準。電池組比能量為情境假設。|First of 20% charge or cutoff. Pack specific energies are hypothetical.')}`;
  else text=hardware(cfg)+'<br>'+local(m.missPct?'負載超出單次週期，忙碌時跳過取樣。|The processor misses samples while busy.':'晶片取規格上限，負載與飛行響應均為模擬值。|Maximum rated clock. The workload and response are simulated.')+(m.settling==null?'<br>'+local('— 表示未在擾動前安定。|— No settling before disturbance.'):'');
  $('advice').innerHTML=text;
  $('advice').className=(e?!e.feasible:m.missPct>0)?'warn':'';
  const changes=baseline?Object.keys(cfg).filter(k=>cfg[k]!==baseline.input[k]):[];
  $('changes').textContent=!baseline?'':local('Δ 相對對照組 · |Δ vs baseline · ')+(changes.map(k=>local(labels[k])).join(' / ')||local('條件相同|Identical inputs'));
  $('pin').textContent=local(baseline?'更新對照組|Replace baseline':'固定本次數據作為對照|Pin as baseline');
  const base=$('baseline');base.replaceChildren();
  if(baseline){
    const restore=document.createElement('button'),remove=document.createElement('button');
    restore.textContent=local('還原對照條件|Restore baseline');remove.textContent=local('移除對照|Clear baseline');
    restore.onclick=()=>{cfg={...baseline.input};recompute(true);};remove.onclick=()=>{save(page,null);baseline=null;recompute(false);};
    base.append(restore,remove);
  }
  base.append(document.createTextNode(r.stats.slice(8).map(([l,v,u,n])=>local(l)+' '+fmt(v,n)+' '+u).join('　·　')));
}
const voice=createNarrator(s=>{
  $('stop').disabled=!s.active;
  $('speakZh').setAttribute('aria-pressed',s.active&&s.lang==='zh');
  $('speakEn').setAttribute('aria-pressed',s.active&&s.lang==='en');
  $('voiceState').textContent=s.active?(s.offline?local('裝置缺少可用語音，改用逐句字幕。|Voice unavailable. Showing timed captions.'):`${s.index+1} / ${script[s.lang].length}`):'';
  $('caption').textContent=s.active?s.text:script?.[lang][0]||'';
});
function speech(){
  script={zh:narration(page,cfg,r,'zh'),en:narration(page,cfg,r,'en')};
  if(r.ensemble){
    const {passed,median}=r.ensemble;
    script.zh.unshift('一百組模擬中，有 '+passed+' 組達到預留目標。可用時間的中位數是 '+fmt(median,1)+' 分鐘。這是受假設限制的結果，不能推算真實飛行的成功機率。');
    script.en.unshift(passed+' of one hundred simulated scenarios met the reserve target. Median usable time was '+fmt(median,1)+' minutes. This fraction does not predict success in real flights.');
  }
  $('caption').textContent=script[lang][0];
  $('transcript').innerHTML=script.zh.map((line,i)=>`<p lang="zh-Hant">${line}</p><p lang="en">${script.en[i]}</p>`).join('');
}
$('speakZh').onclick=()=>voice.play(script.zh,'zh',+$('voiceRate').value);
$('speakEn').onclick=()=>voice.play(script.en,'en',+$('voiceRate').value);
$('stop').onclick=()=>voice.stop();
const modelKey=()=>JSON.stringify([page,cfg]);
function trials(previous){
  runTrials(cfg,page,r.route?r.route.seconds/60:cfg.minutes,lang,result=>{
    trialKey=modelKey();trialResult=result;
    voice.stop();r.ensemble=result;speech();
  },previous);
}
$('ensemble').onclick=()=>trials();

function chart(){
  if(r.route)return;
  const key=$('view').value,control=!!r.control;
  const lines=[],markers=[];
  const add=(data,k,name,color,dashed=false)=>{
    const x=control?data.control.series.time:data.energy.series.map(s=>s.minutes);
    const y=control?data.control.series[k]:data.energy.series.map(s=>k==='soc'?s.soc*100:s[k]);
    lines.push({label:local(name),color,dashed,x,y});
  };
  add(r,key,views[page][key],'#76efc8');
  if(baseline)add(baseline,key,'對照|Baseline','#e7a9ff',true);
  if(key==='angle'){add(r,'target','指令|Target','#ffcb78',true);add(r,'estimate','估測|Estimate','#77c7ff');}
  if(key==='speed')add(r,'gyro','陀螺儀|Gyro','#ffcb78');
  if(key==='voltageV')add(r,'openCircuitV','開路|Open circuit','#ffcb78',true);
  if(control){markers.push({x:.5,label:local('階躍|Step')},{x:3,label:local('擾動|Pulse')});}
  else if(r.energy.reserveMinutes<r.duration)markers.push({x:r.energy.reserveMinutes,label:local('預留|Reserve')});
  const unit={angle:'°',speed:'°/s',command:'±1',soc:'%',voltageV:'V',currentA:'A',tempC:'°C',lossW:'W'}[key];
  graph={series:lines,markers,unit,duration:Math.max(r.duration,baseline?.duration||0,.001),legendNote:control?'s':'min'};
}
function stamp(n){
  if(page==='control')return fmt(n,2)+' s';
  n=Math.round(n*(page==='energy'?60:1));
  return Math.floor(n/60)+':'+String(n%60).padStart(2,'0');
}
function paint(){
  if(!r)return;
  $('time').value=clock;$('elapsed').textContent=stamp(clock);
  if(r.route){
    scene.draw(clock,$('view').value);
    const position=interpolate(r.route.points,'t',clock),power=interpolate(r.energy.series,'minutes',clock/60);
    $('bug').textContent=(scene.webgl?'3D':'2D')+'  /  '+local('模擬地形|Synthetic')+' · '+r.route.hits.filter(v=>r.duration&&v<=clock).length+' / 4';
    $('live').textContent='AGL '+fmt(position.y-terrain(position.x,position.z),0)+' m  ·  '+local('覆蓋|Area')+' '+fmt(r.duration?r.route.at(clock):0,1)+'%  ·  SOC '+fmt(power.soc*100,1)+'%';
  }else{
    plot($('plot'),{...graph,time:clock});
    if(r.control){
      const s=r.control.series,i=Math.min(s.time.length-1,Math.round(clock*200));
      $('live').textContent='φ '+fmt(s.angle[i],2)+'°  ·  '+local('誤差|Error')+' '+fmt(s.target[i]-s.angle[i],2)+'°  ·  u '+fmt(s.command[i],2);
    }else{
      const e=interpolate(r.energy.series,'minutes',clock);
      $('live').textContent=fmt(e.voltageV,2)+' V  ·  '+fmt(e.currentA,2)+' A  ·  '+fmt(e.tempC,1)+' °C  ·  '+fmt(e.remainingWh,1)+' Wh';
    }
  }
}
function playback(on){
  cancelAnimationFrame(job);playing=on;last=performance.now();
  $('play').textContent=on?'Ⅱ':'▶';$('play').setAttribute('aria-label',local(on?'暫停|Pause':'播放|Play'));
  if(on){
    if(clock>=r.duration)clock=0;
    job=requestAnimationFrame(tick);
  }
}
function tick(now){
  if(!playing)return;
  const speed=+$('rate').value/(page==='energy'?60:1);
  clock=Math.min(r.duration,clock+Math.max(0,now-last)/1000*speed);
  last=now;paint();
  if(clock>=r.duration)playback(false);else job=requestAnimationFrame(tick);
}
$('play').onclick=()=>playback(!playing);
$('time').oninput=()=>{playback(false);clock=+$('time').value;paint();};
$('view').onchange=()=>{chart();paint();};
document.addEventListener('visibilitychange',()=>{if(document.hidden)playback(false);});
new ResizeObserver(()=>paint()).observe(document.querySelector('.screen'));

function sweep(){
  const k=$('variable').value;
  const cols=page==='control'?[0,2,3,4,5]:page==='energy'?[0,1,2,3,7]:[0,1,2,3,4,7];
  sweepRows=levels(k,cfg).map(v=>({v,stats:v===cfg[k]?r.stats:run(page,{...cfg,[k]:v},terrain).stats}));
  const head=`<thead><tr><th>${local(labels[k])}</th>${cols.map(i=>`<th>${local(r.stats[i][0])} ${r.stats[i][2]}</th>`).join('')}</tr></thead>`;
  $('sweep').innerHTML=head+'<tbody>'+sweepRows.map(({v,stats},j)=>`<tr class="${v===cfg[k]?'current':''}"><td><button data-i="${j}">${val(k,v)}</button></td>${cols.map(i=>`<td>${fmt(stats[i][1],stats[i][3])}</td>`).join('')}</tr>`).join('')+'</tbody>';
  for(const btn of $('sweep').querySelectorAll('button'))btn.onclick=()=>{cfg[k]=sweepRows[+btn.dataset.i].v;recompute(true);};
}
$('variable').onchange=()=>{clearTimeout(sweepTimer);sweep();};
function recompute(build){
  voice.stop();playback(false);clock=0;
  resetTrials(page);
  if(page==='explore'){cfg.speed=Math.max(3,cfg.speed);scene??=createExpedition($('map'));}
  r=run(page,cfg,terrain);$('notice').textContent='';
  if(build)inputs();
  syncText();playback(false);
  $('map').hidden=!r.route;$('plot').hidden=!!r.route;
  document.querySelector('.screen').classList.toggle('chart',!r.route);
  if(r.route){
    const a=r.route;
    scene.setRoute(a.points,a.targets.map((p,i)=>({...p,seenAt:r.duration?a.hits[i]:Infinity})),a.width);
  }else chart();
  $('duration').textContent=stamp(r.duration);$('time').max=r.duration||1;
  $('time').disabled=$('play').disabled=!r.duration;
  summary();speech();paint();
  if(modelKey()===trialKey)trials(trialResult);
  clearTimeout(sweepTimer);sweepRows=[];$('sweep').replaceChildren();
  sweepTimer=setTimeout(sweep,70);
}
function switchPage(next){
  page=next;
  const b=read(page);baseline=null;
  if(b){const input=normalize(b,crew);baseline={...run(page,input,terrain),input};}
  $('rate').replaceChildren();$('view').replaceChildren();$('variable').replaceChildren();
  recompute(true);
}
$('pin').onclick=()=>{const saved=save(page,cfg);baseline={...r,input:{...cfg}};recompute(false);if(!saved)$('notice').textContent=local('本次對照組只保留至離開本頁。|This baseline is temporary.');};
$('reset').onclick=()=>{cfg=normalize({},crew);recompute(true);};
document.querySelectorAll('[data-page]').forEach(el=>el.onclick=()=>switchPage(el.dataset.page));
document.querySelectorAll('[data-lang]').forEach(el=>el.onclick=()=>{lang=el.dataset.lang;save('lang',lang);recompute(true);});

function download(str,ext){
  const link=document.createElement('a');link.download='flight-'+page+'.'+ext;
  link.href=URL.createObjectURL(new Blob([str],{type:ext==='csv'?'text/csv;charset=utf-8':'application/json'}));
  link.click();setTimeout(()=>URL.revokeObjectURL(link.href),10000);
}
$('csv').onclick=()=>download(csvOf(r),'csv');
$('json').onclick=()=>{
  if(!sweepRows.length)sweep();
  download(jsonOf(page,cfg,r,baseline?.input,script,$('variable').value,sweepRows),'json');
};
$('copy').onclick=async()=>{
  const u=new URL('index.html',location.href);u.search=new URLSearchParams({lab:page,lang,...cfg});
  try{await navigator.clipboard.writeText(u.href);$('notice').textContent=local('已複製目前實驗設定，不含本機對照組。|Setup link copied without your local baseline.');}
  catch{$('notice').textContent=u.href;}
};
try{switchPage(page);$('failure').hidden=true;}catch(err){$('failure').textContent='模型載入失敗 / Unable to load the lab. '+err.message;throw err;}
