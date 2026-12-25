#!/bin/bash
# build.sh <net name>: the clubhead finder's kernels (net.c) and a trained net (<name>.json, <name>.bin) as the one file the app loads
set -e; cd "$(dirname "$0")"; t=$(mktemp -d)
clang --target=wasm32 -msimd128 -O3 -nostdlib -ffast-math -fno-builtin -Wl,--no-entry -Wl,--export-memory -Wl,-z,stack-size=65536 -Wl,--strip-all -Wl,--initial-memory=1048576 -o $t/net.wasm net.c
node -e "
const fs=require('fs'),[k,n,o]=process.argv.slice(1),parts=[fs.readFileSync(n+'.json'),fs.readFileSync(k),fs.readFileSync(n+'.bin')],out=[];
for(const p of parts){const l=Buffer.alloc(8);l.writeUInt32LE(p.length);out.push(l,p,Buffer.alloc((8-p.length%8)%8));} fs.writeFileSync(o,Buffer.concat(out));console.log(o,(fs.statSync(o).size/1e6).toFixed(2)+' MB');" $t/net.wasm "$1" "${2:-../../models/club.wasm}"
rm -r $t
