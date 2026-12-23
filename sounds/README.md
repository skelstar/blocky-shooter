# Sounds

The game plays the files listed in `manifest.json`. Anything missing falls back to a built-in synth,
so a sound can never go silent and you can swap them one at a time.

The files here are **placeholders** that copy the built-in synth. Replace them with real recordings.

## Swapping a sound
1. Put your file in this folder (`.wav`, `.ogg` or `.mp3`; plain names like `boom_1.ogg`, no spaces or folders).
2. Point the sound at it in `manifest.json`:
   ```json
   "boom": { "files": ["boom_1.ogg", "boom_2.ogg"], "volume": 0.8, "pitch": 0.03 }
   ```
   - `files`: one or more. If there are several, a random one plays each time.
   - `volume`: 1 is as recorded, 0.5 is half as loud. Real recordings are usually much louder than the placeholders, so start around 0.3 to 0.6 and adjust by ear.
   - `pitch`: random speed change on every play, as a fraction. `0.04` is up to 4% faster or slower, so repeated sounds (like shots) don't sound identical. `0` turns it off.
3. Reload the page. The browser console says `Loaded N sounds from sounds/`. A file that can't be loaded is skipped with a warning.

Short mono clips (under a second or two for most of these) work best. Sounds are loaded when the page starts, so keep the folder small.

## What plays when
| Name | Plays when |
|---|---|
| `shoot` | Anyone fires their blaster |
| `hit` | You take a hit, or you hit a drone without destroying it |
| `boom` | A grenade goes off, a drone is destroyed, or anyone is knocked out |
| `jump` | You jump or drop into the arena |
| `pad` | A jump pad launches you, or your arms grow back |
| `heal` | Healing at a heal box, or picking up a grenade at a supply box |
| `land` | You land, a grenade bounces hard, or you touch down after dropping in |
| `click` | A button in the Locker |
| `tick` | The beeping of a grenade you are holding |
| `toss` | Anyone throws a grenade |

You can add new names to the manifest, but nothing plays them until the code calls `sfx('name')`.

## Distance
Sounds from other players and bots (their shots, grenade throws, blasts and knock-outs) get quieter the further they are from the camera:
full volume within 4 units, fading to silence at the sound's *reach*. Your own sounds are always full volume.
Reaches are in `SOUND_REACH` near the top of the sound code in `index.html`: `boom` 90, `shoot` 55, `toss` 30, anything else 50.
The arena is about 68 units across, so a grenade going off on the far side is faint and a blaster across the map is barely heard.

## Licences
Keep a note of where each real sound came from and its licence (CC0 needs no credit; CC-BY does) in `CREDITS.md` here.

## Regenerating the placeholders
`node tools/make-placeholder-sounds.mjs` rewrites every file above and the manifest, **including any real sounds you
have put under the same names**. Don't run it once you have replaced anything, or give it another folder:
`node tools/make-placeholder-sounds.mjs /tmp/placeholders`.

## Playing locally and deploying
- Served by the game server (`node server/server.js`) or any static server such as `npx serve . -p 8080`: sounds load.
- Opened straight from disk (`file://`): browsers block loading, so the built-in synth plays.
- The hosted server has the files baked into its image, so new sounds need a release and a Deploy in Kraken.
