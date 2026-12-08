import { BOT_LEVELS, type BotLevel } from "./room.ts";

export type Lang = "id" | "en";

/** "soon" games are listed but cannot be started. */
export type GameStatus = "soon" | "ready";

export interface Game {
  id: string;
  name: Record<Lang, string>;
  minPlayers: number;
  /** Hard limit on seats, people and bots together. */
  maxPlayers: number;
  /** Players are grouped in teams of this size; bots fill incomplete teams. */
  teamSize?: number;
  minutes: number;
  icon: string;
  /** Image shown in place of `icon`, once the game has real art. */
  art?: string;
  /** Outline of the tile behind the art. */
  shape: "arch" | "blob" | "pill" | "tv";
  accent: string;
  /** Second colour of the tile gradient in the dark theme. */
  accent2: string;
  status: GameStatus;
  blurb: Record<Lang, string>;
  /** How to play, in up to three short steps. */
  steps?: Record<Lang, string[]>;
}

/** A room never holds more people than this. */
export const ROOM_MAX = 5;

/** The catalogue, in the order the lobby shows it. Placeholders until the first games are chosen. */
export const GAMES: Game[] = [
  {
    id: "oshikura",
    name: { id: "Oshikura", en: "Oshikura" },
    minPlayers: 2,
    maxPlayers: 5,
    minutes: 4,
    icon: "🏮",
    art: "/art/oshikura.svg",
    shape: "arch",
    accent: "#ff9be6",
    accent2: "#ff8a1f",
    status: "ready",
    blurb: {
      id: "Senggol semua daruma lain sampai jatuh dari arena yang terus mengecil.",
      en: "Bump every other daruma off a ring that keeps shrinking.",
    },
    steps: {
      id: ["Geser untuk menggelinding.", "Ketuk untuk dash dan menyenggol lawan.", "Jangan jatuh. Yang terakhir bertahan menang."],
      en: ["Drag to roll.", "Tap to dash and bump the others.", "Don't fall off. The last one standing wins."],
    },
  },
  {
    id: "game-2",
    name: { id: "Game 2", en: "Game 2" },
    minPlayers: 2,
    maxPlayers: 4,
    teamSize: 2,
    minutes: 4,
    icon: "🤝",
    shape: "blob",
    accent: "#8fd3ff",
    accent2: "#7b5cff",
    status: "soon",
    blurb: {
      id: "Main berpasangan. Kalau ganjil, bot ikut main.",
      en: "Played in pairs. A bot joins if the count is odd.",
    },
  },
];

/** Bots needed to reach the minimum and to complete every team. */
export function botsNeeded(game: Game, players: number) {
  const team = game.teamSize ?? 1;
  return Math.ceil(Math.max(players, game.minPlayers) / team) * team - players;
}

/** A game can run only if people and bots together stay within its limit. */
export const fitsGroup = (game: Game, players: number) =>
  players + botsNeeded(game, players) <= game.maxPlayers;

/** How many bots a host may seat: at least what the game needs, at most its free seats, teams complete. */
export function botChoices(game: Game, players: number) {
  const choices: number[] = [];
  for (let bots = botsNeeded(game, players); players + bots <= game.maxPlayers; bots += game.teamSize ?? 1) choices.push(bots);
  return choices;
}

/** The bots to seat: `wanted` when it is a valid choice, otherwise the fewest the game needs, at the normal level. */
export function botLevels(game: Game, players: number, wanted: unknown): BotLevel[] {
  const valid =
    Array.isArray(wanted) &&
    botChoices(game, players).includes(wanted.length) &&
    wanted.every((level) => BOT_LEVELS.includes(level));
  return valid ? wanted : Array<BotLevel>(fitsGroup(game, players) ? botsNeeded(game, players) : 0).fill("normal");
}

/** A game can be started once it is built and the group fits it. */
export const canStart = (game: Game, players: number) => game.status === "ready" && fitsGroup(game, players);
