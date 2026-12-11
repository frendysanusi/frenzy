// Oshikura: a sumo of spinning tops. Wind up and launch to knock the others out of the ring, or
// dig in and turn a charge away. Each round is fought on a different ring: a still one, one that
// spins, and one that tilts. These rules run on the server, which decides the game, and on every
// phone, which uses them to predict it. `step` therefore avoids anything engines may round
// differently (no trig, no exp), and takes no randomness.

import { IDLE, type Input, type MatchRules, TICK_RATE, waver } from "./match.ts";
import type { BotLevel } from "./room.ts";

export const OSHIKURA = "oshikura";

export const ROUND_TICKS = 60 * TICK_RATE;

export const BODY_R = 1;
/** How long a launch has to rest before the next can be wound up. */
export const DASH_TICKS = 1.5 * TICK_RATE;
/** How long the button is held for the hardest launch. */
export const WIND_MAX = 0.9 * TICK_RATE;
/** How long a full guard lasts. It comes back at a third of the speed it is spent. */
export const GUARD_MAX = 1.2 * TICK_RATE;
/** A guard cannot be raised with less than this left, so it cannot be flickered. */
const GUARD_MIN = 8;
export const SHRINK_WARN_TICKS = 2.5 * TICK_RATE;
const SHRINK_TICKS = TICK_RATE;
export const BUMPER_R = 0.9;
/** How far out the bumpers stand, as a share of the ring's first radius. */
export const BUMPER_OUT = 0.45;

const DT = 1 / TICK_RATE;
const ACCEL = 24 * DT;
const DRAG = 0.93;
const DASH_MIN = 7;
const DASH_MAX = 15;
const BOUNCE = 0.85;
/** A bump at least this hard sends the one who took it reeling: sliding, with no say in where. */
const SMASH = 6.5;
const REEL_MAX = 22;
/** How hard a tilted ring pulls downhill, per unit of tilt. */
const SLOPE = 32;

/**
 * The three rings, each harder than the one before. `shrinks`: when each shrink starts, in
 * seconds, and the share of the first radius it leaves.
 */
const STAGES: { shrinks: [number, number][] }[] = [
  // The still ring: nothing but the others and an edge that closes in.
  { shrinks: [[14, 0.86], [26, 0.72], [36, 0.6], [45, 0.48], [53, 0.37]] },
  // The spinning ring: it carries everyone round and flings them outward, faster and faster, past three bumpers.
  { shrinks: [[20, 0.85], [35, 0.7], [48, 0.56]] },
  // The tilting ring: it leans further and further, and the way it leans goes round.
  { shrinks: [[22, 0.86], [40, 0.72], [52, 0.6]] },
];
const stageOf = (stage: number) => STAGES[Math.min(stage, STAGES.length - 1)];

export interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Unit vector the body faces; a launch goes this way. */
  fx: number;
  fy: number;
  /** Ticks until the next launch can be wound up. */
  dash: number;
  /** Ticks the launch has been wound up for. */
  wind: number;
  /** Ticks of guard left. */
  guard: number;
  guarding: boolean;
  /** Ticks left sliding out of control after a hard bump. */
  reel: number;
  alive: boolean;
  /** Tick the body fell, or -1. */
  out: number;
}

export interface World {
  tick: number;
  /** Ring radius at the start of the round. */
  r0: number;
  /** Which ring this is: 0 still, 1 spinning, 2 tilting. */
  stage: number;
  /** A unit vector that goes round with the ring: the first bumper's direction, or the downhill side. */
  ax: number;
  ay: number;
  bodies: Body[];
}

export interface Hit {
  /** A bump between two bodies; one of them turned away by the other's guard; a launch; a bounce off a bumper. */
  kind: "bump" | "parry" | "launch" | "bumper";
  a: number;
  /** The other body, or -1 when there is none. In a parry, the one who guarded. */
  b: number;
  x: number;
  y: number;
  /** How hard: the closing speed of a bump, or the speed of a launch. */
  power: number;
}

/** Closing speed below which a bump is only two bodies leaning on each other: no sound, no sparks. */
export const BUMP_MIN = 2.5;

/** The ring is larger for more players, so a duel and a crowd are equally tight. */
export const startRadius = (players: number) => 9.5 + players;

export function radiusAt(world: Pick<World, "r0" | "tick" | "stage">) {
  let share = 1;
  for (const [at, next] of stageOf(world.stage).shrinks) {
    const since = world.tick - at * TICK_RATE;
    if (since < 0) break;
    share = since >= SHRINK_TICKS ? next : share + ((next - share) * since) / SHRINK_TICKS;
  }
  return world.r0 * share;
}

/** The radius the ring is about to shrink to, while its warning shows; otherwise null. */
export function shrinkWarning(world: Pick<World, "r0" | "tick" | "stage">) {
  for (const [at, next] of stageOf(world.stage).shrinks) {
    const until = at * TICK_RATE - world.tick;
    if (until > SHRINK_WARN_TICKS) return null;
    if (until > -SHRINK_TICKS) return world.r0 * next;
  }
  return null;
}

/** How fast the spinning ring turns, in radians a second. It only speeds up. */
export const spinAt = (world: Pick<World, "tick" | "stage">) => (world.stage === 1 ? 0.3 + (world.tick / TICK_RATE) * 0.012 : 0);

/** How far the tilting ring leans, in radians. It only leans further. */
export const tiltAt = (world: Pick<World, "tick" | "stage">) => (world.stage === 2 ? Math.min(0.05 + (world.tick / TICK_RATE) * 0.0042, 0.28) : 0);

/** How fast the way the tilting ring leans goes round, in radians a second. */
const TILT_TURN = 0.45;

const THIRD = [
  [1, 0],
  [-0.5, 0.8660254037844386],
  [-0.5, -0.8660254037844386],
];

/** Where the spinning ring's three bumpers are. The other rings have none. */
export function bumpersAt(world: World) {
  if (world.stage !== 1) return [];
  const out = world.r0 * BUMPER_OUT;
  return THIRD.map(([c, s]) => ({ x: (world.ax * c - world.ay * s) * out, y: (world.ax * s + world.ay * c) * out }));
}

/** Everyone starts evenly spaced, facing the centre; each round turns the circle. */
export function createWorld(players: number, round: number): World {
  const r0 = startRadius(players);
  const bodies: Body[] = [];
  for (let i = 0; i < players; i++) {
    const angle = (i / players) * Math.PI * 2 + round * 2.4;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    bodies.push({ x: cos * r0 * 0.6, y: sin * r0 * 0.6, vx: 0, vy: 0, fx: -cos, fy: -sin, dash: 0, wind: 0, guard: GUARD_MAX, guarding: false, reel: 0, alive: true, out: -1 });
  }
  return { tick: 0, r0, stage: Math.min(round, STAGES.length - 1), ax: 0, ay: 1, bodies };
}

/** How fast a launch wound up for `wind` ticks leaves. */
export const launchSpeed = (wind: number) => DASH_MIN + ((DASH_MAX - DASH_MIN) * Math.min(wind, WIND_MAX)) / WIND_MAX;

/** Advances the world one tick, in place, and reports what happened. */
export function step(world: World, inputs: Input[]): Hit[] {
  const { bodies } = world;
  const hits: Hit[] = [];
  const spin = spinAt(world);
  const tilt = tiltAt(world);

  // The ring's own direction goes round by a small angle, kept a unit vector without any trig.
  const angle = (world.stage === 1 ? spin : world.stage === 2 ? TILT_TURN : 0) * DT;
  if (angle) {
    const [x, y] = [world.ax * (1 - (angle * angle) / 2) - world.ay * angle, world.ax * angle + world.ay * (1 - (angle * angle) / 2)];
    const length = Math.sqrt(x * x + y * y);
    [world.ax, world.ay] = [x / length, y / length];
  }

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
    const reeling = b.reel > 0;
    if (reeling) b.reel--;
    else if (length > 0.05) {
      b.fx = input.x / length;
      b.fy = input.y / length;
    }

    // Dug in: hard to shift, but nearly rooted to the spot, and only for as long as the guard lasts.
    b.guarding = !!input.use && !reeling && (b.guarding ? b.guard > 0 : b.guard >= GUARD_MIN);
    if (b.guarding) b.guard--;
    else if (!input.use && b.guard < GUARD_MAX && world.tick % 3 === 0) b.guard++;

    // Held, the button winds the launch up; let go, it goes the way the body faces.
    if (b.dash > 0) b.dash--;
    if (reeling || b.guarding || b.dash > 0) b.wind = 0;
    else if (input.dash) b.wind = Math.min(b.wind + 1, WIND_MAX);
    else if (b.wind > 0) {
      const speed = launchSpeed(b.wind);
      b.vx += b.fx * speed;
      b.vy += b.fy * speed;
      [b.wind, b.dash] = [0, DASH_TICKS];
      hits.push({ kind: "launch", a: i, b: -1, x: b.x, y: b.y, power: speed });
    }

    const grip = reeling ? 0 : b.guarding ? 0.25 : b.wind > 0 ? 0.55 : 1;
    b.vx += x * ACCEL * grip;
    b.vy += y * ACCEL * grip;
    // A tilted ring pulls everything downhill; a guard holds against half of it.
    const pull = SLOPE * tilt * DT * (b.guarding ? 0.5 : 1);
    b.vx += world.ax * pull;
    b.vy += world.ay * pull;
    // A spinning ring flings outward, and its floor carries whatever stands on it.
    b.vx += b.x * spin * spin * 0.5 * DT;
    b.vy += b.y * spin * spin * 0.5 * DT;
    const [floorX, floorY] = [-b.y * spin, b.x * spin];
    const drag = reeling ? 0.962 : b.guarding ? 0.86 : DRAG;
    b.vx = floorX + (b.vx - floorX) * drag;
    b.vy = floorY + (b.vy - floorY) * drag;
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
        const power = -closing;
        const base = ((1 + BOUNCE) * power) / 2;
        // Whoever came in faster did the hitting: they keep going and the other takes more of it.
        const [inA, inB] = [a.vx * nx + a.vy * ny, -(b.vx * nx + b.vy * ny)];
        const lean = (0.35 * (inA - inB)) / (Math.abs(inA) + Math.abs(inB) + 0.001);
        let [pushA, pushB] = [base * (1 - lean), base * (1 + lean)];
        // A guard turns the charge away: the one dug in barely moves and the one who charged is thrown back.
        if (a.guarding) [pushA, pushB] = [pushA * 0.3, pushB * 1.5];
        if (b.guarding) [pushA, pushB] = [pushA * 1.5, pushB * 0.3];
        a.vx -= pushA * nx;
        a.vy -= pushA * ny;
        b.vx += pushB * nx;
        b.vy += pushB * ny;

        const parried = power > 4 && a.guarding !== b.guarding;
        if (parried) (a.guarding ? b : a).reel = 14;
        else if (power >= SMASH) {
          const long = Math.min(Math.round(power * 1.5), REEL_MAX);
          if (lean > -0.15 && !b.guarding) b.reel = long;
          if (lean < 0.15 && !a.guarding) a.reel = long;
        }
        const [x, y] = [(a.x + b.x) / 2, (a.y + b.y) / 2];
        hits.push(parried ? { kind: "parry", a: a.guarding ? j : i, b: a.guarding ? i : j, x, y, power } : { kind: "bump", a: i, b: j, x, y, power });
      }
      const overlap = (BODY_R * 2 - distance) / 2;
      a.x -= nx * overlap;
      a.y -= ny * overlap;
      b.x += nx * overlap;
      b.y += ny * overlap;
    }
  }

  // Bumpers throw back whatever runs into them, harder than it came.
  const bumpers = bumpersAt(world);
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    if (!b.alive) continue;
    for (const bumper of bumpers) {
      const [dx, dy] = [b.x - bumper.x, b.y - bumper.y];
      const distance = Math.sqrt(dx * dx + dy * dy);
      if (distance >= BODY_R + BUMPER_R || distance === 0) continue;
      const [nx, ny] = [dx / distance, dy / distance];
      [b.x, b.y] = [bumper.x + nx * (BODY_R + BUMPER_R), bumper.y + ny * (BODY_R + BUMPER_R)];
      const into = -(b.vx * nx + b.vy * ny);
      if (into <= 0) continue;
      const kick = into * 1.8 + 5;
      b.vx += nx * kick;
      b.vy += ny * kick;
      hits.push({ kind: "bumper", a: i, b: -1, x: b.x - nx * BODY_R, y: b.y - ny * BODY_R, power: into + 5 });
    }
  }

  const radius = radiusAt(world);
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

/**
 * How each level plays. A bot has the same body and speed as a player; only its choices differ.
 * `edge`: the share of the safe radius beyond which it backs off the edge. `drive`: how hard it
 * steers. `sway`: how far off-target it aims. `wind`: how long it winds a launch up, in ticks.
 * `lead`: seconds it aims ahead of a moving target. `guard`: how often it sees a charge coming
 * and digs in, from -1 (always) to 1 (never).
 */
const BOTS: Record<BotLevel, { edge: number; drive: number; sway: number; wind: number; lead: number; guard: number }> = {
  easy: { edge: 0.74, drive: 0.6, sway: 0.9, wind: 3, lead: 0, guard: 1 },
  normal: { edge: 0.62, drive: 0.85, sway: 0.5, wind: 12, lead: 0.1, guard: 0.2 },
  hard: { edge: 0.56, drive: 1, sway: 0.15, wind: 14, lead: 0.25, guard: -0.7 },
};

/** A bot that guards its footing first, then goes for whoever is nearest. Every level is meant to be beatable. */
export function botInput(world: World, me: number, level: BotLevel = "normal"): Input {
  const self = world.bodies[me];
  if (!self.alive) return IDLE;
  const bot = BOTS[level];
  const safe = shrinkWarning(world) ?? radiusAt(world);
  const fromCentre = Math.sqrt(self.x * self.x + self.y * self.y) || 1;
  const home = { x: -self.x / fromCentre, y: -self.y / fromCentre };

  let target: Body | null = null;
  let nearest = Infinity;
  for (const other of world.bodies) {
    if (other === self || !other.alive) continue;
    const d = (other.x - self.x) ** 2 + (other.y - self.y) ** 2;
    if (d < nearest) [nearest, target] = [d, other];
  }

  // Someone close is wound up and facing this way, or already coming in fast: dig in, if it notices.
  let use = false;
  if (target && self.guard >= GUARD_MIN + 4 && waver(world.tick >> 3, me + 50) > bot.guard) {
    const [dx, dy] = [self.x - target.x, self.y - target.y];
    const distance = Math.sqrt(nearest) || 1;
    const closing = ((target.vx - self.vx) * dx + (target.vy - self.vy) * dy) / distance;
    const aimed = (target.fx * dx + target.fy * dy) / distance > 0.7;
    use = distance < 4.5 && (closing > 7 || (aimed && target.wind >= 8));
  }

  // Too near the edge, or sliding with nobody to fight: head for the middle, with a short hop if it is going over.
  if (fromCentre > safe * bot.edge || !target) {
    const outward = self.x * self.vx + self.y * self.vy > 0;
    const far = fromCentre > safe * bot.edge;
    return { x: far ? home.x : home.x * 0.6, y: far ? home.y : home.y * 0.6, dash: fromCentre > safe * 0.85 && outward && self.wind === 0, use };
  }

  const mood = waver(world.tick >> 4, me);
  const [dx, dy] = [target.x + target.vx * bot.lead - self.x, target.y + target.vy * bot.lead - self.y];
  const distance = Math.sqrt(dx * dx + dy * dy) || 1;
  // Aim a little to one side.
  const x = dx / distance - (dy / distance) * mood * bot.sway;
  const y = dy / distance + (dx / distance) * mood * bot.sway;
  // In reach, wind up for as long as this level does, then let go once the push would be toward the edge.
  const pushesOutward = dx * target.x + dy * target.y > 0;
  const want = bot.wind * (0.7 + 0.3 * mood);
  const dash = !use && distance < 6 && (self.wind < want || (!pushesOutward && self.wind < WIND_MAX));
  return { x: x * bot.drive, y: y * bot.drive, dash, use };
}

const HEAD = 5;
const BODY_FIELDS = 13;

/** The world as a flat list of numbers, the form it is sent in. */
export const packWorld = (world: World) => [
  world.tick,
  world.r0,
  world.stage,
  world.ax,
  world.ay,
  ...world.bodies.flatMap((b) => [b.x, b.y, b.vx, b.vy, b.fx, b.fy, b.dash, b.wind, b.guard, b.guarding ? 1 : 0, b.reel, b.alive ? 1 : 0, b.out]),
];

export function unpackWorld(packed: number[]): World {
  const bodies: Body[] = [];
  for (let i = HEAD; i + BODY_FIELDS <= packed.length; i += BODY_FIELDS) {
    const [x, y, vx, vy, fx, fy, dash, wind, guard, guarding, reel, alive, out] = packed.slice(i, i + BODY_FIELDS);
    bodies.push({ x, y, vx, vy, fx, fy, dash, wind, guard, guarding: guarding === 1, reel, alive: alive === 1, out });
  }
  return { tick: packed[0], r0: packed[1], stage: packed[2], ax: packed[3], ay: packed[4], bodies };
}

/** Oshikura as the match runner and the phones' prediction see it. */
export const oshikuraRules: MatchRules<World, Hit> = {
  roundTicks: ROUND_TICKS,
  create: (seats, round) => createWorld(seats, round),
  // Soft contact is left out, so only real bumps are shown and heard.
  step: (world, inputs) => step(world, inputs).filter((hit) => hit.power >= BUMP_MIN),
  tick: (world) => world.tick,
  over: roundOver,
  points: roundPoints,
  bot: botInput,
  // `out` is the tick the body left; at the start of a round that is 0, which marks a seat that never played it.
  drop(world, seat) {
    const body = world.bodies[seat];
    if (body.alive) Object.assign(body, { alive: false, out: world.tick });
  },
  pack: packWorld,
  unpack: unpackWorld,
};
