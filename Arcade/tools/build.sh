#!/usr/bin/env bash
# Put the whole site together: Arcade/tools/build.sh <output folder> [version]
# The menu of games sits at the top, and each game in a folder of its own beside it:
#   /            the menu (Arcade/)
#   /Warcamp/    /Belay/    /Whereabouts/    /Eyeball/    /FullLock/    /Salvo/    /Overrun/
# With a version, every game's files get addresses of their own (see stamp.sh). Run from the repository root.
set -euo pipefail
out=$1; v=${2:-}
here=$(dirname "$0")
rm -rf "$out"; mkdir -p "$out"
cp -r Arcade/index.html Arcade/manifest.webmanifest Arcade/sw.js Arcade/icons "$out/"
for g in Warcamp Belay Whereabouts Eyeball FullLock Salvo Overrun; do
  cp -r "$g" "$out/$g"
  rm -rf "$out/$g/test" "$out/$g/tools" "$out/$g/docs" "$out/$g/PLAN.md" "$out/$g/README.md"
  if [ -n "$v" ]; then "$here/stamp.sh" "$out/$g" "$v"; fi
done
if [ -n "$v" ]; then
  sed -i "s/const VERSION = '[^']*'/const VERSION = '$v'/" "$out/sw.js"
  grep -q "const VERSION = '$v'" "$out/sw.js"
fi
echo "built $out"
