#!/usr/bin/env bash
# Start the fire: launch the audio server if needed, then open it in Firefox.
# Move the window to any monitor (Super+Shift+←/→) and press F for full screen.
cd "$(dirname "$(readlink -f "$0")")"
export PORT="${PORT:-8766}"
if ! curl -fs "http://localhost:$PORT/health" >/dev/null 2>&1; then
  nohup node server.js >server.log 2>&1 &
  for _ in $(seq 20); do curl -fs "http://localhost:$PORT/health" >/dev/null 2>&1 && break; sleep 0.1; done
fi
exec firefox --new-window "http://localhost:$PORT"
