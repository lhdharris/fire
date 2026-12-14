#!/usr/bin/env bash
# Build the fire desktop app into desktop/dist/ with electron-builder. On GitHub the release workflow
# (.github/workflows/release.yml) builds every platform on its own machine and signs the Mac app.
#   ./make-app.sh stage    only assemble desktop/stage/ (the app's files; ./run-app.sh runs them)
#   ./make-app.sh linux    build for this Linux machine (AppImage)
#   ./make-app.sh win|mac  build that platform (mac needs a Mac to be signed)
# The app shows the release version of public/ (RELEASE = true: just the fire, christmas, dull
# colours, sleep), with the 60 fps clip only.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
S=desktop/stage
rm -rf "$S"; mkdir -p "$S/web/media"
cp desktop/main.js desktop/preload.js server.js "$S/"
node -e 'const p=require("./desktop/package.json"); for (const k of ["devDependencies","scripts","build"]) delete p[k]; require("fs").writeFileSync(process.argv[1], JSON.stringify(p, null, 2))' "$S/package.json"
cp public/index.html public/audio.js public/xmas-shapes.js public/regions.js "$S/web/"
# The drawn regions (key R in the dev page saves them here): the app ships them as drawn.
if [ -f public/regions.json ]; then cp public/regions.json "$S/web/"; else echo "[]" > "$S/web/regions.json"; fi
cp public/media/fire-loop60.webm "$S/web/media/"
sed 's/^const RELEASE = false;$/const RELEASE = true;/' public/app.js > "$S/web/app.js"
grep -q '^const RELEASE = true;$' "$S/web/app.js" || { echo "make-app: couldn't switch on RELEASE in app.js" >&2; exit 1; }
case "${1:-stage}" in
  stage) ;;
  linux|win|mac) cd desktop && npx --no-install electron-builder --"$1" ;;
  *) echo "usage: $0 [stage|linux|win|mac]" >&2; exit 1 ;;
esac
