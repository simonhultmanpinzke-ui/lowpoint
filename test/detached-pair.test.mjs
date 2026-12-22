import assert from 'node:assert/strict';
import {repairDetachedPairs} from '../src/engine/track.js';
for(const j of [11,23]) for(const sign of [-1,1]) for(const fs of [30,60,120]){
  const n=Math.round(fs*.2), clean=Array.from({length:n+6},(_,k)=>{
    const f=Array.from({length:33},(_,i)=>[100+sign*(i%2)*50+k,20+6*i,0,.98]);
    for(const side of [0,1]) f[j+side][2]=side-.5;
    f[j+2][3]=.1;
    return f;
  });
  const start=3, end=start+n;
  const swap=(f,i)=>{ [f[i],f[i+1]]=[f[i+1],f[i]]; };
  for(const kind of ['pair','limb','invisible','no return','steady']){
    const lm=structuredClone(clean);
    for(let k=start;k<(kind==='no return'?lm.length:end);k++){
      if(kind!=='steady') swap(lm[k],j);
      if(kind==='limb') swap(lm[k],j+2);
      if(kind==='invisible') lm[k][j+3][3]=0;
    }
    const saved=structuredClone(lm),world=structuredClone(lm);
    repairDetachedPairs(lm,world,fs);
    assert.deepEqual(lm,kind==='pair'?clean:saved);
    assert.deepEqual(world,lm);
  }
}
console.log('Closed torso pair swaps with partial visibility and negative controls passed');
