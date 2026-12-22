import {repairSwaps} from '../src/engine/track.js';
import assert from 'node:assert/strict';
for(const [start,end] of [[11,21],[23,31]])for(const sign of [-1,1])for(const full of [true,false]){
 const f=Array.from({length:33},(_,j)=>[(j%2?1:-1)*sign*(j>=start+4?110:25),0,0,.9]);
 const g=structuredClone(f);
 for(let i=full?start:start+4;i<=end;i+=2){
  [g[i],g[i+1]]=[g[i+1],g[i]];
  if(i>=start+4)g[i][3]=g[i+1][3]=.1;
 }
 const world=structuredClone(g);
 repairSwaps([f,g],[null,world]);
 for(const j of [start,start+1,start+2,start+3]){
  assert.deepEqual(g[j],f[j]);
  assert.deepEqual(world[j],f[j]);
 }
}
console.log('Occluded extremities, true group reversals and mirror cases passed');
