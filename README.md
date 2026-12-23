# Blocky Shooter

A low-poly third-person shooter for the browser.

## Play alone
Open `index.html`.

## Play together
    cd server
    npm install
    npm start

Open `http://localhost:3000`. Others on the same network use `http://<this computer's IP>:3000`.

## Fighting
With two or more players: someone knocked out respawns after 3 seconds, and the first to 5 wins.
Where you hit matters. Injuries last until you respawn.

| Hit | Effect |
|---|---|
| Head | Knocked out instantly |
| Body | 10 hits knocks out; move much slower, no sprint |
| Arm | Comes off after 2 hits: shaky aim. Losing the right arm also halves your fire rate. No arms, no shooting |
| Leg | Limp: slower, weaker jump, no sprint. Worse with both legs |

Arm and leg hits take half as much health as body hits.

## Grenades
You get **3 grenades** each life. Hold **G** to pull the pin and release to throw. The longer you hold (up to about 1.5 seconds), the harder the throw, and looking up throws higher and further, as in real life: level aim lands about 19 units away, aiming 45 degrees up about 52.
The fuse is 3.2 seconds and starts when you pull the pin, so holding on to the end blows it up in your hand (which uses a grenade).
A blast hurts everyone within 6 units, most at the centre, and low cover blocks it. Close in, it takes an arm and leaves you winded. It hurts you too.
Blowing yourself up gives nobody a kill. You can't throw with no arms, and in team mode your blasts don't hurt your team-mates.

**Supply boxes** (amber crates near the middle of the map): stand beside one and you get a grenade back every 1.7 seconds, so empty to full takes about 5 seconds. Step away and the timer restarts.
Playing solo (opening `index.html` directly) has no limit.
The server applies the damage and counts the grenades. The numbers are at the top of `server/server.js`, and the throw speeds are in `NADE` in `index.html`.

## Bots
In the lobby, set **Game** to **Team vs bots** and choose 1 to 6 bots. Everyone playing is on the same team, and the first side to 10 wins.
The setting is shared: changing it changes it for everyone and starts a new match.
Bots stay on the ground floor. They need the server, so there are none if you open `index.html` directly.
The rules are at the top of `server/server.js`.

## Sounds
Sounds are files in `sounds/`, listed in `sounds/manifest.json`. They are free CC0 sounds, mostly from Kenney (see `sounds/CREDITS.md`). `sounds/README.md` explains how to swap them and what each name is for.
Anything missing falls back to the built-in synth.

## Docker
    docker build -t blocky-shooter .
    docker run -p 3000:3000 blocky-shooter
