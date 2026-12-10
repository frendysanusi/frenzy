/** Longest display name. */
export const NAME_MAX = 12;

/** Seconds a dropped player's seat is held before it is given up. */
export const SEAT_HOLD = 30;

/** Join error code when the room already holds `ROOM_MAX` players. */
export const ROOM_FULL = 4100;

export interface RoomPlayer {
  id: string;
  name: string;
  host: boolean;
  /** False while the seat is held for a player who dropped. */
  connected: boolean;
  votes: string[];
}

/** What every lobby in a room sees. */
export interface RoomView {
  players: RoomPlayer[];
  /** Id of the game in progress, or "" in the lobby. */
  game: string;
  bots: number;
}

/** Messages a lobby sends to its room, each carrying one value. */
export type RoomMessage = "vote" | "name" | "start";

export const BOT_NAME = "Bot";

export const BOT_LEVELS = ["easy", "normal", "hard"] as const;
export type BotLevel = (typeof BOT_LEVELS)[number];

/** What the host sends to start a game: which one, and a level for each bot. */
export interface StartRequest {
  game: string;
  bots: BotLevel[];
  /** The level of the game's own opponent, in games that have one. */
  rival?: BotLevel;
}

export const cleanName = (name: unknown) => (typeof name === "string" ? name.trim().slice(0, NAME_MAX) : "");
