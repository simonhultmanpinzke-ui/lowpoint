import assert from 'node:assert/strict';
import {fuse3D,fuseClub} from '../src/engine/geometry.js';
const cam={dFo:1e10,dDtl:1e10};
const joints=[11,12,23,24];
function view(t){
  return {t,canon:t.map(()=>Array.from({length:33},()=>[0,1,1])),
    world:t.map(s=>Array.from({length:33},(_,j)=>[0,0,(j%2?1:-1)*s])),
    club:t.map(s=>({grip:[s,1],head:[2*s,1],conf:.9}))};
}
const fo=view([0,.01,.02,.03,.04,.05,.06,.07,.08]), dtl=view([0,.04,.08]);
for (const frame of fo.canon) for(const j of joints) frame[j][2]=.05;
// A weak face-on reading puts most of the weight on the second camera's depth.
const frames=fuse3D(fo,dtl,0,cam).frames;
const weight=.35*.95/(.05**2+.35*.95);
const error=Math.max(...frames.flatMap((f,k)=>joints.map(j=>Math.abs(f[j][0]-(j%2?1:-1)*fo.t[k]*weight))));
console.log('Peak fractional-frame joint error in mm',1000*error);
const clip=view([0,.04,.08]);
clip.club[1].conf=0;
const end=fuseClub(fo,clip,.04,cam).at(-1);
console.log('Tail extrapolation in mm',1000*(end.head[1]-.16));
assert.ok(error<1e-8);
assert.ok(Math.abs(end.head[1]-.16)<1e-8);
assert.equal(end.conf,0);
const samples=fuseClub(fo,clip,0,cam);
assert.equal(samples[0].conf,.9);
assert.equal(samples[1].conf,0);
assert.equal(samples.at(-1).conf,.9);
const first=fuseClub(fo,clip,t=>t-.02,cam)[0];
assert.ok(Math.abs(first.grip[1])<1e-8);
assert.equal(first.conf,0);
// Neither a later dropout nor duplicate timestamps should corrupt an exact sample.
const f=view([0,.04,.08]), d=view([0,.04,.08]);
d.canon[1][11]=[.24,1,1];d.canon[2][11][2]=0;
assert.ok(Math.abs(fuse3D(f,d,0,cam).frames[1][11][1]-.24)<1e-8);
assert.ok(fuseClub(f,view([0,0,.08]),0,cam).every(c=>c.head.every(Number.isFinite)));
