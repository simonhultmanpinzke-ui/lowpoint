import assert from 'node:assert/strict';
import {smoothTrack} from '../src/engine/track.js';
for(const sign of [-1,1]) for(const fs of [30,60,120]){
  const lm=Array.from({length:fs},(_,k)=>Array.from({length:33},(_,j)=>
    [180+(j%2)*35,30+j*7,0,.98]));
  const world=structuredClone(lm);
  for(let k=0;k<fs;k++)for(let j of [23,24]){
    const side=(j===23?1:-1)*sign, x=side*16*Math.cos(Math.PI*(k+.5)/fs);
    lm[k][j]=[200+x,200,0,.98];
    world[k][j]=[x/200,0,side*.12];
  }
  const tr={view:'dtl',lm,world};
  const noisy=structuredClone(tr);
  for(let k=fs/2;k<fs/2+Math.round(.1*fs);k++){
    for(const f of [noisy.lm[k],noisy.world[k]]) [f[23],f[24]]=[f[24],f[23]];
  }
  smoothTrack(tr,fs);
  smoothTrack(noisy,fs);
  assert.equal(tr.hipSwaps,0);
  for(let k=0;k<fs;k++){
    assert.ok(tr.world[k][23][2]*sign>.10);
    assert.ok(noisy.world[k][23].every((v,i)=>Math.abs(v-tr.world[k][23][i])<1e-6));
    assert.ok(noisy.lm[k][23].every((v,i)=>Math.abs(v-tr.lm[k][23][i])<1e-6));
  }
}
console.log('Down-the-line hip crossing and injected swaps passed');
// A wide pair with a genuine single-frame exchange should retain its measured
// curvature and confidence, even when the centre moves during the exchange.
for(const view of ['fo','dtl']) for(const j of [11,23]){
  const lm=Array.from({length:41},(_,k)=>Array.from({length:33},(_,i)=>
    [180+(i%2)*52+Math.sin(k*.7)*3,40+i*6,0,.98]));
  const base={view,lm,world:structuredClone(lm)};
  const noisy=structuredClone(base);
  for(const f of [noisy.lm[20],noisy.world[20]]) [f[j],f[j+1]]=[f[j+1],f[j]];
  smoothTrack(base,60);
  smoothTrack(noisy,60);
  assert.deepEqual(noisy.lm,base.lm);
  assert.deepEqual(noisy.world,base.world);
}
console.log('Single-sample shoulder and hip identity passed');
