# frames spread over two workers; a frame already there is skipped, so this can be started again
cd "$(dirname "$0")"; export OMP_NUM_THREADS=1; g(){ python film.py "$@" 2>&1 | grep -E --line-buffered "^[0-9]+ [a-z]+ |Traceback|Error" ; }
for o in "p 648 1404 9 FP" "l 1244 576 9 FL"; do set -- $o; g $1 $2 $3 $4 $5 0 264 2 & g $1 $2 $3 $4 $5 1 264 2 & wait; done; echo all done
