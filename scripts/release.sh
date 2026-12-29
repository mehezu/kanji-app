#!/usr/bin/env bash
# scripts/release.sh "What changed, in one plain sentence." [--shell]
# Tests, builds and prepares an update in release/. Commit and push to main to ship it.
#   (default)  screens and study logic only: phones pick it up by themselves
#   --shell    also builds a new Android app; needed only when android/ changed
set -euo pipefail
cd "$(dirname "$0")/.."
NOTES=$1; L=release/latest.json
get() { node -p "try{JSON.parse(require('fs').readFileSync('$L'))$1}catch{0}"; }
(cd web && { [ -d node_modules ] || npm ci; } && node --test test/engine.test.mjs | grep -E '^# (pass|fail)' && node --test test/engine.test.mjs >/dev/null)
WV=$(( $(get .web.version) + 1 )); SV=$(get .shell.version)
if [ "${2:-}" = --shell ]; then SV=$((SV + 1)); rm -f release/kigumi-*.apk; android/build.sh "$SV" "$WV"; fi
rm -rf web/dist release/web-*.zip; (cd web && node build.mjs dist && cd dist && zip -qX "../../release/web-$WV.zip" index.html app.js app.css)
sha() { sha256sum "$1" | cut -d' ' -f1; }
MIN=$(cat android/min-shell)
cat > $L <<J
{
  "web": { "version": $WV, "file": "web-$WV.zip", "sha256": "$(sha release/web-$WV.zip)", "minShell": $MIN },
  "shell": { "version": $SV, "file": "kigumi-$SV.apk", "sha256": "$(sha release/kigumi-$SV.apk)" },
  "notes": $(node -p 'JSON.stringify(process.argv[1])' "$NOTES")
}
J
cat $L
