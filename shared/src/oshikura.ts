// Oshikura: bump the others off a shrinking ring. These rules run on the server, which decides
// the game, and on every phone, which uses them to predict it. `step` therefore avoids anything
// engines may round differently (no trig, no exp), and takes no randomness.

import type { BotLevel } from "./room.ts";

export const OSHIKURA = "oshikura";

export const TICK_RATE = 30;
export const ROUNDS = 3;
export const ROUND_TICKS = 60 * TICK_RATE;
export const COUNTDOWN_TICKS = 3 * TICK_RATE;
export const ROUND_END_TICKS = 3.5 * TICK_RATE;
export const PODIUM_TICKS = 10 * TICK_RATE;

export const BODY_R = 1;
export const DASH_TICKS = 2 * TICK_RATE;
export const SHRINK_WARN_TICKS = 2.5 * TICK_RATE;
const SHRINK_TICKS = TICK_RATE;

const DT = 1 / TICK_RATE;
const ACCEL = 22 * DT;
const DRAG = 0.93;
const DASH = 9;
const BOUNCE = 0.85;

/** When each shrink starts, in seconds, and the share of the starting radius it leaves. */
const SHRINKS: [number, number][] = [
  [10, 0.88],
  [19, 0.76],
  [27, 0.64],
  [34, 0.53],
  [41, 0.42],
  [47, 0.32],
  [53, 0.22],
];

export interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Unit vector the body faces; a dash goes this way. */
  fx: number;
  fy: number;
  /** Ticks until the next dash is allowed. */
  dash: number;
  alive: boolean;
  /** Tick the body fell, or -1. */
  out: number;
}

export interface World {
  tick: number;
  /** Ring radius at the start of the round. */
  r0: number;
  bodies: Body[];
}

/** Steering in [-1, 1] on each axis, and whether dash is held. */
export interface Input {
  x: number;
  y: number;
  dash: boolean;
}

export interface Hit {
  a: number;
  b: number;
  x: number;
  y: number;
  /** Closing speed at impact. */
  power: number;
}

/** Closing speed below which a bump is only two bodies leaning on each other: no sound, no sparks. */
export const BUMP_MIN = 2.5;

export type Phase = "countdown" | "play" | "roundEnd" | "podium";
export const PHASES: Phase[] = ["countdown", "play", "roundEnd", "podium"];

export const IDLE: Input = { x: 0, y: 0, dash: false };

/** The ring is larger for more players, so a duel and a crowd are equally tight. */
export const startRadius = (players: number) => 7 + 0.8 * players;

export function radiusAt(r0: number, tick: number) {
  let share = 1;
  for (const [at, next] of SHRINKS) {
    const since = tick - at * TICK_RATE;
    if (since < 0) break;
    share = since >= SHRINK_TICKS ? next : share + ((next - share) * since) / SHRINK_TICKS;
  }
  return r0 * share;
}

/** The radius the ring is about to shrink to, while its warning shows; otherwise null. */
export function shrinkWarning(r0: number, tick: number) {
  for (const [at, next] of SHRINKS) {
    const until = at * TICK_RATE - tick;
    if (until > SHRINK_WARN_TICKS) return null;
    if (until > -SHRINK_TICKS) return r0 * next;
  }
  return null;
}

/** Everyone starts evenly spaced, facing the centre; each round turns the circle. */
export function createWorld(players: number, round: number): World {
  const r0 = startRadius(players);
  const bodies: Body[] = [];
  for (let i = 0; i < players; i++) {
    const angle = (i / players) * Math.PI * 2 + round * 2.4;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    bodies.push({ x: cos * r0 * 0.55, y: sin * r0 * 0.55, vx: 0, vy: 0, fx: -cos, fy: -sin, dash: 0, alive: true, out: -1 });
  }
  return { tick: 0, r0, bodies };
}

/** Advances the world one tick, in place, and reports the bumps that happened. */
export function step(world: World, inputs: Input[]): Hit[] {
  const { bodies } = world;
  const hits: Hit[] = [];

  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    if (!b.alive) continue;
    const input = inputs[i] ?? IDLE;
    let { x, y } = input;
    const length = Math.sqrt(x * x + y * y);
    if (length > 1) {
      x /= length;
      y /= length;
    }
    if (length > 0.05) {
      b.fx = input.x / length;
      b.fy = input.y / length;
    }
    b.vx += x * ACCEL;
    b.vy += y * ACCEL;
    if (b.dash > 0) b.dash--;
    else if (input.dash) {
      b.vx += b.fx * DASH;
      b.vy += b.fy * DASH;
      b.dash = DASH_TICKS;
    }
    b.vx *= DRAG;
    b.vy *= DRAG;
    b.x += b.vx * DT;
    b.y += b.vy * DT;
  }

  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const [a, b] = [bodies[i], bodies[j]];
      if (!a.alive || !b.alive) continue;
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const distance = Math.sqrt(dx * dx + dy * dy);
      if (distance >= BODY_R * 2 || distance === 0) continue;
      const [nx, ny] = [dx / distance, dy / distance];
      const closing = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (closing < 0) {
        // Equal weights: each takes half of the bounce.
        const push = (-(1 + BOUNCE) * closing) / 2;
        a.vx -= push * nx;
        a.vy -= push * ny;
        b.vx += push * nx;
        b.vy += push * ny;
        hits.push({ a: i, b: j, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, power: -closing });
      }
      const overlap = (BODY_R * 2 - distance) / 2;
      a.x -= nx * overlap;
      a.y -= ny * overlap;
      b.x += nx * overlap;
      b.y += ny * overlap;
    }
  }

  const radius = radiusAt(world.r0, world.tick);
  for (const b of bodies) {
    if (b.alive && b.x * b.x + b.y * b.y > radius * radius) {
      b.alive = false;
      b.out = world.tick;
    }
  }

  world.tick++;
  return hits;
}

export const roundOver = (world: World) =>
  world.tick >= ROUND_TICKS || world.bodies.filter((b) => b.alive).length <= 1;

/** Negative when `a` did better than `b`: standing beats fallen, then nearer the centre, then fell later. */
function compare(a: Body, b: Body) {
  if (a.alive !== b.alive) return a.alive ? -1 : 1;
  if (a.alive) return a.x * a.x + a.y * a.y - (b.x * b.x + b.y * b.y);
  return b.out - a.out;
}

/** Points for the round: one for every player you outlasted. Equal results score the same. */
export const roundPoints = (world: World) =>
  world.bodies.map((a) => world.bodies.filter((b) => compare(a, b) < 0).length);

/** A repeatable value in [-1, 1], so bots waver without the server needing randomness. */
function waver(a: number, b: number) {
  return ((Math.imul(Math.imul(a, 73856093) ^ Math.imul(b, 19349663), 2654435761) >>> 0) / 2 ** 31) - 1;
}

/**
 * How each level plays. A bot has the same body and speed as a player; only its choices differ.
 * `guard`: the share of the safe radius beyond which it backs off the edge. `drive`: how hard it
 * steers. `sway`: how far off-target it aims. `nerve`: how lined-up it must feel before dashing
 * (lower dashes more). `lead`: seconds it aims ahead of a moving target.
 */
const BOTS: Record<BotLevel, { guard: number; drive: number; sway: number; nerve: number; lead: number }> = {
  easy: { guard: 0.74, drive: 0.6, sway: 0.9, nerve: 0.55, lead: 0 },
  normal: { guard: 0.6, drive: 0.85, sway: 0.5, nerve: 0, lead: 0 },
  hard: { guard: 0.55, drive: 1, sway: 0.15, nerve: -0.7, lead: 0.25 },
};

/** A bot that guards its footing first, then goes for whoever is nearest. Every level is meant to be beatable. */
export function botInput(world: World, me: number, level: BotLevel = "normal"): Input {
  const self = world.bodies[me];
  if (!self.alive) return IDLE;
  const bot = BOTS[level];
  const safe = shrinkWarning(world.r0, world.tick) ?? radiusAt(world.r0, world.tick);
  const fromCentre = Math.sqrt(self.x * self.x + self.y * self.y);

  if (fromCentre > safe * bot.guard) {
    const outward = self.x * self.vx + self.y * self.vy > 0;
    return { x: -self.x / fromCentre, y: -self.y / fromCentre, dash: fromCentre > safe * 0.85 && outward };
  }

  let target: Body | null = null;
  let nearest = Infinity;
  for (const other of world.bodies) {
    if (other === self || !other.alive) continue;
    const d = (other.x - self.x) ** 2 + (other.y - self.y) ** 2;
    if (d < nearest) [nearest, target] = [d, other];
  }
  if (!target) return IDLE;

  const mood = waver(world.tick >> 4, me);
  const [dx, dy] = [target.x + target.vx * bot.lead - self.x, target.y + target.vy * bot.lead - self.y];
  const distance = Math.sqrt(dx * dx + dy * dy) || 1;
  // Aim a little to one side, and only sometimes commit to a dash.
  const x = dx / distance - (dy / distance) * mood * bot.sway;
  const y = dy / distance + (dx / distance) * mood * bot.sway;
  const pushesOutward = dx * target.x + dy * target.y > 0;
  return { x: x * bot.drive, y: y * bot.drive, dash: distance < 3.5 && pushesOutward && mood > bot.nerve };
}

const BODY_FIELDS = 9;

/** The world as a flat list of numbers, the form it is sent in. */
export const packWorld = (world: World) => [
  world.tick,
  world.r0,
  ...world.bodies.flatMap((b) => [b.x, b.y, b.vx, b.vy, b.fx, b.fy, b.dash, b.alive ? 1 : 0, b.out]),
];

export function unpackWorld(packed: number[]): World {
  const bodies: Body[] = [];
  for (let i = 2; i + BODY_FIELDS <= packed.length; i += BODY_FIELDS) {
    const [x, y, vx, vy, fx, fy, dash, alive, out] = packed.slice(i, i + BODY_FIELDS);
    bodies.push({ x, y, vx, vy, fx, fy, dash, alive: alive === 1, out });
  }
  return { tick: packed[0], r0: packed[1], bodies };
}

/** Inputs travel as [x, y, dash] with the axes in hundredths, so both sides step with identical values. */
export const packInput = (input: Input) => [Math.round(input.x * 100), Math.round(input.y * 100), input.dash ? 1 : 0];

/** Reads an input from a phone, trusting nothing about it. */
export function unpackInput(packed: unknown, at = 0): Input {
  const list = Array.isArray(packed) ? packed : [];
  const axis = (value: unknown) => (Number.isFinite(value) ? Math.max(-100, Math.min(100, value as number)) / 100 : 0);
  return { x: axis(list[at]), y: axis(list[at + 1]), dash: list[at + 2] === 1 };
}

/** What a phone needs to draw the game around the world itself. */
export interface OshikuraSeat {
  /** The player's id in the room, or "" for a bot. */
  id: string;
  name: string;
  /** Set for a bot. */
  level?: BotLevel;
}

export interface OshikuraInfo {
  seats: OshikuraSeat[];
  round: number;
  /** Total points so far, by seat. */
  scores: number[];
  /** Points from the round just played, by seat; empty before the first result. */
  gained: number[];
}

/** One update of the game, sent to each phone several times a second. */
export interface OshikuraSnap {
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
