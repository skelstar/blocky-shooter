# Sky Arena

A low-poly third-person shooter for the browser.

## Play alone
Open `index.html`.

## Play together
    cd server
    npm install
    npm start

Open `http://localhost:3000`. Others on the same network use `http://<this computer's IP>:3000`.

## Fighting
With two or more players: 10 hits knocks someone out, they respawn after 3 seconds, and the first to 5 wins.
The rules are at the top of `server/server.js`.

## Docker
    docker build -t sky-arena .
    docker run -p 3000:3000 sky-arena
