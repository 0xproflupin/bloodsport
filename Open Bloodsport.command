#!/bin/zsh
# On macOS, double-click this file to launch the native comparison.
set -eu
cd "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null 2>&1; then
  local_nodes=("$HOME"/.nvm/versions/node/v*/bin/node(NOn))
  if (( ${#local_nodes} )); then export PATH="${local_nodes[1]:h}:$PATH"; fi
fi
if ! command -v node >/dev/null 2>&1 || [[ ! -x blood/engine || ! -x rust/engine ]] || [[ "$(uname -m)" != arm64 ]]; then
  print "Opening the standalone WebAssembly version."
  exec open Bloodsport.html
fi
export PORT="${PORT:-4177}"
if /usr/bin/curl --silent --fail --max-time 2 "http://127.0.0.1:$PORT/" | /usr/bin/grep -q 'data-native="yes"'; then
  exec open "http://127.0.0.1:$PORT/"
fi
export BLOODSPORT_OPEN=1
exec node serve.js
