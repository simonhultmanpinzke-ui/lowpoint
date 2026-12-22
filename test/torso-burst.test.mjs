import assert from 'node:assert/strict';
import {repairJoints,refineShortGrip} from '../src/engine/track.js';
for (const fs of [30,60,120,240]) {
  const N=fs, gap=Math.max(2,Math.round(.05*fs));
  for (const j of [11,12,23,24]) {
    const source=Array.from({length:N},(_,k)=>Array.from({length:33},(_,i)=>
      [150+90*k/fs+40*(i%2),20+8*i,0,.98]));
    const lm=structuredClone(source), world=structuredClone(source);
    for(let k=10;k<10+gap;k++) {
      lm[k][j][0]+=55;
      world[k][j][0]+=55;
    }
    repairJoints(lm,world,fs);
    for(let k=10;k<10+gap;k++) {
      assert.ok(Math.abs(lm[k][j][0]-source[k][j][0])<.001);
      assert.ok(Math.abs(world[k][j][0]-source[k][j][0])<.001);
      assert.ok(lm[k][j][3]<=.3);
    }
    for(let k=10;k<N;k++) source[k][j][0]+=55;
    const clean=structuredClone(source);
    repairJoints(clean,structuredClone(clean),fs);
    assert.deepEqual(clean,source,'sustained displacement must survive');
  }
}
const c={grip:[100,100],head:[130,100],hands:[102,100],theta:360,len:.15,conf:.1};
const f=[];
f[19]=[99,84,0,.9]; f[20]=[101,86,0,.9];
for(const test of [{pinned:true},{len:1},{}]) {
  const item={...structuredClone(c),...test};
  refineShortGrip([item],[f],200);
  assert.deepEqual(item.head,c.head);
  assert.equal(item.conf,c.conf);
  assert.deepEqual(item.grip,item.pinned||item.len===1 ? c.grip : [100,85]);
}
