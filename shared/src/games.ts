export type Lang = "id" | "en";

/** "soon" games are listed but cannot be started; "ready" games need a `url`. */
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
  accent: string;
  status: GameStatus;
  url?: string;
  blurb: Record<Lang, string>;
  /** How to play, in up to three short steps. */
  steps?: Record<Lang, string[]>;
}

/** A room never holds more people than this. */
export const ROOM_MAX = 5;

/** The catalogue, in the order the lobby shows it. Placeholders until the first games are chosen. */
export const GAMES: Game[] = [
  {
    id: "game-1",
    name: { id: "Game 1", en: "Game 1" },
    minPlayers: 2,
    maxPlayers: 5,
    minutes: 4,
    icon: "🎲",
    accent: "#b79cf0",
    status: "soon",
    blurb: {
      id: "Semua lawan semua. Game pertama sedang disiapkan.",
      en: "Everyone for themselves. The first game is on its way.",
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
    accent: "#f0c04a",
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
