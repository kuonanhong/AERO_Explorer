// Run the scenario ensemble separately so it never blocks camera playback.
const $=id=>document.getElementById(id);
let worker,attempt=0;
export function resetTrials(page){
  attempt++;worker?.terminate();worker=null;
  $('variation').hidden=page==='control';
  $('outcome').replaceChildren();
  $('ensemble').disabled=false;
}
export function runTrials(cfg,page,minutes,lang,completed,previous){
  resetTrials(page);
  const en=lang==='en',token=attempt,box=$('outcome');
  box.textContent=en?'Calculating scenarios…':'計算情境中…';
  $('ensemble').disabled=true;
  const finish=result=>{
    if(token!==attempt)return;
    attempt++;worker?.terminate();worker=null;
    $('ensemble').disabled=false;
    if(!result){box.textContent=en?'Unable to run scenarios. Reload and retry.':'無法執行情境，請重新整理再試。';return;}
    const {passed,p10,median,p90,seed,trials}=result;
    const pct=x=>x.toFixed(1);
    box.innerHTML=`<p><strong>${passed} / ${trials}</strong>　${en?'finished with at least 20% charge':'達到預留電量目標'} · ${en?'Seed':'種子'} ${seed}</p>
      <div class="fraction"><span style="width:${100*passed/trials}%"></span></div>
      <p>${en?'Time to reserve or earlier cutoff':'飛至預留值或更早截止的時間'}　P10　<b>${pct(p10)}</b>　P50　<b>${pct(median)}</b>　P90　<b>${pct(p90)}</b> min</p>`;
    completed(result);
  };
  if(previous){finish(previous);return;}
  async function fallback(){
    if(token!==attempt)return;
    try{
      const {sampleUncertainty}=await import('./uncertainty.js');
      if(token===attempt)finish(sampleUncertainty(cfg,page,minutes));
    }catch{finish(null);}
  }
  try{
    worker=new Worker(new URL('./trials.js',import.meta.url),{type:'module'});
    worker.onmessage=({data})=>finish(data);
    worker.onerror=event=>{event.preventDefault();fallback();};
    worker.postMessage({cfg,page,minutes});
  }catch{fallback();}
}
