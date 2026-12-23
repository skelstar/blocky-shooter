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

## Bots
In the lobby, set **Game** to **Team vs bots** and choose 1 to 6 bots. Everyone playing is on the same team, and the first side to 10 wins.
The setting is shared: changing it changes it for everyone and starts a new match.
Bots stay on the ground floor. They need the server, so there are none if you open `index.html` directly.
The rules are at the top of `server/server.js`.

## Docker
    docker build -t blocky-shooter .
    docker run -p 3000:3000 blocky-shooter
