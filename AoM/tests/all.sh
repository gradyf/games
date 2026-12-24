#!/usr/bin/env bash
# Runs every rules test, one Godot process per test, a few at a time.
cd "$(dirname "$0")/.." || exit 1
log=$(mktemp)
grep -oP '^func \Ktest_\w+' tests/run.gd | xargs -P "$(nproc)" -I{} \
	"${GODOT:-godot}" --headless --path . --script res://tests/run.gd -- {} >"$log" 2>&1
status=$?
grep -vE '^$|^Godot Engine' "$log"
# A script error doesn't change Godot's exit code, so look for it.
if grep -qE 'SCRIPT ERROR|Parse Error' "$log"; then status=1; fi
exit $status
