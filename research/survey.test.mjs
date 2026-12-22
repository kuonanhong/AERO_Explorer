import test from 'node:test';
import assert from 'node:assert/strict';
import {planSurvey, SURVEY_DEFAULTS, interpolate} from './survey.js';
const base={...SURVEY_DEFAULTS,speed:7},ground=(x,z)=>Math.sin(x/50)*5+Math.cos(z/44)*4+13;
const make=(p={},e=.4)=>planSurvey({...base,...p},ground,e);
test('Images sample a terrain-following closed route, transit legs do not take extra photos',()=>{
 const a=make();
 for(const p of [...a.points,...a.frames])assert.ok(Math.abs(p.y-ground(p.x,p.z)-base.height)<1e-8);
 assert.ok(Math.abs(a.seconds*base.speed-a.length)<.00001);
 assert.ok(a.coverage>97&&a.at(a.seconds)===a.coverage);
 assert.equal(a.at(0),0);assert.ok(a.frames.at(-1).t<a.seconds);
 assert.deepEqual({...a.points.at(-1),t:0},a.points[0]);
 assert.ok(a.hits.every(Number.isFinite));
});
test('Crosshatch improves repeats, doubling height doubles GSD, motion smear scales with exposure',()=>{
 const a=make(),b=make({pattern:'cross'}),c=make({height:140}),d=make({shutter:400});
 assert.equal(b.frames.length,a.frames.length*2);assert.equal(b.lines,a.lines*2);
 assert.equal(c.gsd,2*a.gsd);assert.equal(d.smear,2*a.smear);
 assert.ok(make({},24).coverage<a.coverage);
});
test('Rescue visits the four case sites and model playback interpolates positions',()=>{
 const a=make({pattern:'rescue'});
 assert.ok(a.hits.every(t=>t>0&&t<a.seconds));
 assert.ok(a.coverage<make().coverage);
 assert.deepEqual(interpolate([{x:2,t:1},{x:6,t:2}],'t',1.5),{x:4,t:1.5});
});
