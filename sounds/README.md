# Sounds

The game plays the files listed in `manifest.json`. Anything missing falls back to a built-in synth,
so a sound can never go silent and you can swap them one at a time.

The files here are free CC0 sounds (see `CREDITS.md` for where each came from). Replace any of them with your own.

## Swapping a sound
1. Put your file in this folder (`.ogg`, `.wav` or `.mp3`; plain names like `boom_1.ogg`, no spaces or folders).
2. Point the sound at it in `manifest.json`:
   ```json
   "boom": { "files": ["boom_1.ogg", "boom_2.ogg"], "volume": 0.8, "pitch": 0.03 }
   ```
   - `files`: one or more. If there are several, a random one plays each time.
   - `volume`: 1 is as recorded, 0.5 is half as loud. Most sounds are well below 1 here because the source files are loud; adjust by ear.
   - `pitch`: random speed change on every play, as a fraction. `0.04` is up to 4% faster or slower, so repeated sounds (like shots) don't sound identical. `0` turns it off.
3. Reload the page. The browser console says `Loaded N sounds from sounds/`. A file that can't be loaded is skipped with a warning.

Short mono clips (under a second or two for most of these) work best. Sounds are loaded when the page starts, so keep the folder small.

## What plays when
| Name | Plays when |
|---|---|
| `shoot` | You fire your blaster |
| `hit` | You take a hit, or you hit a drone without destroying it |
| `boom` | A grenade goes off, a drone is destroyed, or someone is knocked out |
| `jump` | You jump or drop into the arena |
| `pad` | A jump pad launches you, or your arms grow back |
| `heal` | Healing at a heal box, or picking up a grenade at a supply box |
| `land` | You land, a grenade bounces hard, or you touch down after dropping in |
| `click` | A button in the Locker |
| `tick` | The beeping of a grenade you are holding |
| `toss` | You throw a grenade |

You can add new names to the manifest, but nothing plays them until the code calls `sfx('name')`.

## Licences
Keep a note of where each sound came from and its licence in `CREDITS.md` here (CC0 needs no credit; CC-BY does).

## Playing locally and deploying
- Served by the game server (`node server/server.js`) or any static server such as `npx serve . -p 8080`: sounds load.
- Opened straight from disk (`file://`): browsers block loading, so the built-in synth plays.
- The hosted server has the files baked into its image, so new sounds need a release and a Deploy in Kraken.
