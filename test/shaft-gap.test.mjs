import assert from 'node:assert/strict';
import { buildClub } from '../src/engine/clubsolve.js';

// Projected lengths change smoothly either side of one frame of occlusion.
// Direct solver inputs isolate the length filter from pixel detection.
for (const rate of [-3,3]) {
  const arr = x => Array(61).fill(x);
  const length = k => 140 + (k-30)*rate;
  const prof=arr(null).map((_,k)=> k===30 ? null : {off:[0],ext:[length(k)-10],hands:[200,150]});
  const q=arr(.9);
  q[30]=0;
  const club=buildClub(prof,{q,bin:arr(0),theta:arr(0)},
    {L0:200,sH:10,fs:60,view:'dtl',mode:'swing',hands:()=>[200,150],seedK:-1,kImp:-1});
  const err = Math.max(...[29,30,31].map(k=>Math.abs(club[k].len*200-length(k))));
  console.log('Projected length change',rate,'px/frame, peak gap error px',err);
  assert.ok(err<.1);
}

// A single line running into the background must not stretch the shaft.
// A cluster of long, well-supported readings can correct a short plane fit.
function extent(count, confidence) {
  const arr=x=>Array(61).fill(x);
  const prof=arr(null).map((_,k)=>({off:[0],ext:[k>=30 && k<30+count ? 110 : 75],hands:[120,150]}));
  const q=arr(.9);
  q.fill(confidence,30,30+count);
  const club=buildClub(prof,{q,bin:arr(0),theta:arr(0)},
    {L0:100,sH:5,fs:60,view:'fo',mode:'swing',hands:()=>[120,150],seedK:0,theta0:90,kImp:-1});
  return club[30].len;
}
const base=extent(0,.95);
assert.ok(Math.abs(extent(1,.95)-base)<.01);
assert.ok(Math.abs(extent(4,.4)-base)<.01);
assert.ok(extent(4,.95)>base+.05);
