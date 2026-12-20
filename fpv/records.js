import {modes,venues,aircraft,subjects,assists} from './flight.js';
export function read(key,fallback){try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}}
export function save(key,value){try{localStorage.setItem(key,JSON.stringify(value));return true;}catch{return false;}}
export const escapeText=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const base='fpv.'+document.body.dataset.site+'.';
const historyKey=base+'history.v1', trailKey=base+'trail.v1';
let history=read(historyKey,[]),trails=read(trailKey,[]);
if(!Array.isArray(history))history=[];
if(!Array.isArray(trails))trails=[];
const signature=s=>[s.mode,s.map,s.craft,s.wind,s.weather,s.difficulty,s.assist].join('/');
export function ghostFor(s){return trails.find(t=>t.best&&signature(t.config)===signature(s))?.trace;}
export function record(r,config,trace) {
  const latest=read(historyKey,history),savedTrails=read(trailKey,trails);
  if(Array.isArray(latest))history=latest;
  if(Array.isArray(savedTrails))trails=savedTrails;
  const row={...r,date:new Date().toISOString(),id:Date.now().toString(36),pilot:config.pilot};
  history=[row,...history].slice(0,120);
  const saved=save(historyKey,history);
  if(trace?.length){
    const best=trails.find(t=>t.best&&signature(t.config)===signature(config));
    row.personalBest=r.mode==='race'&&r.completed&&(!best||r.time<best.time);
    if(row.personalBest&&best)best.best=false;
    const recent={id:row.id,config,trace,best:row.personalBest,time:r.time};
    trails=[recent,...trails].slice(0,8);
    while(JSON.stringify(trails).length>1350000&&trails.length>1)trails.pop();
    while(!save(trailKey,trails)&&trails.length>1)trails.pop();
  }
  return {...row,saved};
}
function download(data,name){
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  a.download=name+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}
const label=r=>r.mode==='theory'?'理論測驗':r.mode==='exam'?subjects[r.subject]:modes[r.mode]?.[0]||'飛行';
export function showRecords(root,replay){
  const savedRows=read(historyKey,history),savedTraces=read(trailKey,trails);
  if(Array.isArray(savedRows))history=savedRows;
  if(Array.isArray(savedTraces))trails=savedTraces;
  const races=history.filter(r=>r.completed&&r.mode==='race');
  const ranked=races.sort((a,b)=>a.time-b.time);
  const groups=[...new Set(ranked.map(signature))];
  const describe=r=>`${venues[r.map]} · ${aircraft[r.craft]?.[0]} · ${r.difficulty==='club'?'入門':'進階'} · ${({clear:'晴',mist:'霧',rain:'雨'})[r.weather]} · ${r.wind} m/s · ${assists[r.assist]||r.assist}`;
  root.innerHTML=`<div class="line"><h3>本機競速排行</h3><button id="export" ${history.length?'':'disabled'}>匯出成績 JSON</button></div>
    <p>依同場地、機型、難度、天候和操控分組。每次觸界或擦框加 2 秒。</p>
    ${groups.length?'<select id="league" aria-label="選擇競速分組" style="max-width:100%"></select><div id="leaders"></div>':'<p>完成一場穿門競速，就能建立第一筆紀錄。</p>'}
    <h3>最近訓練 · ${history.length} 筆</h3><p>記錄保留在本機瀏覽器，最多 120 筆。最近 8 段航跡可回放，儲存空間不足時會再縮減。</p>
    <div class="fields"><label>飛手<select id="student"><option value="">全部飛手</option></select></label><label>項目<select id="topic"><option value="">全部項目</option></select></label></div><p id="stats"></p><div id="historyRows"></div>`;
  const student=root.querySelector('#student'),topic=root.querySelector('#topic');
  for(const pilot of new Set(history.map(r=>r.pilot)))student.add(new Option(pilot,pilot));
  for(const mode of new Set(history.map(r=>r.mode)))topic.add(new Option(mode==='exam'?'模擬考核':label({mode}),mode));
  const filtered=()=>history.filter(r=>(!student.value||student.value===r.pilot)&&(!topic.value||topic.value===r.mode));
  root.querySelector('#export').onclick=()=>download(filtered(),'flight-results');
  const league=root.querySelector('#league');
  if(league){
    groups.forEach((k,i)=>league.add(new Option(describe(ranked.find(r=>signature(r)===k)),i)));
    league.onchange=()=>{root.querySelector('#leaders').innerHTML=ranked.filter(r=>signature(r)===groups[league.selectedIndex]).slice(0,10).map((r,i)=>`<div class="history"><b>${i+1}　${escapeText(r.pilot)}</b><em>${escapeText(r.time)} 秒</em></div>`).join('');};
    league.onchange();
  }
  function rows(){
    const selected=filtered();
    root.querySelector('#historyRows').replaceChildren();
    root.querySelector('#stats').textContent=selected.length?
      '共 '+selected.length+' 筆 · 飛行 '+Math.round(selected.reduce((n,r)=>n+(r.duration||0),0))+' 秒 · 完成 '+selected.filter(r=>r.completed).length+' 次 · 觸界或碰撞 '+selected.reduce((n,r)=>n+(r.contacts||0),0)+' 次':'還沒有符合條件的紀錄。';
    root.querySelector('#export').disabled=!selected.length;
    for(const r of selected){
    const t=trails.find(t=>t.id===r.id),line=document.createElement('div');line.className='history';
    const detail=r.mode==='theory'?r.correct+'/'+r.total+' 題':(venues[r.map]||'')+' · '+r.duration+' 秒 · '+r.title;
    line.innerHTML=`<b>${escapeText(r.pilot)} · ${escapeText(label(r))}<small>${escapeText(new Date(r.date).toLocaleString('zh-TW'))} · ${escapeText(detail)}</small></b><em>${r.score==null?'自由':escapeText(r.score)+' 分'}</em>`;
    if(t){
      const actions=document.createElement('div');actions.className='actions';actions.innerHTML='<button>重播航跡</button><button>下載航跡</button>';
      actions.children[0].onclick=()=>replay(t);actions.children[1].onclick=()=>download({result:r,...t},'flight-'+r.id);
      line.append(actions);
    }
      root.querySelector('#historyRows').append(line);
    }
  }
  student.onchange=topic.onchange=rows;
  rows();
}
