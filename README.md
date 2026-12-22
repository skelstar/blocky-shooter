# Sky Arena

A low-poly third-person shooter for the browser.

## Play alone
Open `index.html`.

## Play together
    cd server
    npm install
    npm start

Open `http://localhost:3000`. Others on the same network use `http://<this computer's IP>:3000`.

## Docker
    docker build -t sky-arena .
    docker run -p 3000:3000 sky-arena
