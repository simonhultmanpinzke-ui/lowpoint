import assert from 'node:assert/strict';
import {gripToHands} from '../src/engine/track.js';
import {smoothClub2D} from '../src/engine/smooth.js';

// The lead wrist briefly crosses to the head side of the hands. Both
// camera directions should retain the same measured hosel.
for(const sign of [-1,1]) {
  const N=31, S={leadSh:11,leadWr:15,trailWr:16};
  const lm=Array.from({length:N},(_,k)=>{
    const f=[];
    f[11]=[200,180,0,.9];
    const off=k===0?-5:4;
    f[15]=[200+sign*off,100,0,.95];
    f[16]=[200-sign*off,100,0,.15];
    return f;
  });
  const series=()=>lm.map((_,k)=>({hands:[200,100],grip:[200-5*sign,100],
    head:[200+95*sign,100],theta:sign===1?0:180,len:1,conf:.9,pinned:k===20}));
  const clear=series(), weak=series();
  const visible=structuredClone(lm);
  visible.forEach(f=>f[16][3]=.99);
  gripToHands(visible,clear,S,100);
  gripToHands(lm,weak,S,100);
  assert.ok((weak[10].grip[0]-200)*sign<0);
  assert.deepEqual(weak[20],series()[20]);
  assert.deepEqual(weak[0],clear[0]);
  const a=smoothClub2D(clear,60),b=smoothClub2D(weak,60);
  for(let k=0;k<N;k++) {
    assert.deepEqual(weak[k].head,clear[k].head);
    assert.ok(Math.hypot(...a[k].head.map((x,j)=>x-b[k].head[j]))<1e-6);
  }
  const low=series();
  lm.forEach(f=>f[11][1]=60);
  gripToHands(lm,low,S,100);
  assert.deepEqual(low,clear);
}

// A visible short shaft just after an end-on interval should not stretch
// to the length it has several frames later.
for(const rate of [60,120]) {
  const club=Array.from({length:42},(_,k)=>{
    const length=k<12 ? 15 : k===12 ? 30 : Math.min(100,50+(k-13)*8);
    return {grip:[100,100],hands:[100,100],head:[100+length,100],conf:.9,flip:k<12,theta:0};
  });
  assert.deepEqual(smoothClub2D(club,rate)[12].head,club[12].head);
  club[12].pinned=true;
  assert.deepEqual(smoothClub2D(club,rate)[12].head,club[12].head);
}
