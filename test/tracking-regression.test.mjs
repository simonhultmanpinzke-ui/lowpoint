import assert from 'node:assert/strict';
import { smoothTrack, gripToHands } from '../src/engine/track.js';
import { buildClub } from '../src/engine/clubsolve.js';
import { smoothClub2D } from '../src/engine/smooth.js';

const errors = [];
for (const fs of [60,120,240]) {
  const N = fs, start = fs/2, gap = Math.round(fs*.05);
  const truth = Array.from({length:N}, (_,k) => Array.from({length:33}, (_,j) =>
    [150 + k*120/fs + (j%2)*30, 20 + j*8, 0, .98]));
  const lm = structuredClone(truth);
  for (let k=start;k<start+gap;k++) lm[k]=null;
  lm.fill(null,0,Math.ceil(.12*fs));
  const tr = {lm,world:structuredClone(lm)};
  const original = structuredClone(lm);
  smoothTrack(tr,fs);
  assert.deepEqual(tr.lmRaw,original);
  let e=0;
  for (const j of [11,12,23,24]) {
    for(let k=start;k<start+gap;k++){
      e+=Math.abs(tr.lm[k][j][0]-truth[k][j][0]);
      if(tr.lm[k][j][3]>.3) errors.push('gap confidence');
    }
    if(tr.lm[0][j][3]!==0) errors.push('leading confidence');
  }
  console.log(fs,'Hz torso gap MAE px',e/(4*gap));
  if(e/(4*gap)>.05) errors.push('torso drift');
}
for (const view of ['fo','dtl']) {
  const arr = x => Array(41).fill(x);
  const pin = {k:20,grip:[100,80],head:[170,80],len:.7,theta:0};
  const prof = arr({off:[0],ext:[90],hands:[135,94]});
  const solve=()=>buildClub(prof,{q:arr(.8),bin:arr(0),theta:arr(0)},
    {L0:100,sH:10,fs:120,view,mode:'swing',hands:()=>[135,94],pin,seedK:0,theta0:0,kImp:-1});
  const club=solve();
  if(view==='fo') gripToHands(arr([[133,94],[137,94]]),club,{leadWr:0,trailWr:1},100);
  const disp=smoothClub2D(club,120,{anchors:[0,38]});
  const err = c => Math.max(...['grip','head'].map(key=>Math.hypot(...pin[key].map((x,i)=>x-c[key][i]))));
  console.log(view,'maximum marked endpoint drift px',err(disp[20]));
  if(err(club[20]) || err(disp[20])) errors.push('pin drift');
  if(!errors.length) {
    prof[20]=null;
    assert.equal(err(solve()[20]),0);
  }
}
assert.deepEqual([...new Set(errors)],[]);
