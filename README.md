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

> **Status:** early. The lobby works in one browser. Shared rooms and the games themselves are not built yet.

## Run it

Needs Node.js.

```bash
npm install
npm run dev
```

Then open http://localhost:5173.

## Tech stack

| Part | Choice | Status |
|---|---|---|
| Language | TypeScript | In use |
| Lobby | React, Vite, plain CSS | In use |
| Packages | npm workspaces | In use |
| 3D | Three.js | Planned |
| Real-time rooms | Colyseus | Planned |
| Physics | Rapier | Planned |

## Layout

| Folder | What it holds |
|---|---|
| `web/` | The lobby |
| `shared/` | The game catalogue and group size rules |

## Docs

- [PRD.md](PRD.md): what Frenzy is and what it must do
- [PLAN.md](PLAN.md): tech stack, engineering rules and milestones

---

<div align="center">

Made by **frennn**

</div>
