#!/usr/bin/env bash
# Runs the UI test on a virtual display. Pass a folder to keep screenshots.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1
log=$(mktemp)
timeout 180 xvfb-run -a -s "-screen 0 1280x800x24" "${GODOT:-godot}" --path . --rendering-driver opengl3 \
	--audio-driver Dummy --script res://tests/ui.gd -- "${1:-}" 2>&1 | tee "$log"
status=${PIPESTATUS[0]}
if grep -qE 'SCRIPT ERROR|Parse Error' "$log"; then status=1; fi
exit "$status"
