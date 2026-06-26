# Diplomacy Turn Resolver

An online, real-time turn resolver for the board game **Diplomacy** (standard
1901 map, 7 powers, 34 supply centers, 18 to win). Players join from their
phones to negotiate and write orders; a game master runs the session from a
computer — controlling timers, assigning nations, and resolving each turn.

![board](https://img.shields.io/badge/map-standard%20variant-blue) ![tests](https://img.shields.io/badge/engine-DATC%20tested-green)

## Features

- **Tap-to-order board** (backstabbr-style): tap a piece → choose Move / Support /
  Convoy / Hold → tap the target. Only **legal** moves are offered and possible
  destinations are highlighted. Armies are circles, fleets are rectangles, supply
  centers are dots colored by owner. **Black arrows = moves, red = support**,
  dashed = convoy, and an extra ring marks a holding unit. Every order is also
  shown as written text (`A PAR - BUR`, `F MAO S A SPA - POR`).
- **Full, DATC-tested adjudication** — support cutting, standoffs, head-to-head,
  beleaguered garrison, convoys (incl. multi-fleet and disruption), the
  no-self-dislodge rule, circular movement, and convoy paradoxes (Szykman rule).
- **Real-time multiplayer** over WebSockets. Create a game → share a 4-letter
  code / link / QR → players claim one of the 7 nations. Reconnect anytime.
- **Game-master controls** — negotiation & order-writing timers (the negotiation
  timer auto-chains into the writing timer; both pausable / extendable / skippable),
  a submission tracker, manual **Resolve**, per-order override, and nation
  (re)assignment. Submitting is unlocked once the move timer starts; orders stay
  editable until Resolve is pressed.
- **Every phase**: Spring/Fall **movement**, **retreats** (choose a destination or
  disband), and **winter adjustments** (build on vacant home centers / disband),
  with automatic supply-center ownership updates and 18-center victory detection.
- **Persistent**: multiple concurrent games saved to SQLite; survives restarts.

## How it works (roles)

- **Game master** (desktop): creates the game, assigns/reassigns nations, runs the
  timers, and clicks Resolve to advance each phase. The GM can view and override
  any nation's orders and is a referee (not a player).
- **Players** (mobile): open the link / scan the QR, pick a nation, negotiate, and
  write orders by tapping the map. Submit when ready; edit freely until resolution.

## Tech stack

- **Frontend**: React + TypeScript (Vite). Self-rendered SVG board.
- **Server**: Node + TypeScript, `ws` WebSockets, `better-sqlite3` persistence.
- **Shared package**: the map graph, legal-move generation, the adjudicator, and
  the phase machine — used by both client (for highlighting/validation) and server
  (authoritative resolution), so the rules live in exactly one place.

```
packages/
  shared/   map data, types, legal orders, adjudicator, resolution, protocol
  server/   rooms, persistence, websocket router, timers, phase engine
  client/   React app: lobby, board, order entry, GM controls
```

## Develop

```bash
npm install
npm run dev          # server on :8787, client (Vite) on :5173 with proxy
```

Open http://localhost:5173. To play with phones on your LAN, run Vite with
`--host` and have phones hit `http://<your-ip>:5173`.

```bash
npm test             # the shared engine test suite (map, legality, DATC, phases)
npm run build        # production client build (packages/client/dist)
```

## Deploy

The server serves the built client, so one process is all you need.

```bash
docker build -t diplomacy .
docker run -p 8787:8787 -v $PWD/data:/data diplomacy
# open http://localhost:8787
```

Or without Docker:

```bash
npm install && npm run build
PORT=8787 npm start        # serves API, WebSocket, and the built client
```

Environment variables: `PORT` (default 8787), `DB_PATH` (default
`./data/diplomacy.sqlite`), `CLIENT_DIST` (path to the built client).

## Attribution & license

Map geometry/coordinates are derived from the jDip standard map SVG (GPL); the
factual province graph is encoded fresh. See [ATTRIBUTION.md](./ATTRIBUTION.md).
*Diplomacy* was designed by Allan B. Calhamer; this is an independent,
non-commercial project.
