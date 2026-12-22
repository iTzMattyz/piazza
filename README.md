# Piazza

A self-hosted, multiplayer property-trading board game in the browser, set in Siena. One Node process, one port. The board, the
rules and the cards all come from editable TOML files, so a custom game is a
new folder rather than a code change.

![A game in progress on the 3D table](docs/screenshot.jpg)

## Features

- Play at once against two bots, or create a room and share the link
- Real-time multiplayer over WebSockets
- 3D board on a wooden table (three.js), with a flat board fallback
- Full rules: auctions, jail, mortgages, even building, trades, debt and bankruptcy
- Board, rules and cards defined in TOML — ships with `siena`
- Per-room house rules and turn/auction timers set by the host in the lobby
- Synthesised sound, no audio assets
- Pure, seeded rules engine, 289 tests in all

## Running it

Requires Node.js 20.19+ or 22.12+.

    npm ci
    npm run build
    PORT=8080 npm start

Open `http://your-server:8080`, create a room, and share the link. Put it behind
a reverse proxy if you want TLS; nothing in the app requires one.

Development, two terminals:

    npm run dev     # API and WebSocket on 8080
    npx vite        # client on 5173, proxying to 8080

## The board

The board fills the page: a wooden table, metal pieces, houses that go up and
dice that are thrown, with the players, the deeds and the log floating over it
on panels you can slide out of the way.

The button marked `3D` in the top-right corner switches to the flat board, which
is also what a browser without WebGL gets. The speaker beside it turns on the
sound, which is synthesised rather than shipped — there are no audio files to
download.

Both are local tastes, kept in the browser. Nobody else at the table sees your
choice, and neither does the server.

## Making a custom game

    cp -r configs/siena configs/mygame

Edit the three files, restart the server, and pick `mygame` when you create a
room.

- `rules.toml` — starting money, GO payout, auctions, jail, mortgage rates,
  build rules, turn and auction timers, board title, currency, pieces, colours.
  The host can override many of these per room from the lobby.
- `board.toml` — exactly 40 spaces in board order, starting at GO. Types are
  `go`, `property`, `rail`, `utility`, `tax`, `chance`, `chest`, `jail`,
  `gotojail`, `freeparking`. Property rents are
  `[base, 1 house, 2, 3, 4, hotel]`.
- `cards.toml` — the two decks, `chance` (Surprise) and `chest` (Town Fund). Each card is a `text` and an
  `effect`: `money`, `pay_each`, `collect_each`, `move_to`, `move_rel`,
  `nearest`, `jail`, `get_out_free`, `repairs`.

Configs are validated at startup. A bad file stops the server with the file,
the field and what it expected — never a crash mid-game.

See `docs/OPERATIONS.md` for the full config reference and deployment to
another machine, and `docs/PROGRESS.md` for what is built and what is next.

## Testing

    npm test

Tests cover the rules engine, config loading and the server. The engine is pure
and seeded, so every test is deterministic.

## What it does not do

No accounts. It fits a phone screen, but the text on the board is small there.
Bots buy, bid, build and answer trades, but never offer one. Games live in memory,
so restarting the server ends games in progress. The board is fixed at 40 spaces.

## Disclaimer

A personal, non-commercial project, not affiliated with or endorsed by any
board game publisher.
