#!/bin/bash
# many.sh <outdir> <from> <to> <procs>: renders made-up golfers with several browsers at low priority; starts one again when it dies (films done are skipped)
cd "$(dirname "$0")"; (ss -ltn | grep -q :8790) || (nohup python3 -m http.server 8790 > http.log 2>&1 &) ; sleep 1; node build.mjs
o=$1; a=$2; b=$3; p=$4
for i in $(seq 0 $((p-1))); do ( for t in 1 2 3 4 5 6; do nice -n 12 node film.cjs $o $((a+i)) $b $p >> $o/log$i.txt 2>&1 && break; sleep 2; done ) & done; wait; echo done; ls $o/*.bin | wc -l
