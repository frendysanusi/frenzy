// What every real-time game shares: the tick, the phases of a match, the input a phone sends,
// and the interface a game's rules implement so the server and the phones can run them.

import type { BotLevel } from "./room.ts";

export const TICK_RATE = 30;
export const ROUNDS = 3;
export const COUNTDOWN_TICKS = 3 * TICK_RATE;
export const ROUND_END_TICKS = 3.5 * TICK_RATE;
export const PODIUM_TICKS = 10 * TICK_RATE;

export type Phase = "countdown" | "play" | "roundEnd" | "podium";
export const PHASES: Phase[] = ["countdown", "play", "roundEnd", "podium"];

/** Steering in [-1, 1] on each axis, and which of the two buttons are down. */
export interface Input {
  x: number;
  y: number;
  /** The main action: dash, or "wasshoi". */
  dash: boolean;
  /** The second button, in games that have one: use the power held. */
  use?: boolean;
  /** Where a thrown power is aimed, in [-1, 1] on each axis; both 0 leaves the aim to the game. */
  ax?: number;
  ay?: number;
  /** In games where things are tapped: the number of the thing tapped this tick, from 1; 0 for none. */
  pick?: number;
}

export const IDLE: Input = { x: 0, y: 0, dash: false };

/** The highest number a tapped thing can have. */
export const PICK_MAX = 4095;

/** How many numbers one packed input takes. */
export const INPUT_SIZE = 7;

/** Inputs travel as [x, y, dash, use, ax, ay, pick] with the axes in hundredths, so both sides step with identical values. */
export const packInput = (input: Input) => [
  Math.round(input.x * 100),
  Math.round(input.y * 100),
  input.dash ? 1 : 0,
  input.use ? 1 : 0,
  Math.round((input.ax ?? 0) * 100),
  Math.round((input.ay ?? 0) * 100),
  input.pick ?? 0,
];

/** Reads an input from a phone, trusting nothing about it. */
export function unpackInput(packed: unknown, at = 0): Input {
  const list = Array.isArray(packed) ? packed : [];
  const axis = (value: unknown) => (Number.isFinite(value) ? Math.max(-100, Math.min(100, value as number)) / 100 : 0);
  return { x: axis(list[at]), y: axis(list[at + 1]), dash: list[at + 2] === 1, use: list[at + 3] === 1, ax: axis(list[at + 4]), ay: axis(list[at + 5]), pick: Number.isInteger(list[at + 6]) ? Math.max(0, Math.min(PICK_MAX, list[at + 6])) : 0 };
}

/** A repeatable value in [-1, 1], so rules and bots can vary without the server needing randomness. */
export function waver(a: number, b: number) {
  return ((Math.imul(Math.imul(a, 73856093) ^ Math.imul(b, 19349663), 2654435761) >>> 0) / 2 ** 31) - 1;
}

/**
 * A game's rules. They run on the server, which decides the game, and on every phone, which uses
 * them to predict it, so `step` must give the same result everywhere: no randomness, and no maths
 * that engines may round differently.
 */
export interface MatchRules<World, Event> {
  /** How many rounds a match has, when it is not the usual `ROUNDS`. */
  rounds?: number;
  /** How long a finished round's result stays up, in ticks, when the game has something to show first. */
  endTicks?(world: World): number;
  /** The longest a round may last, in ticks. */
  roundTicks: number;
  /** `rival` is the level of the game's own opponent, in games that have one. */
  create(seats: number, round: number, rival: BotLevel): World;
  /** Advances the world one tick, in place, and reports what is worth showing or hearing. */
  step(world: World, inputs: Input[]): Event[];
  /** Ticks played in this round. */
  tick(world: World): number;
  over(world: World): boolean;
  /** Points for the round, by seat. */
  points(world: World): number[];
  bot(world: World, seat: number, level: BotLevel): Input;
  /** Takes a seat out of play once its player has left for good. */
  drop(world: World, seat: number): void;
  pack(world: World): number[];
  unpack(packed: number[]): World;
}

export interface MatchSeat {
  /** The player's id in the room, or "" for a bot. */
  id: string;
  name: string;
  /** Set for a bot. */
  level?: BotLevel;
}

/** What a phone needs to draw a match around the world itself. */
export interface MatchInfo {
  seats: MatchSeat[];
  round: number;
  /** Total points so far, by seat. */
  scores: number[];
  /** Points from the round just played, by seat; empty before the first result. */
  gained: number[];
}

/** One update of a match, sent to each phone several times a second. */
export interface MatchSnap {
  /** Index into `PHASES`. */
  phase: number;
  /** Ticks until the phase ends. */
  left: number;
  /** The last input of this phone the server has applied. */
  ack: number;
  world: number[];
  /** Each seat's current input, packed end to end, so phones can predict the others. */
  inputs: number[];
}
