# Operations guide

Everything about running, configuring, deploying and extending this app.
Written 2026-09-07 against the state of the repo at that date.

See [PROGRESS.md](PROGRESS.md) for what is built, what is verified, and what
is next.

- [Running it locally](#running-it-locally)
- [Configuration reference](#configuration-reference)
- [Deploying to another machine](#deploying-to-another-machine)
- [What is missing or could be improved](#what-is-missing-or-could-be-improved)

---

## Running it locally

Requires Node 20.19+ or 22.12+ (verified on Node 26.13.0). No database,
no external service.

### Production mode — one process, one port

    npm ci
    npm run build
    PORT=8080 npm start

PowerShell:

    npm ci
    npm run build
    $env:PORT=8080; npm start

Then open `http://localhost:8080`. Create a room, copy the link it shows
(`http://host:8080/?room=CODE`), open it in a second window or send it to
another player. The host presses **Start game** once at least `min_players`
have joined.

`npm run build` does two things: `tsc -p tsconfig.json` compiles the server to
`dist/`, and `vite build` compiles the client to `web/dist/`. The server serves
the client from `web/dist`, so both must exist before `npm start`.

**`PORT` defaults to 8080** if unset.

**`CONFIG_DIR` defaults to the `configs/` folder next to the built server**, so
the start-up directory does not matter. Set it to point at presets kept
elsewhere.

### Development mode — two terminals, hot reload

    npm run dev     # API + WebSocket on 8080, restarts on file change
    npx vite        # client on 5173, proxies /api and /ws to 8080

Open `http://localhost:5173`. Edit anything under `web/src` and the browser
updates without a reload; edit anything under `src` and the server restarts.

### Tests

    npm test              # 209 tests: engine, config loading, server, animation
    npx tsc --noEmit -p tsconfig.json        # server + engine types
    npx tsc --noEmit -p web/tsconfig.json    # client types

`npm test` runs `npm run typecheck` first (a `pretest` hook), so a type error
fails the test run.

### The one path gotcha

**The server reads `configs/` relative to the current working directory**, not
relative to the executable. Started from anywhere else it dies immediately:

    Error: ENOENT: no such file or directory, scandir 'C:\...\Desktop\configs'

So always start it from the app root, and in a service unit set
`WorkingDirectory` to the app root. (`web/dist` is resolved relative to the
compiled file, so only `configs/` behaves this way. See
[improvements](#what-is-missing-or-could-be-improved).)

---

## Configuration reference

A "preset" is a folder under `configs/` holding exactly three files. Every
folder in `configs/` is loaded at startup and offered in the room-creation
dropdown by its folder name.

    cp -r configs/siena configs/mygame     # then edit the three files
    # restart the server; "mygame" now appears when creating a room

Everything is validated with zod at startup. A bad value stops the process
before it listens, naming the file and the field:

    Error: configs\broken\rules.toml: invalid config
      starting_money: Expected number, received string

That is deliberate — a config error can never surface mid-game.

### `rules.toml`

| Key | Type | Default | Meaning |
|---|---|---|---|
| `starting_money` | int | 1500 | Cash each player begins with. |
| `go_payout` | int | 200 | Paid when a move wraps past GO. |
| `go_exact_bonus` | int | 0 | Extra paid for landing exactly on GO. Set 200 for the common house rule. |
| `free_parking_pot` | bool | false | true = taxes and bank fees pile into a pot collected by whoever lands on Free Parking. |
| `auctions_enabled` | bool | true | false = a declined or unaffordable property simply stays unowned. |
| `double_rent_full_set` | bool | true | Undeveloped property in a complete colour group charges double. |
| `even_build_rule` | bool | true | Houses must be built and sold evenly across a group. |
| `house_supply` | int | 32 | Houses in the bank. Building is blocked when exhausted. |
| `hotel_supply` | int | 12 | Hotels in the bank. |
| `jail_fine` | int | 50 | Cost to leave jail. |
| `jail_max_turns` | int | 3 | Failed rolls before the fine is compulsory. |
| `mortgage_rate` | float | 0.5 | Mortgage value as a fraction of the purchase price. |
| `unmortgage_interest` | float | 0.1 | Surcharge to lift a mortgage (0.1 = pay 110%). |
| `min_players` | int (>=2) | 2 | Host cannot start below this. |
| `max_players` | int (2-8) | 8 | Joining is refused above this. |
| `turn_timer_seconds` | int | 90 | Seconds before the server plays for an idle seat. **0 disables the timer entirely.** |
| `auction_timer_seconds` | int | 10 | Seconds each bidder gets. Any bid resets it. 0 disables the auction clock. |
| `board_title` | string | "Piazza" | Shown in the middle of the board. |
| `currency` | string | "$" | Prefixed to every amount in the UI and the log. |
| `tokens` | string[] (>=2) | eight pieces | The pieces players pick from in the lobby. A distinct one is assigned on join and can be changed until the game starts. `web/src/pieces.ts` maps known names to icons; anything else shows a generic marker. |
| `[theme_colors]` | table | `{}` | Hex colour per property group name, plus `board` for the board background. |

`max_players` must be `>= min_players` or the config is rejected.

**What the turn timer does when it fires**, by phase: `awaiting_roll` rolls,
`awaiting_buy` declines, `awaiting_end` ends the turn, `auction` passes the bid,
and `debt` **declares bankruptcy**. That last one is deliberately harsh so one
absent player cannot freeze the table — a present player has the full timer to
sell, mortgage or trade instead. Set `turn_timer_seconds = 0` among friends who
would rather wait.

### `board.toml`

Exactly 40 spaces, in board order, starting at GO. Each space has a `type`:

| Type | Extra fields | Notes |
|---|---|---|
| `go` | — | Must exist. Index 0. |
| `property` | `name`, `price`, `group`, `rent` (6 numbers), `house_cost` | `rent` is `[base, 1 house, 2, 3, 4, hotel]`. |
| `rail` | `name`, `price`, `rent` (4 numbers) | Rent by how many rails the owner holds. |
| `utility` | `name`, `price`, `dice_multiplier` (2 numbers) | Rent is the dice roll times the multiplier for 1 or 2 utilities held. |
| `tax` | `name`, `amount` | Flat charge. |
| `chance` / `chest` | `name` | Draws from that deck. |
| `jail` | `name` | Just visiting; also where jailed players sit. Must exist. |
| `gotojail` | `name` | Sends the player to `jail` with no GO payout. |
| `freeparking` | `name` | Pays out the pot when `free_parking_pot` is on. |

Cross-checks at load time: there must be exactly one `go`, one `jail` and one
`gotojail`; every `group` named by a property must have a colour in
`theme_colors`; every `move_to` target named by a card must match a space name.

`mortgage_rate` is applied to each buyable space's price at load, so mortgage
values are derived — never listed in `board.toml`.

### `cards.toml`

Two decks, `[[chance]]` and `[[chest]]`. Each card is a `text` (shown in the
log) and one `effect`:

| Effect kind | Fields | Behaviour |
|---|---|---|
| `money` | `amount` (may be negative) | Pay or receive from the bank. |
| `pay_each` | `amount` | Pay that amount to every other solvent player. |
| `collect_each` | `amount` | Collect that amount from every other solvent player. |
| `move_to` | `space` (a board space's exact `name`) | Move there, paying GO if the move wraps, then resolve the landing. |
| `move_rel` | `spaces` (may be negative) | Move relative. Moving backwards past GO pays nothing. |
| `nearest` | `group` (`rail` or `utility`), `multiplier` | Advance to the next such space, and charge that multiple of the normal rent. |
| `jail` | — | Straight to jail, no GO. |
| `get_out_free` | — | Kept by the player; leaves the deck until used or traded. |
| `repairs` | `per_house`, `per_hotel` | Charged across every building the player owns. |

Decks are shuffled from the room seed at game start. A drawn card returns to the
bottom of its deck; `get_out_free` is the sole exception, leaving the deck while
someone holds it.

---

## Deploying to another machine

The app is one Node process listening on one port. It has no database, writes no
files, and keeps all game state in memory.

### Option A — build here, ship the artefact (recommended)

The target machine needs Node and npm, but never needs TypeScript, Vite or the
source. The runtime bundle is about **375 KB of app plus 14 MB of
`node_modules`**.

On this machine:

    npm run build

Copy these five things to the target, preserving the layout:

    dist/                 compiled server
    web/dist/             compiled client
    configs/              your presets
    package.json
    package-lock.json

On the target:

    npm ci --omit=dev
    PORT=8080 node dist/server/index.js

Verified working: a staged copy of exactly these files plus
`npm ci --omit=dev` serves `/api/presets` and the client with no source, no
TypeScript and no dev dependencies present.

A tarball, from the app root:

    npm run build
    tar czf piazza.tgz dist web/dist configs package.json package-lock.json
    # on the target:
    mkdir -p /opt/piazza && tar xzf piazza.tgz -C /opt/piazza
    cd /opt/piazza && npm ci --omit=dev

### Option B — ship the source, build there

Copy the repo (or `git clone` it) without `node_modules`, `dist` or `web/dist` —
all three are already in `.gitignore` — then on the target:

    npm ci
    npm run build
    PORT=8080 npm start

Slower and needs the dev toolchain on the server, but it is one command set and
survives a Node-version mismatch better.

### Do not copy `node_modules` between machines

Nothing in the runtime dependency tree is currently native, but npm installs
platform- and architecture-specific packages as a matter of course. Copying
`node_modules` from Windows to Linux is the classic way to get a deployment that
half-works. Run `npm ci` on the target instead.

### Running it as a service (Linux, systemd)

`/etc/systemd/system/piazza.service`:

    [Unit]
    Description=Piazza
    After=network.target

    [Service]
    Type=simple
    User=piazza
    WorkingDirectory=/opt/piazza
    Environment=PORT=8080
    ExecStart=/usr/bin/node dist/server/index.js
    Restart=on-failure

    [Install]
    WantedBy=multi-user.target

    systemctl daemon-reload && systemctl enable --now piazza

**`WorkingDirectory` is mandatory**, not cosmetic — the server resolves
`configs/` from the working directory and exits at startup if it is wrong.

### Putting it behind a reverse proxy

Nothing in the app requires TLS, but a proxy needs to forward the WebSocket
upgrade on `/ws` or the game silently never connects. nginx:

    location / {
      proxy_pass http://127.0.0.1:8080;
      proxy_http_version 1.1;
      proxy_set_header Upgrade $http_upgrade;
      proxy_set_header Connection "upgrade";
      proxy_set_header Host $host;
      proxy_read_timeout 3600s;
    }

The client picks `wss://` automatically when the page is served over HTTPS, so
no configuration changes on that side.

The long `proxy_read_timeout` matters: a player sitting in a lobby sends nothing
for minutes, and a default 60-second read timeout will cut the socket.

### Firewall and exposure

Open only the proxy's port (443, or 8080 if you are running it bare on a LAN).
There is no authentication of any kind — anyone who can reach the port can
create rooms, and anyone with a room code can take a free seat in that room
before the game starts. That is fine on a LAN or behind a VPN; think twice
before putting it on a public IP.

### Upgrading

Games live in memory only. **Restarting the server ends every game in
progress** — there is no persistence and no reconnect across a restart. Deploy
when nobody is mid-game.

---

## What is missing or could be improved

Ranked roughly by how much they would matter in practice.

### Operational gaps

1. **No persistence.** All state is in memory in `src/server/rooms.ts`. A
   restart or a crash ends every game. Rooms are dropped after an hour with
   nobody connected (`dropEmptyRooms`). Writing each room's state to a JSON file
   on change would survive restarts; nothing in the engine stands in the way,
   since `GameState` is plain data and the reducer is pure.
2. **No authentication and no rate limiting.** `POST /api/rooms` is unmetered —
   anyone reachable can create unlimited rooms, and each lives an hour. A seat
   is claimed by whoever joins first with a room code; only the reconnect token
   in `localStorage` protects it afterwards. Fine for friends, not for the open
   internet.
3. **Three moderate npm advisories** in the production tree, all from
   `qs` via `body-parser` via `express@4`. `npm audit fix` or moving to
   Express 5 clears them. Neither is reachable in a meaningful way here (the
   only JSON body the app parses is `{ preset }`), but they will show up in any
   scan.
4. **`react` and `react-dom` are listed in `dependencies`,** so
   `npm ci --omit=dev` installs them on the server even though they are bundled
   into `web/dist` at build time. Moving them to `devDependencies` would shrink
   the runtime install. Harmless, just untidy.
6. **No health endpoint.** `GET /api/presets` works as a liveness probe, but a
   dedicated `/healthz` would be clearer to a monitor.

### Gameplay gaps

7. ~~Jail cards cannot be traded through the UI.~~ Done in the UI pass — the
   trade dialog now carries them.
8. **No way to sell a property back or hand it over outside a trade,** and no
   "sell all buildings in this group" button — a player raising cash under a
   debt clock clicks the `−` button repeatedly.
9. **`nearest` cards multiply the normal rent** rather than replacing the
   utility formula, so a "pay ten times the dice" utility card overpays when the
   owner holds only one utility. Flagged in-code with a `ponytail:` comment in
   `src/engine/cards.ts`; a `rentOverride` field on `GameState` is the fix if it
   ever matters at the table.
10. **The board is fixed at 40 spaces.** `gridPos` in `web/src/Board.tsx`
    assumes an 11x11 perimeter. The engine itself does not care about the
    count — only the layout does.
11. **No bots, no spectators, no chat, no undo.**

### UI gaps

12. **The turn timer has no visible countdown at all.** The old panel showed a
    static number; the rebuilt client dropped it, and only the auction overlay
    has a clock. A player can be auto-played with no warning. The auction bar
    in `web/src/AuctionOverlay.tsx` is the pattern to copy.
13. **No sound, no dice animation, no movement animation** — tokens teleport,
    and it is easy to miss what happened without reading the log.
14. **The board is unusable at phone width.** The layout drops to one column
    below 60rem, but a 40-space grid at 92vw is still tiny.
15. **No visual indication of whose turn it is on the board itself** — only in
    the player list.

### Testing gaps

16. **No client component tests.** `tests/animation.test.ts` covers the
    animation queue and `tests/board-layout.test.ts` covers `gridPos`, but the
    React components themselves have no coverage. The engine and server are
    well covered (209 tests in total).
17. **No load or concurrency test.** Correct behaviour with a dozen
    simultaneous rooms is assumed, not demonstrated.
