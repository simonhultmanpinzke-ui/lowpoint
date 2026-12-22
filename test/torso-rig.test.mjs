import assert from 'node:assert/strict';
import {rigFrames} from '../src/engine/rig.js';
const draw = f => rigFrames(f,{stabilizeTorso:true});
for (const sign of [-1,1]) for (const scale of [.7,1,1.3]) {
  const clean=Array.from({length:31},(_,k)=>{
    const a=sign*k*.1, f=Array(33).fill(null);
    for(const j of [11,23]) {
      const w=(j===11?.38:.25)*scale;
      for(const i of [0,1]) f[j+i]=[k*.01+(.5-i)*w*Math.cos(a),(.5-i)*w*Math.sin(a),j===11?1.4:.9,.9];
    }
    for(const j of [15,16,27,28]) f[j]=[.1,.2,.3,.8];
    return f;
  });
  assert.deepEqual(draw(clean),clean);
  const frames=structuredClone(clean);
  for (const k of [8,14,20]) for (const j of [11,23]) {
    const f=frames[k];
    for(let i=0;i<3;i++){
      const delta=(k===14?-.12:.12)*(f[j][i]-f[j+1][i]);
      f[j][i]+=delta;
      f[j+1][i]-=delta;
    }
  }
  const saved=structuredClone(frames), out=draw(frames);
  assert.deepEqual(frames,saved);
  assert.deepEqual(rigFrames(frames),saved);
  assert.deepEqual(draw(frames.slice(7,11)),frames.slice(7,11));
  for (const k of [8,14,20]) {
    for(const j of [15,16,27,28]) assert.deepEqual(out[k][j],clean[k][j]);
    for(const j of [11,23]){
      const err=f=>Math.hypot(...f[k][j].map((x,i)=>x-clean[k][j][i]));
      assert.ok(err(out)<.5*err(frames));
      for(let i=0;i<4;i++) assert.ok(Math.abs(out[k][j][i]+out[k][j+1][i]-frames[k][j][i]-frames[k][j+1][i])<1e-10);
    }
  }
  frames[8][11]=frames[8][12].slice();
  frames[9][23]=null;
  assert.deepEqual(draw(frames)[8][11],frames[8][11]);
  assert.equal(draw(frames)[9][23],null);
}
console.log('Rotating torso, scale, mirrored posture and sparse observations passed');
