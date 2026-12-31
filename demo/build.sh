#!/bin/sh
# Puts the demo together in a folder that any web server can show: demo/build.sh site
# The demo is the first page. The two windows of `simdata view` stand in view/, with both recorded families.
set -eu
cd "$(dirname "$0")/.."
out=${1:-site}
if [ -e "$out" ]; then
  echo "$out is already there" >&2
  exit 1
fi
mkdir -p "$out/view"
cp demo/index.html demo/demo.js demo/demo.css demo/buttons.css demo/inside.html demo/inside.js demo/inside.css "$out"
python3 demo/data.py families/large > "$out/run.json"
python3 demo/inside.py families/large > "$out/inside.json"
cp simdata/view/*.html simdata/view/*.js simdata/view/*.css families/families.json "$out/view"
cp -R families/small families/large "$out/view"
rm "$out"/view/*/answers.jsonl.xz
touch "$out/.nojekyll" # GitHub Pages: show the files as they are
