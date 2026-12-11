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
  /** The game is for people only: no bots can be seated. */
  noBots?: boolean;
  /** The game brings its own opponent, whose level the host sets. */
  rival?: boolean;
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

/** The catalogue, in the order the lobby shows it. */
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
      id: "Sumo gasing daruma: hantam lawan keluar ring, atau bertahan dan pentalkan mereka.",
      en: "A sumo of spinning daruma tops: knock the others out of the ring, or dig in and throw them back.",
    },
    steps: {
      id: ["Geser untuk bergerak. Tahan Serang lalu lepas: makin lama, makin kencang.", "Tahan Bertahan saat diserang supaya lawan terpental.", "Tiga ring: diam, berputar, lalu miring. Yang terakhir di ring menang."],
      en: ["Drag to move. Hold Charge and let go: the longer, the harder.", "Hold Guard when they come at you, and they are thrown back.", "Three rings: still, spinning, then tilting. The last one in the ring wins."],
    },
  },
  {
    id: "mikoshi",
    name: { id: "Mikoshi", en: "Mikoshi" },
    minPlayers: 1,
    maxPlayers: 5,
    rival: true,
    minutes: 4,
    icon: "⛩️",
    art: "/art/mikoshi.svg",
    shape: "blob",
    accent: "#8fd3ff",
    accent2: "#7b5cff",
    status: "ready",
    blurb: {
      id: "Gotong kuil bersama, balapan lawan kuil saingan, dan jangan sampai tertangkap oni.",
      en: "Carry the shrine together, race the rival shrine, and don't let the oni catch you.",
    },
    steps: {
      id: ["Geser ke arah yang sama untuk mengangkat kuil.", "Hindari lumpur, batu dan rusa. Ambil kado untuk dapat jurus.", "Ketuk Wasshoi! berbarengan untuk melesat. Sampai gerbang duluan!"],
      en: ["Drag the same way to carry the shrine.", "Dodge mud, rocks and deer. Grab gift boxes for powers.", "Tap Wasshoi! together for a burst. Reach the gate first!"],
    },
  },
  {
    id: "spot",
    name: { id: "Cari Bedanya", en: "Spot the Difference" },
    minPlayers: 1,
    maxPlayers: 5,
    noBots: true,
    minutes: 10,
    icon: "🔍",
    shape: "tv",
    accent: "#8ff0c4",
    accent2: "#22b5a0",
    status: "ready",
    blurb: {
      id: "Dua kota mini 3D yang mirip, sepuluh perbedaan tersembunyi. Siapa cepat menemukan, dia yang dapat poin.",
      en: "Two 3D miniature cities that look alike, ten hidden differences. Whoever spots one first takes its points.",
    },
    steps: {
      id: ["Geser untuk memutar, cubit untuk zoom sampai ke kursi dan atap.", "Ketuk perbedaannya. Yang sulit nilainya lebih besar.", "Salah ketuk berarti menunggu 2 detik. Lima babak, poin terbanyak menang."],
      en: ["Drag to rotate, pinch to zoom right down to the chairs and rooftops.", "Tap a difference. Harder ones are worth more.", "A wrong tap costs a 2-second wait. Five stages, most points wins."],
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
  return game.noBots ? choices.slice(0, 1) : choices;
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
