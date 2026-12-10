# Frenzy: build plan

Last updated 7 December 2026. Requirements are in [PRD.md](PRD.md).

## Run it

```
npm install
npm run dev:server # game server on port 2567
npm run dev        # lobby at http://localhost:5173, in a second terminal
npm run build      # type-check, then build to web/dist
npm test           # rule tests
npm run test:e2e   # lobby tests in a browser; first run: npx playwright install chromium
```

## Tech stack

| Layer | Choice | Status |
|---|---|---|
| Language | TypeScript | In use |
| Lobby | Vite + React, plain CSS | In use |
| Packages | npm workspaces | In use |
| Game rendering | Three.js, loaded only when a game starts | In use |
| Physics | Rapier | When a game needs it; Oshikura uses its own circle physics |
| Real-time server | Colyseus 0.18 on Node, run from TypeScript with no build step | In use |
| Data | None; rooms live in server memory | In use |
| Transport | WebSocket | In use |
| Hosting | To be decided: a static site for the lobby and an always-on game server near the players | Milestone 5 |
| Tests | Vitest for game rules; Playwright for the lobby | In use |

Rapier has not been tried yet. Check its current docs at the start of its milestone.

## Engineering rules

Latency, speed and availability are the top priorities in the PRD. These rules are how the build meets them.

### Latency

- **The server is the authority.** It runs the game on a fixed tick and sends state; clients send inputs only.
- **Predict your own player.** The client applies its own input immediately, then corrects from the server's answer.
- **Interpolate everyone else.** Other players are drawn slightly in the past, between two server updates, so they move smoothly.
- **One step function.** Each game's rules are a deterministic step in `shared/`, run by both server and client, so prediction and the server agree.
- **Small messages.** Send only what changed, in a binary format, at a fixed rate. Start at 20 updates per second and tune by measuring.
- **Close to the players.** Host the server in the region nearest to Indonesia.
- **WebSocket for now.** WebTransport is faster on bad networks but not yet dependable across phone browsers; revisit later.
- **Test with lag.** Develop with simulated delay and packet loss, never only on localhost.

### Speed

- **The lobby stays light.** Each game and Three.js load only when a game starts, never with the lobby.
- **Load what is needed first.** Show the game as soon as the essentials arrive; preload the voted game while players are still in the lobby.
- **Compress assets.** Draco for models and KTX2 for textures.
- **Budget the frame.** Aim for under 100 draw calls on phones, merge meshes, avoid shadow-casting lights, and cap the pixel ratio.
- **Measure, do not guess.** Track frame rate, draw calls and load time on a mid-range phone from the first playable build.

### Availability

- **Always on.** The server does not sleep when idle, so the first player never waits.
- **Reconnect automatically.** Hold a dropped player's seat for 30 seconds and put them back in the same game.
- **Restart on failure.** Health checks restart a crashed server; players are returned to the lobby with a clear message.
- **Deploy without breaking a game.** Deploy when rooms are empty, and have the client reload when its version does not match the server's.
- **The lobby works without the server.** It is a static site, so it still opens and says the game server is unreachable.

### Also

- **Never trust the client.** The server checks every input.
- **Test the rules.** Game rules and group size rules have unit tests; they are the part most worth testing.

## Code structure

```
frenzy/
  PRD.md, PLAN.md
  package.json          workspaces and top-level scripts
  shared/               code used by both the lobby and the server
    src/games.ts        the game catalogue, its types and the group size rules
    src/room.ts         what a room holds and the messages a lobby sends it
    src/match.ts        what every game shares: tick, phases, inputs, and the rules interface
    src/oshikura.ts     Oshikura's rules: the step function, scoring and the bot
    src/mikoshi.ts      Mikoshi's rules: the street, carrying, tilt, wasshoi, scoring and the bot
    src/rules.ts        every playable game's rules, by id
  web/                  the lobby (and later the game screens)
    index.html
    public/             logo and tab icon
    src/
      App.tsx           lobby page and its state
      components/       GameCard, GameSheet, Roster, SettingsDialog, Modal, Segment
      lib/i18n.ts       interface text, Indonesian and English
      lib/storage.ts    browser-saved settings and the room code
      lib/room.ts       the connection to the room
      games/            GameScreen (controls, HUD, results, sound), prediction, shared scene art
      games/oshikura/   Oshikura's scene and its kit for the game screen
      games/mikoshi/    Mikoshi's scene and its kit
      styles.css
  server/               the game server
    src/index.ts        starts Colyseus
    src/LobbyRoom.ts    one room per room code: players, votes, the game in progress
    src/Match.ts        runs a match of any game inside the room on a fixed tick
  e2e/                  lobby tests that run in a browser
```

To add a game to the lobby, add an entry to `shared/src/games.ts` with its text in both languages.

## Milestones

### 1. Lobby and structure (done)

The lobby lists placeholder games, with settings for name, theme and language. Everything is saved in one browser; the room link does not connect people yet.

### 2. Real rooms (done)

Covers PRD requirements L8 to L12.

- Add `server/` with Colyseus and one lobby room type, joined by room code.
- A room refuses a sixth person.
- Room state: players (name, host flag), votes, and the game in progress.
- The lobby connects on load, shows who is in the room, and shares votes.
- Group size comes from the room; remove the manual picker.
- The host can start a game the group fits; a dropped player can rejoin.
- Starting a game seats bots for the empty places, using `botsNeeded` in `shared/`.
- Move message and state types into `shared/`, and add tests for the group size rules.
- Automatic reconnection with a 30 second seat hold, and a connection indicator in the lobby.

Done when two phones opening the same link see each other and each other's votes.

The lobby finds the server on the same host at port 2567; set `VITE_SERVER_URL` to point it elsewhere. Starting a game is built and rule-tested but cannot be seen until a game is ready.

### 3. First game (built; not yet measured on phones)

Oshikura. The game runs inside the lobby room, so one connection carries both and a reconnect returns to the match. Start the server with `LATENCY=150` to feel it on a slow connection. Still to do from the list below: measuring frame rate and load time on a mid-range phone, and judging the feel under real lag.

- Choose the game and settle the PRD's open questions on controls and orientation.
- Write the rules in `shared/` with tests.
- Server room runs the rules on a fixed tick and sends state to players.
- Three.js scene in `web/`, loaded only when the game starts, with touch and keyboard controls.
- Prediction for your own player and interpolation for the others, tested under simulated lag.
- Measure frame rate, draw calls and load time on a mid-range phone against the PRD targets.
- A bot that can take any seat, so one person can play solo.
- Result screen, then back to the lobby.

Done when 1 to 5 phones can play a full match, with bots filling in, and return to the lobby.

### 4. Second game (built; not yet measured on phones)

Mikoshi, reworked on 10 December into a race against a rival shrine with an oni chasing, hazards and powers. Adding a game now means three things: its rules in `shared/` (implementing `MatchRules`), its scene and kit under `web/src/games/`, and a catalogue entry.

Same steps as milestone 3. Prefer a co-op game, to balance a competitive first one.

### 5. Deploy

- Choose the hosting: a static host for the lobby, and a game server host with a region near Indonesia.
- Deploy the server always on, with health checks. Check the cost of always-on before committing.
- Measure the round trip from Indonesia and compare with the PRD target.
- Test on real phones over mobile data.

## Risks

| Risk | What to do |
|---|---|
| 3D runs poorly on older phones | Keep scenes low-poly, cap the pixel ratio, test on a mid-range phone early in milestone 3 |
| Lag makes action games feel unfair | Follow the latency rules above and test under simulated lag from the first build |
| One server is a single point of failure | Accept for now with health checks and auto-restart; add a second machine if outages happen |
| Two players is the hardest group size to make fun | Test every game with two first |
| Being teamed with a bot feels like being left out | Reshuffle teams every round so nobody keeps the bot |
