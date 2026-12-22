# Progress

Last updated: 2026-09-11

Running status of the build. For running and deploying it see
[OPERATIONS.md](OPERATIONS.md).

## Where it stands

Playable end to end. 272 tests pass, both typechecks are clean, the production
build works, and a full two-player game has been driven to completion against
the built server. The client has now also been opened in a real browser (see
Verified).

Nothing is committed — the working tree holds everything.

    npm test                                  # 272 passing
    npx tsc --noEmit -p tsconfig.json         # clean
    npx tsc --noEmit -p web/tsconfig.json     # clean
    npm run build && PORT=8080 npm start

## Built

### Config (tasks 1–5)

Three TOML files per preset — `rules.toml`, `board.toml`, `cards.toml` — all
validated by zod at startup, with cross-file checks (card `move_to` targets
must name a real space, every property group needs a colour, exactly one GO /
jail / gotojail). A bad file stops the process before it listens and names the
file and the field. `configs/siena` is the shipped preset.

### Engine (tasks 6–17)

Pure and seeded, so every test is deterministic. Reducer over
`(state, action, config)` returning a new state plus an ordered event list.
Covers: dice and doubles, movement and GO, buying, rent (including full-set
doubling, rail count, utility dice multiples), building with the even-build
rule and bank supply limits, mortgaging, jail (roll out, fine, card, compulsory
fine after N turns), all nine card effects, auctions, trades, debt, bankruptcy
and winning.

### Server (tasks 18–20, plus the UI pass)

`rooms.ts` holds no sockets and starts no timers — that is what makes rooms
testable without a network. `index.ts` owns the HTTP, the WebSocket and the one
interval that expires deadlines.

- Room registry with codes, seat claims, reconnect tokens, idle cleanup.
- Turn timer with auto-play; a separate, shorter auction clock.
- Actions are attributed to the socket's seat, never to what the payload claims.
- Lobby seat claims (colour and piece) and host rule overrides.

### Client (tasks 21–23, then rebuilt)

React over Vite. Baize-and-brass chrome around a classic board; brass marks
exactly one thing, whose turn it is.

Entry screen, room screen with colour/piece pickers and house-rule controls,
then the game: player rail, board, deed list and log. Overlays for property
info, auctions, trades and drawn cards.

## The UI pass (2026-09-07)

Server changes it needed:

- `GameEvent` gained an optional `fx` payload — `dice`, `move`, `cash`, `card`,
  `jail`, `pay`. Additive, so none of the 165 tests that predated it changed.
- `fx` rides on the broadcast, not inside `RoomView`, so a player joining
  mid-game does not replay somebody else's turn.
- `auction_timer_seconds` (default 10), picked by phase in `armTimer`.
  Reset-on-bid came free from the existing rearm after every accepted action.
- Seats carry a colour and a piece; the host can override nine whitelisted
  rules, each re-validated through the same schema that validates the TOML.

Client:

- `animation.ts` — a pure reducer holding `server` (truth) and `display` (what
  is rendered) with a queue between them. Backlogs past 12 events skip to the
  truth rather than playing catch-up. Unit tested.
- Tokens hop space by space in a layer above the grid and fan out when sharing
  a space. Dice spin on the button press, not on the server's reply. Cash
  changes float off player cards. Cards flip up and hold.
- Payments announce themselves on the board — "Bob pays $24 rent to Alice" —
  because the log is a reference, not the way anyone follows a game.
- Click any space, or any deed in your list, for the full rent ladder with the
  current build level highlighted.
- Trading works off-turn, offers render both sides as labelled chips, and
  properties blocked by buildings anywhere in their group are struck through
  with the reason on hover.
- Pieces are icons in the lobby, on the player cards, and as the board token.

Fixed along the way, all found by re-reading rather than by the compiler:

- The board title could never render — a JSX element is always truthy.
- The animation effect depended on the latest snapshot, so another player
  acting mid-hop snapped a moving token back to its origin and replayed it.
- Vertical tiles had their names offset: the body is rotated as a whole, so the
  colour band's space has to be reserved on the body's own top edge, not on the
  physical side the band sits on.

## Language, watching, and talking (2026-09-08)

- **Two languages.** `web/src/i18n.ts` is the whole of it: the English sentence
  is the lookup key, so an untranslated string still reads as a sentence rather
  than a dotted path. A flag picker sits top-right on every screen and is kept
  in `localStorage`; one `useSyncExternalStore` at the root re-renders the tree
  on a change. The flags are inline SVG, not emoji — Windows has no glyph for
  the regional-indicator characters and renders an empty box.
- **The game log is translated too.** Engine events no longer carry a rendered
  string: `GameEvent` holds a `Line` (`{ key, vars }`), the server stores and
  broadcasts those unrendered, and each client resolves them into its own
  language. A slot may itself hold a line, or a list of them, which is how a
  trade sentence composes without stranding "nothing" in English inside an
  Italian line. Refusals travel the same way. Card wording stays as the preset
  wrote it, since a translated board ships translated cards.
- A card naming a space that does not exist throws at load, so
  `listPresets('configs')` in the tests keeps each board and its cards agreeing.
- **Spectators.** Joining a started game no longer errors: `joinRoom` returns
  `{ seat: null }`, the board is broadcast in full, and one guard in index.ts
  refuses every action from a seatless connection. A full room can still be
  watched.
- **A turn has a visible clock.** `deadlineIn` was already on the wire; the
  centre of the board now draws it for whoever is on the clock (the debtor
  during a debt, not the nominal current player). The auction keeps its own.
- **Game over is a screen, not a sentence.** Final standings by net worth, and
  a rematch button for the host that puts the room back in the lobby with the
  same seats and a fresh seed. Refused while a game is still running.
- **The host can add a minute** to whatever is on the clock, for when somebody
  at the table has to get up. Host only, and only while a clock is actually
  running; the extension is measured from now rather than from the stored
  deadline, so a stamp that has already slipped past still buys a full minute.
  The next action re-arms the timer as usual, so it covers the decision it was
  granted for rather than the whole turn, and the log records each one.
- **Table talk** under the players in the left rail, capped at 60 lines of 200
  characters, deliberately separate from the game log so chatter cannot push
  the moves off the end of it.
- **`CONFIG_DIR`**, defaulting to a path derived from the module's own
  location, so the start-up directory is no longer load-bearing.

## A board in three dimensions (2026-09-11)

The flat CSS grid is still there, and is still what a machine without WebGL
gets. The default is now a board on a wooden table.

- **One engine change, additive as before.** `EventFx` gained
  `{ kind: 'build', space, houses }`, emitted on both buying and selling and
  carrying the level *after* the change, so the client animates toward a number
  rather than having to know which direction it went. No existing test changed.
- **`web/src/three/layout.ts` holds every number and imports nothing** — not
  even three — so the node test runner covers the geometry without a GPU. It
  uses a real board's proportions (square corners, narrower edge tiles) rather
  than the flat board's 11x11 of equal squares; the two views only have to agree
  on which index is which space.
- **Picking is arithmetic, not collision meshes.** One ray against the board's
  top plane, then `spaceAtPoint(x, z)`. A click counts only on pointer-up and
  only if the pointer moved less than five pixels, so orbiting never opens a
  deed. Tested by round-tripping `tileTransform` through `spaceAtPoint` for all
  forty spaces and for all four corners of each of them.
- **The printed board is one draw call.** All forty faces are drawn into a
  single 2048px Canvas2D atlas from the preset and the current language, and the
  quads are merged into one geometry. Only what actually changes — owner
  stripes, mortgage marks — is drawn separately, above the face.
- **Tokens are extruded silhouettes** built from inline SVG paths, with a
  lathe-turned pawn for any piece name we have no silhouette for, the same way
  `pieceGlyph` falls back to a generic marker. The Italian preset's names alias
  onto the same shapes.
- **Dice are scripted, never simulated.** The landing orientation comes from
  `diceEuler(value)` and the tumble interpolates onto it, so a die cannot come
  to rest showing something the server did not roll — the same guarantee the CSS
  cube already gave, for the same reason.
- **Sound is synthesised**, not shipped: dice rattle, token thud, cash ding,
  woodblock on building, jail clank, paper swish. No binary assets, muted by
  default, a speaker toggle beside the language flag.
- **`three` is a lazy chunk.** The main bundle stayed at 67 kB gzipped and the
  board's 165 kB comes down only when somebody actually looks at the table.

### Verified in a browser, against the built server

Two bot players over the socket, watched from Chrome:

- The board draws in both presets and both languages — names, colour bands,
  prices, euro amounts, and the board title across the middle.
- Houses appear on the correct tiles, along the inner edge, and spring up when
  built. Their instance positions were read back out of the scene and checked
  against `houseSlots`.
- Owner stripes appear on purchase; tokens move; dice land in the middle.
- Clicking a street on the 3D board opened its deed with the full rent ladder
  and the right owner — the same dialog the flat board opens.
- The view toggle was switched five times: one canvas afterwards, no console
  errors, no lost-context warning.
- The camera homes to the viewer's own seat and follows the moving token.

### Found this way, and fixed

- **The printed faces were buried inside the slab.** `BOARD_TOP` was the slab's
  centre, not its top, so the whole board rendered black.
- **The two side columns had their colour bands on the outer rim.** The UVs were
  rotated *with* the tile rather than against it. Adding the turns and
  subtracting them agree for the top and bottom edges, which is why only the
  sides were wrong and why it was not obvious from the code.
- `PCFSoftShadowMap` has been removed from three and warns on every construction.

### Not verified

- The phone layout. `.board-3d` is sized by the same rule as `.board`, so it
  should inherit whatever the flat board does, but the window could not actually
  be narrowed in this session. The phone layout was already a stated non-goal.
- `prefers-reduced-motion`. The path is a one-line early return in `animate`,
  but it has not been exercised.
- Hotels. Houses were seen going up; no bot in these runs reached four on a
  street.

## The table takes over the page (2026-09-11)

Two things, in one pass: a bug in the 3D board, and the page around it.

### The dice were inside the board

`web/src/three/fx.ts` kept its own `const BOARD_TOP = 0.22` from before the
printed surface was raised to the top of the slab. The dice settled at
`0.22 + 0.26`, which put their undersides a fifth of a unit *below* the board,
and every hopping token travelled at the same wrong height and then snapped up
when the animation let go of it.

The fix is the deduplication, not the number: `BOARD_TOP`, `SLAB` and `DIE` now
live in `layout.ts` with the rest of the geometry, and `restY(size)` says where
something of a given height rests. Three tests pin it, including one that fails
if the printed surface stops being the top of the slab.

### One stage instead of three columns

The page was a dashboard with a canvas in a box: a 14rem rail, a board column
double-capped at `80vh` inside a column already sized to the viewport height,
and a `1fr` right rail that swallowed the rest of the width to hold two short
cards. The fixed preferences bar sat on top of the deeds panel.

Now the board is a layer behind everything, running to all four edges, and the
rails float on it as panels. The two rails are deliberately the same width: what
is left between them is then already centred, so the board sits in the middle of
the free space without the camera having to know the rails exist. Each rail has
a tab that slides it away, so the table can be looked at on its own.

- A bar across the top holds what you are playing, the room code and the three
  local tastes. It exists so the preferences have somewhere to live that is not
  on top of the deeds.
- Talk and the log take the leftover height in their rails and scroll inside
  themselves, which is where the empty field used to be. The rails are flex
  columns, not grids: they hold different numbers of panels, so which one
  stretches cannot be written as a template.
- The camera rests slightly nearer the viewer than the middle of the board.
  Seen in perspective from above and in front the near half covers more of the
  screen, so aiming at the origin left the board low with a bank of empty table
  under it.
- One vignette over the whole page, so the felt behind the flat board and the
  3D canvas are lit by the same lamp.
- The overlay stack was renumbered — table 0, rails 10, tabs 20, bar 30, modal
  40, toast 50, disconnection 60 — because the modal veil was below the new top
  bar and the preferences were drawing over an open deed.

### One look

The Neon theme is gone: it was a flat purple sheet, and it fought the wooden
table the board now sits on. `web/src/theme.ts`, the style picker, the boot call
in `main.tsx`, the `[data-theme='neon']` block and `tests/theme.test.ts` all
came out, and with them fifteen custom properties that only that theme ever
defined — every `var(--tile-bg, …)` in the file was by then a fallback dressed
up as a choice. `--band`, `--seat` and `--board-bg` stayed: React sets those
inline at runtime.

What is left is the baize table the stylesheet's first comment always described:
felt, brass on exactly one thing, printed paper. Money is set in the board's
serif, because money is printed on the board. The house-rule headings stopped
being tracked capitals — the board's own printing shouts, the interface
labelling itself does not.

### A mistake worth recording

Deleting the theme was done by cutting from the themes banner to the next
banner, having checked only that the neon block was inside the range. It was —
along with the language picker's styles, the turn clock, table talk, the final
standings, the watching badge and the joke die, none of which had anything to do
with the theme, plus the `Flag` component in `Lobby.tsx`. None of it is covered
by a test, and the typecheck only caught `Flag`.

It was recovered from `web/dist/assets/index-7d9vli2u.css` and the built JS,
which happened to be the previous build and the only surviving copy. A selector
diff against that bundle is what found the rest of it, and is worth running
after any large stylesheet deletion here, because nothing else will.

### Verified in a browser

Two bot players, watched from Chrome at 1568x726:

- The table fills the page in 3D; the flat board is square, fitted to whichever
  axis runs out first, and lifted off the felt with a shadow.
- The rails hold their panels at natural heights, talk and the log fill what is
  left, and both rails slide away and come back from their tabs.
- Clicking a space on the 3D board still opens its deed.
- Every new string reaches Italian, including the tab and toggle titles.
- The blurred panels cost nothing measurable: 60fps with and without
  `backdrop-filter`, on this machine's GPU.

### Not verified

- The narrow layout below 68rem. The window could not be narrowed in this
  session — `resize_window` reports success and `innerWidth` does not move, and
  page zoom does not shift the CSS viewport either. The narrow *styles* were
  exercised by forcing them on at full width, and hold up; what is untested is
  the breakpoint firing and the rails starting closed.
- The game-over screen and the auction overlay under the new stacking order.
  Both were renumbered by the same rule as the deed dialog, which was checked.

## Verified, and how

Over the wire against the built server, not just in unit tests:

- A full two-player game to `{"kind":"over","winner":0}`, both clients holding
  identical state.
- Seat claims applied, colours distinct, the reconnect secret never present in
  the room view.
- A host override reaching the actual game — `starting_money: 2000` produced
  players holding 2000 — and a non-host refused.
- All six `fx` kinds with correct shapes, including `passedGo` on a wrapping
  move and its absence on a backwards card move.
- 24 `pay` events in one game with correct payees: rent to the owner, tax to
  the bank.
- An off-turn trade proposal accepted by the server.
- A deliberately broken config exiting before the port opens, naming the file
  and the field.

Since 2026-09-08, in an actual browser against the built server:

- The entry screen, the lobby and a started game all render; switching to
  Italian re-renders every screen, including the house rules and their hints.
- The Italian preset draws correctly end to end — board, pieces, euro amounts,
  and the log line "La partita comincia."
- The turn clock counts down on the board and the chat card sits under the
  players, with messages appearing for the other client.
- Two layout bugs found and fixed this way:
  - A text input reports a wide min-content, which stretched the left rail past
    its 14rem track and put a horizontal scrollbar under it. `.rail` now has an
    explicit shrinkable column.
  - **The side columns' names were reported as cut off at each end.** A
    quarter-turn `transform` does not change the layout box — the name wraps to
    the tile's width and is then drawn across its height — so an oblong tile
    would clip. `writing-mode: vertical-rl` was tried as the fix and reverted:
    it lays vertical text out with per-glyph integer advances, which opens gaps
    inside words ("PROBA BILITÀ", "TA SSA DI LUSSO") and looks worse. What
    shipped is the square guarantee instead: `minmax(0, 1fr)` tracks, so the
    rotation can never be handed an oblong tile.

    Worth recording honestly: **the original clipping does not reproduce here.**
    Tiles measure exactly square at every board width from 480px to 921px, and
    no `.body` overflows its tile at the size the report's screenshot was taken
    at (63px tiles). Content does overflow its own body below ~650px of board —
    the longest street name by 10px at a 40px tile — which on a side column
    reads as a name cut off at the side. That is the standing suspect for a
    small window, and it is a fit problem, not a rotation problem.

Very long single words still break mid-word
rather than spilling out of their tile. That is the deliberate
`overflow-wrap: anywhere` tradeoff, not the clipping bug: at the tile's line
length of 74px they need more than that. Fixing them means a smaller face for
long names only.

**Still not verified visually:** the game-over screen and the rematch button,
which need a finished game to appear; the auction overlay; and the phone
layout. The tile rotation fix is still reasoned from the transform maths.

## Next

Ranked by how much they would matter in play.

1. **No persistence.** State is in memory, so a restart ends every game.
2. **No auth or rate limiting.** `POST /api/rooms` is unmetered and a seat
   belongs to whoever claims it first. Fine on a LAN, not on a public IP.
3. **Two players in one browser share a room token**, since it is keyed by room
   code in `localStorage`. Only a problem when testing with two tabs.
4. **The game-over screen has never been seen**, only typechecked.
6. **Three moderate npm advisories** from `qs` via `body-parser` via Express 4.
7. **`react`/`react-dom` sit in `dependencies`**, so a production install pulls
   them in even though they are bundled at build time.
8. **No phone layout and no bots.** Still deliberate non-goals. Spectators,
   chat, a rematch, two languages, a 3D board and sound now exist.
9. **`nearest` cards multiply normal rent** rather than replacing the utility
   formula, so a 10× utility card overpays a single-utility owner. Marked with
   a `ponytail:` comment in `src/engine/cards.ts`.
10. **The board is fixed at 40 spaces** — `gridPos` assumes an 11×11 perimeter.
    The engine itself does not care.
11. **No client component tests.** `animation.ts` and `gridPos` are covered;
    the React components are not.
