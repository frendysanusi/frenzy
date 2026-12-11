<div align="center">

<img src="web/public/logo.svg" alt="Frenzy logo" width="120" />

# Frenzy

**Short 3D games for you and your favourite people.**

Open a room, share the link, play from your phones.

![Status](https://img.shields.io/badge/status-early-a78bfa)
![TypeScript](https://img.shields.io/badge/TypeScript-6d3df5?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-6d3df5?logo=react&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-6d3df5?logo=vite&logoColor=white)

</div>

---

## What it is

- Short 3D multiplayer games, about 4 minutes a round
- For up to 5 friends, with bots filling empty seats
- Phone-first, with no install and no sign-up
- Indonesian by default, English available

> **Status:** early. Shared rooms work and three games are playable: Oshikura (a sumo of spinning daruma tops on three different rings) Mikoshi (carry a festival shrine together against a rival shrine, with an oni on your heels) and Spot the Difference (two miniature 3D cities, ten hidden differences, first to tap one scores).

## Run it

Needs Node.js.

```bash
npm install
npm run dev:server   # game server
npm run dev          # lobby, in a second terminal
```

Then open http://localhost:5173.

## Tech stack

| Part | Choice | Status |
|---|---|---|
| Language | TypeScript | In use |
| Lobby | React, Vite, plain CSS | In use |
| Packages | npm workspaces | In use |
| 3D | Three.js | In use |
| Real-time rooms | Colyseus | In use |
| Physics | Rapier | Planned |

## Layout

| Folder | What it holds |
|---|---|
| `web/` | The lobby |
| `shared/` | The game catalogue, group size rules and room types |
| `server/` | The game server that holds the rooms |

## Docs

- [PRD.md](PRD.md): what Frenzy is and what it must do
- [PLAN.md](PLAN.md): tech stack, engineering rules and milestones

## Credits

- Music in Mikoshi: "Menu Music" by wipics, from [OpenGameArt](https://opengameart.org/content/menu-music-2), released under CC0.
- Music in Oshikura: "Samurai" by TAD, from [OpenGameArt](https://opengameart.org/content/samurai), licensed [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Re-encoded to AAC.
- Display font: Fredoka, SIL Open Font License.

---

<div align="center">

Made by **frennn**

</div>
