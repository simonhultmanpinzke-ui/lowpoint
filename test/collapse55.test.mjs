import {repairPairSwaps} from '../src/engine/track.js';
import assert from 'node:assert/strict';
for(const id of [11,23])for(const direction of [1,-1])for(const gap of [2,3])for(const flip of [true,false]){
 const f=Array.from({length:12},(_,k)=>Array.from({length:33},(_,i)=>[direction*i*30+k,30,0,.98]));
 const world=structuredClone(f);
 for(let i=3;i<3+gap;i++)f[i][id]=[...f[i][id+1].slice(0,3),0];
 const k=3+gap;
 if(flip)for(const rows of [world,f])[rows[k][id],rows[k][id+1]]=[rows[k][id+1],rows[k][id]];
 assert.equal(repairPairSwaps(f,world,[id,id+1]),Number(flip));
 assert.equal(f[3][id][3],0);
 for(const rows of [world,f])assert.equal(rows[k][id][0],direction*id*30+k);
}
