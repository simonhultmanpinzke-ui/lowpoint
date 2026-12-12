#!/bin/bash
# usage: cmd.sh '<json without id>'  — sends a command to live9 and prints the answer
D="$(cd "$(dirname "$0")" && pwd)"
ID=$(date +%s%N)
python3 - "$1" "$ID" "$D" <<'PY'
import json,sys
c=json.loads(sys.argv[1]); c['id']=sys.argv[2]
open(sys.argv[3]+'/cmd.json','w').write(json.dumps(c))
PY
for i in $(seq 1 240); do
  if grep -q "\"id\": *\"$ID\"\|\"id\":\"$ID\"" $D/ans.json 2>/dev/null; then cat $D/ans.json | head -c 4000; echo; exit 0; fi
  sleep 0.5
done
echo "timeout"
