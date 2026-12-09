#!/bin/sh
set -eu
exec xvfb-run -a sh -c '
  x11vnc -display "$DISPLAY" -nopw -forever -shared -rfbport 5900 >/dev/null 2>&1 &
  exec node login.mjs
'
