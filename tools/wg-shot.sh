#!/bin/sh
# W-G scratch: render model shots of one ghost.  tools/wg-shot.sh clerk "name:extra" ...
# e.g. tools/wg-shot.sh clerk "full:&d=5&y=1" "face:&d=1&y=1.85&r=0"
root=$(cd "$(dirname "$0")/.." && pwd)
kind=$1
shift
list=""
for s in "$@"; do
  n=${s%%:*}
  e=${s#*:}
  list="$list[\"${kind}_$n\",\"models/ghosts/$kind.glb\",\"$e\"],"
done
cd "$root" && ROOT=$root OUT=$KIROCREW_SCRATCH/wg/shots PORT=4232 SHOTS="[${list%,}]" node tools/model-shot.mjs
