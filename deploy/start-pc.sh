#!/usr/bin/env bash
# piDMX on a Mac or Linux PC. Needs Node.js 20+.
cd "$(dirname "$0")/.."
[[ -d node_modules ]] || npm ci
[[ -f packages/engine/dist/engine.js ]] || npm run build
( sleep 1; command -v open >/dev/null && open http://localhost:8080 || xdg-open http://localhost:8080 ) >/dev/null 2>&1 &
exec node packages/engine/dist/engine.js --port 8080 "$@"
