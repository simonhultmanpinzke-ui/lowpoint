import {smoothTrack,repairPairSwaps} from '../src/engine/track.js';
import assert from 'node:assert/strict';
for(const view of ['fo','dtl'])for(const j of [11,23]){
 const lm=Array.from({length:21},(_,k)=>Array.from({length:33},(_,i)=>[40*(i%2)+k,20+i*3,0,.98]));
 const world=structuredClone(lm);
 lm[0][j]=null;lm[7][j][1]=NaN;world[20][j]=null;
 const before=structuredClone({lm,world}),track={lm,world,view};
 smoothTrack(track,60);
 assert.deepEqual({lm,world},before);
 for(const F of [track.lm,track.world])assert(F.every(f=>f.every(p=>p.every(Number.isFinite))));
 for(const k of [0,7,20])assert(track.lm[k][j][3]<=.3);
 [lm[12][j],lm[12][j+1]]=[lm[12][j+1],lm[12][j]];
 repairPairSwaps(lm,world,[j,j+1]);
 assert.deepEqual(lm[12][j],before.lm[12][j]);
}
console.log('Partial image and depth input, confidence and identity restart passed');
for(const view of ['fo','dtl']){
 const lm=Array.from({length:27},(_,k)=>Array.from({length:33},(_,i)=>[100+40*(i%2)+k,20+i*3,0,.98]));
 const world=structuredClone(lm);
 delete lm[6];world[11]=null;world.length=26;
 lm[0][23][3]=Infinity;
 const t={lm,world,view};
 smoothTrack(t,60);
 for(const k of [6,11,26])for(const j of [11,12,23,24])assert.equal(t.lm[k][j][3],0);
 assert.equal(t.lm[0][23][3],0);
 const noDepth={lm,view,world:[]};
 smoothTrack(noDepth,60);
 assert(noDepth.lm.every(row=>row[11][0]>=90&&row[11][3]===0));
}
for(const j of [11,23]){
 const lm=Array.from({length:9},(_,k)=>Array.from({length:33},(_,i)=>[i*50+k,i,0,.98]));
 const world=structuredClone(lm);
 lm[3][j]=null;
 for(const rows of [lm,world])[rows[4][j],rows[4][j+1]]=[rows[4][j+1],rows[4][j]];
 assert.equal(repairPairSwaps(lm,world,[j,j+1]),1);
 assert.equal(world[4][j][1],j);
 assert.equal(lm[4][j][1],j);
}
