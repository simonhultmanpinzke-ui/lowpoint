import {repairPairSwaps} from '../src/engine/track.js';
import assert from 'node:assert/strict';
for(const id of [11,23])for(const direction of [1,-1])for(const flip of [true,false]){
 const f=Array.from({length:9},(_,k)=>Array.from({length:33},(_,i)=>[direction*i*30+k,30,0,.98]));
 const world=structuredClone(f);
 f[3][id]=[...f[3][id+1].slice(0,3),0];
 if(flip)for(const rows of [world,f])[rows[4][id],rows[4][id+1]]=[rows[4][id+1],rows[4][id]];
 assert.equal(repairPairSwaps(f,world,[id,id+1]),Number(flip));
 assert.equal(f[3][id][3],0);
 for(const rows of [world,f])assert.equal(rows[4][id][0],direction*id*30+4);
}
