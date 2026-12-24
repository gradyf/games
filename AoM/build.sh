#!/usr/bin/env bash
# Builds the Steam Deck and Mac versions into build/.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p build/steam-deck
godot=${GODOT:-godot}
"$godot" --headless --path . --export-release "Steam Deck"
"$godot" --headless --path . --export-release "Mac"
# Godot can report success without writing a file.
test -s build/steam-deck/AoM.x86_64
test -s build/AoM-mac.zip
tar -czf build/AoM-steam-deck.tar.gz -C build/steam-deck AoM.x86_64
