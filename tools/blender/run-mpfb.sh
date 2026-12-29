#!/bin/sh
# Run a Blender script that uses MPFB, with MPFB loaded from the repo's own folder (tools/blender/mpfb, git-ignored).
#   tools/blender/run-mpfb.sh tools/blender/make_people.py [-- args]
set -e
here=$(cd "$(dirname "$0")" && pwd)
script=$1
shift
BLENDER=${BLENDER:-/Applications/Blender.app/Contents/MacOS/Blender}
BLENDER_USER_RESOURCES="$here/mpfb/user" PYTHONPATH="$here" exec "$BLENDER" --background --factory-startup --python-use-system-env --python "$script" -- "$@"
