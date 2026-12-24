# AoM

A classic real-time strategy game for Steam Deck and Mac, made with Godot 4.6.1. This first version has the core loop: gather food, wood and gold, build, train three soldier types that counter each other, and destroy the computer's Town Center. The art is placeholder.

## Play

Get `AoM-steam-deck` or `AoM-mac` from the latest **Games** run under the repo's Actions tab, and unzip it.

- **Steam Deck:** in Desktop Mode, unpack `AoM-steam-deck.tar.gz`, then in Steam choose **Add a Non-Steam Game** and pick `AoM.x86_64`. Use the default Gamepad controller layout. Then play from Gaming Mode.
- **Mac:** open `AoM-mac.zip` and double-click AoM. The app isn't signed with an Apple developer account, so macOS blocks it the first time: open **System Settings → Privacy & Security** and choose **Open Anyway**.

The controls are on the start and pause menu.

## Develop

Open this folder in Godot 4.6.1 and press Play. From a terminal, with `godot` on the path:

```sh
AoM/tests/all.sh   # rules tests, no window
AoM/tests/ui.sh    # plays the real screen with a fake gamepad and mouse (Linux, needs xvfb)
AoM/build.sh       # both builds, into AoM/build/ (needs the export templates)
```

- `sim/` is the game's rules. All the numbers are in `sim/defs.gd`.
- `view/` is graphics, controls and the HUD.
