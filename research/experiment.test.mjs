import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalize,run,csvOf,jsonOf,standard} from './experiment.js';
import {sampleUncertainty} from './uncertainty.js';
import {narration} from './guide.js';
const flat=()=>0;
test('Exported time series, coverage mask, transcripts, comparison and all ensemble runs round trip',()=>{
  for(const page of ['explore','control','energy']){
    const input={...standard,pattern:'cross',packKg:.4}, r=run(page,input,flat);
    if(page==='explore')r.ensemble=sampleUncertainty(input,page,r.route.seconds/60);
    const script={zh:narration(page,input,r,'zh'),en:narration(page,input,r,'en')};
    const k=page==='control'?'chip':'pack', rows=[{v:input[k],stats:r.stats}];
    const saved=JSON.parse(jsonOf(page,input,r,standard,script,k,rows));
    assert.deepEqual(saved.inputs,input);
    assert.deepEqual(saved.sweep,{key:k,rows});
    assert.deepEqual(saved.transcript,script);
    const [header,...csv]=csvOf(r).split('\r\n');
    const n=header.split(',').length;
    assert.ok(csv.every(line=>line.split(',').length===n));
    if(page==='explore'){
      const mask=saved.data.route.capturedPhotoSeconds;
      assert.equal(mask.length,10000);
      assert.equal(mask.filter(t=>t!=null).length/100,r.stats[2][1]);
      assert.ok(mask.every(t=>t==null||t<=r.duration));
      assert.equal(saved.data.ensemble.rows.length,100);
      assert.equal(csv.length,saved.data.route.frames.length);
    }else if(page==='control')assert.equal(csv.length,saved.data.control.series.time.length);
    else assert.equal(csv.length,saved.data.energy.series.length);
  }
});
test('A zero-duration power cutoff cannot take a rescue photo',()=>{
  const r=run('explore',{...standard,pattern:'rescue',packKg:.4,payloadKg:4,tempC:-10,speed:14,wind:12},flat);
  assert.equal(r.energy.reason,'power');
  assert.equal(r.duration,0);
  for(const i of [2,6,7])assert.equal(r.stats[i][1],0);
  assert.ok(csvOf(r).split('\r\n').slice(1).every(row=>row.endsWith(',0')));
});
test('Ignore untrusted selector text, normalize numbers and respect site-specific defaults',()=>{
  assert.deepEqual(normalize({pack:'constructor',chip:'<invalid>',height:Infinity}),standard);
  assert.equal(normalize({height:'high',pattern:'x'},true).pattern,'rescue');
  assert.equal(normalize({lab:'bad',speed:120}).speed,14);
  assert.deepEqual(normalize(Object.fromEntries(new URLSearchParams(standard))),standard);
});
test('Voltage cutoff stops photographs and playback while charge still remains',()=>{
  const a=run('explore',standard,flat);
  const b=run('explore',{...standard,packKg:.4},flat);
  assert.equal(b.energy.reason,'voltage');
  assert.ok(b.energy.soc>.2);
  assert.ok(b.duration<a.duration&&b.stats[2][1]<a.stats[2][1]);
  assert.equal(b.stats[7][1],csvOf(b).split('\r\n').filter(line=>line.endsWith(',1')).length);
  assert.ok(b.route.frames.at(-1).t>b.duration);
});
test('Route time drives battery demand, independent of the standalone battery duration',()=>{
  const m=run('explore',{...standard,pattern:'cross',minutes:1},flat);
  assert.ok(m.route.seconds>2000&&m.energy.config.minutes===m.route.seconds/60);
  assert.ok(m.duration===m.route.seconds&&m.energy.reason==='reserve');
  const c=run('explore',{...standard,pattern:'cross',pack:'experimental'},flat);
  assert.ok(c.energy.soc>m.energy.soc);
});
test('Both languages cover every model, CSV is finite at the default and the extreme',()=>{
  for(const page of ['control','energy','explore']){
    for(const c of [standard,{...standard,pattern:'rescue',noise:3,kp:2,delay:20,work:300,hz:2000,payloadKg:4,wind:12,packKg:.4,tempC:-10}]){
      const r=run(page,c,flat);
      assert.doesNotMatch(csvOf(r),/NaN|undefined|Infinity/);
      for(const lang of ['zh','en']){
        const lines=narration(page,c,r,lang);
        assert.ok(lines.length>=5);
        assert.doesNotMatch(lines.join(' '),/NaN|undefined|Infinity/);
        if(lang==='en')assert.doesNotMatch(lines.join(' '),/[\u4e00-\u9fff]/);
      }
    }
  }
});
