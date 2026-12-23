# Piazza

A multiplayer board game about buying and building in the streets of Siena. You
play in the browser, against two bots or with friends.

Play it here: [piazza-vrk5.onrender.com](https://piazza-vrk5.onrender.com/). It is on
a free server, so the first load can take a minute.

![A game in progress on the 3D table](docs/screenshot.jpg)

The rules include auctions, jail, mortgages, even building, trades, debt and
bankruptcy. The host can change house rules and timers in the lobby.

The board, the rules and the cards are in text files, so you can make your own
version without touching the code.

## Running it

You need Node.js 20.19+ or 22.12+.

    npm ci
    npm run build
    PORT=8080 npm start

Open `http://your-server:8080`, create a room and share the link. If you want
HTTPS, put it behind a reverse proxy.

For development, use two terminals:

    npm run dev     # API and WebSocket on 8080
    npx vite        # client on 5173, proxying to 8080

## The board

The players, the deeds and the log are on panels over the 3D table, and you can
slide them out of the way. The `3D` button at the top right switches to a flat
board, which is also what you get if your browser has no WebGL. The speaker next to
it turns on the sound, which is generated in the browser.

Both settings are saved in your browser and don't affect the other players.

## Making a custom game

    cp -r configs/siena configs/mygame

Edit the three files, restart the server, and pick `mygame` when you create a
room.

- `rules.toml`: starting money, GO payout, auctions, jail, mortgage rates,
  build rules, turn and auction timers, board title, currency, pieces, colours.
  The host can change many of these for a single room from the lobby.
- `board.toml`: exactly 40 spaces in board order, starting at GO. Types are
  `go`, `property`, `rail`, `utility`, `tax`, `chance`, `chest`, `jail`,
  `gotojail`, `freeparking`. Property rents are
  `[base, 1 house, 2, 3, 4, hotel]`.
- `cards.toml`: the two decks, `chance` (Surprise) and `chest` (Town Fund). Each
  card has a `text` and an `effect`: `money`, `pay_each`, `collect_each`,
  `move_to`, `move_rel`, `nearest`, `jail`, `get_out_free`, `repairs`.

The files are checked when the server starts. If something is wrong, it stops and
tells you the file, the field and what it expected.

The full config reference and the deployment notes are in `docs/OPERATIONS.md`.
`docs/PROGRESS.md` lists what is done and what comes next.

## Tests

    npm test

There are 289 tests, covering the rules, the config files and the server. The game
engine uses a seeded random generator, so they give the same result every time.

## Limits

- There are no accounts.
- It works on a phone, but the text on the board is small.
- Bots buy, bid, build and answer trades, but never offer one.
- Games are kept in memory, so restarting the server ends them.
- The board always has 40 spaces.

## Disclaimer

A personal, non-commercial project, not affiliated with or endorsed by any
board game publisher.
