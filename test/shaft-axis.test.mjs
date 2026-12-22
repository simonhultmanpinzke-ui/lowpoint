import assert from 'node:assert/strict';
import {displayClub3D,slerp} from '../src/engine/club3d.js';
for(const sign of [-1,1]) for(const x of [0,.0001,.02]){
  const a=[x,0,sign*Math.sqrt(1-x*x)], b=a.map(v=>-v);
  for(let k=0;k<=20;k++) assert.ok(Math.abs(Math.hypot(...slerp(a,b,k/20))-1)<1e-8);
}
const render=axes=>displayClub3D({fused:{t:axes.map((_,k)=>k/60),
  frames:axes.map(()=>Array.from({length:33},()=>[.1,0,1]))},
  hand:'right',kind:'swing',V:{},club3:axes.map(grip=>({grip,head:[0,0,0],conf:.9}))});
const up=[0,0,1],down=[0,0,-1];
for(const gap of [[0,0,0],[NaN,0,0],down]){
  const result=render([up,up,gap,up,up]);
  for(const c of result) assert.ok(Math.abs(Math.hypot(...c.head.map((x,j)=>x-c.grip[j]))-c.len)<1e-8);
  if(gap!==down) assert.equal(result[2].conf,0);
}
console.log('Vertical shaft, collapsed endpoints and cancelled direction passed');
