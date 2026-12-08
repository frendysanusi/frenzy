// Mikoshi: everyone carries one festival shrine down a winding street. It goes where the pushes
// add up; pull apart and it tilts, then drops. Like every game's rules, `step` runs on the server
// and on each phone, so it uses no randomness and no maths that engines may round differently.

import { IDLE, type Input, type MatchRules, TICK_RATE, waver } from "./match.ts";
import type { BotLevel } from "./room.ts";

export const MIKOSHI = "mikoshi";

export const STAGE_TICKS = 60 * TICK_RATE;
export const SHRINE_R = 1.5;
export const DRUM_R = 0.9;
/** How long a carrier's "wasshoi" stays open for the others to join, in ticks. */
export const CALL_TICKS = 14;

const DT = 1 / TICK_RATE;
const ACCEL = 21 * DT;
const DRAG = 0.94;
const SEGMENTS = 30;
const SEGMENT = 11;
const TAKE_R = SHRINE_R + 0.3;
const HEAVE = 8;
const HEAVE_REST = 2.5 * TICK_RATE;
const STUN_TICKS = 1.5 * TICK_RATE;

/** Per stage: how far the street may swing sideways per segment, its half-width, and a drum every this many segments. */
const STAGES = [
  { bend: 3, half: 4.4, every: 3 },
  { bend: 5, half: 3.9, every: 2 },
  { bend: 6.5, half: 3.6, every: 2 },
];

interface Point {
  x: number;
  y: number;
}

export interface Course {
  /** The middle of the street, from the start to the gate. It always runs toward -y. */
  points: Point[];
  half: number;
  /** Festival drums in the way. `pass` is the middle of the gap left beside each one. */
  drums: (Point & { pass: Point })[];
  offerings: Point[];
}

const courses = new Map<number, Course>();

/** The street for a stage. It is the same every time, on every device. */
export function courseFor(stage: number): Course {
  const known = courses.get(stage);
  if (known) return known;
  const { bend, half, every } = STAGES[Math.min(stage, STAGES.length - 1)];
  const points: Point[] = [
    { x: 0, y: 0 },
    { x: 0, y: -SEGMENT },
  ];
  for (let i = 2; i <= SEGMENTS; i++) points.push({ x: points[i - 1].x + waver(i, 100 + stage) * bend, y: -i * SEGMENT });

  const drums: Course["drums"] = [];
  const offerings: Point[] = [];
  for (let i = 1; i < SEGMENTS; i++) {
    const [a, b] = [points[i], points[i + 1]];
    const length = Math.sqrt((b.x - a.x) ** 2 + (b.y - a.y) ** 2);
    // Across the street, to the right of the way forward.
    const [nx, ny] = [-(b.y - a.y) / length, (b.x - a.x) / length];
    const side = waver(i, 200 + stage) > 0 ? 1 : -1;
    const drum = i >= 3 && i % every === 0;
    if (drum) {
      const [mx, my] = [(a.x + b.x) / 2, (a.y + b.y) / 2];
      drums.push({ x: mx + nx * side * (half - 1.6), y: my + ny * side * (half - 1.6), pass: { x: mx - nx * side * 1.25, y: my - ny * side * 1.25 } });
    }
    // An offering sits before the drum and away from it, or anywhere across an open stretch.
    const along = drum ? 0.2 : 0.5;
    // Never dead centre: collecting them all means weaving from side to side.
    const pick = waver(i, 300 + stage);
    const across = drum ? -side * 1.4 : (pick > 0 ? 1 : -1) * (0.55 + 0.45 * Math.abs(pick)) * (half - SHRINE_R - 0.3);
    offerings.push({ x: a.x + (b.x - a.x) * along + nx * across, y: a.y + (b.y - a.y) * along + ny * across });
  }
  const course = { points, half, drums, offerings };
  courses.set(stage, course);
  return course;
}

export interface Carry {
  tick: number;
  stage: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** The segment of the street the shrine is on. */
  seg: number;
  /** 0 is level; at 1 the shrine drops. */
  tilt: number;
  /** Ticks left on the ground after a drop. */
  stun: number;
  /** Ticks until the next heave is allowed. */
  rest: number;
  /** One bit per offering collected. */
  taken: number;
  drops: number;
  /** The shrine has reached the gate. */
  done: boolean;
  /** By seat: ticks left on that carrier's open "wasshoi". */
  calls: number[];
  /** By seat: whether the action button was down last tick, so a held button calls only once. */
  held: boolean[];
  /** By seat: the player has left for good and carries nothing. */
  gone: boolean[];
  /** By seat: where that carrier is pushing, so everyone can see who pulls which way. */
  pushX: number[];
  pushY: number[];
}

export interface CarryEvent {
  kind: "knock" | "take" | "heave" | "drop" | "gate";
  x: number;
  y: number;
  /** For a knock, how hard; for a take, which offering. */
  power: number;
}

export function createCarry(seats: number, stage: number): Carry {
  const each = <T>(value: T) => Array<T>(seats).fill(value);
  return { tick: 0, stage, x: 0, y: -1, vx: 0, vy: 0, seg: 0, tilt: 0, stun: 0, rest: 0, taken: 0, drops: 0, done: false, calls: each(0), held: each(false), gone: each(false), pushX: each(0), pushY: each(0) };
}

/** Advances the carry one tick, in place. */
export function stepCarry(world: Carry, inputs: Input[]): CarryEvent[] {
  const events: CarryEvent[] = [];
  const say = (kind: CarryEvent["kind"], power = 0) => events.push({ kind, x: world.x, y: world.y, power });
  const course = courseFor(world.stage);
  world.tick++;
  if (world.done) return events;

  let [sumX, sumY, effort, carriers, calling] = [0, 0, 0, 0, 0];
  for (let i = 0; i < world.calls.length; i++) {
    if (world.gone[i]) continue;
    const input = inputs[i] ?? IDLE;
    carriers++;
    if (world.calls[i] > 0) world.calls[i]--;
    if (input.dash && !world.held[i]) world.calls[i] = CALL_TICKS;
    world.held[i] = input.dash;
    if (world.calls[i] > 0) calling++;

    let { x, y } = input;
    const length = Math.sqrt(x * x + y * y);
    if (length > 1) [x, y] = [x / length, y / length];
    [world.pushX[i], world.pushY[i]] = [x, y];
    sumX += x;
    sumY += y;
    effort += Math.min(length, 1);
  }
  world.tilt = Math.max(world.tilt - 0.004, 0);
  if (world.rest > 0) world.rest--;
  if (world.stun > 0) {
    world.stun--;
    return events;
  }
  if (!carriers) return events;

  const pull = Math.sqrt(sumX * sumX + sumY * sumY);
  world.vx += (sumX / carriers) * ACCEL;
  world.vy += (sumY / carriers) * ACCEL;
  // Pulling apart tilts the shrine. Squared, so carriers who roughly agree are not punished.
  if (effort > 0.5) world.tilt += (1 - pull / effort) ** 2 * 0.02;

  if (calling === carriers && world.rest === 0) {
    // Everyone called together: a burst the way they are pushing, or straight on.
    const speed = Math.sqrt(world.vx * world.vx + world.vy * world.vy);
    const [dx, dy] = pull > 0.2 ? [sumX / pull, sumY / pull] : speed > 0.5 ? [world.vx / speed, world.vy / speed] : [0, -1];
    world.vx += dx * HEAVE;
    world.vy += dy * HEAVE;
    world.rest = HEAVE_REST;
    world.calls.fill(0);
    say("heave");
  }

  world.vx *= DRAG;
  world.vy *= DRAG;
  world.x += world.vx * DT;
  world.y += world.vy * DT;

  const knock = (nx: number, ny: number) => {
    const into = world.vx * nx + world.vy * ny;
    if (into <= 0) return;
    world.vx -= 1.5 * into * nx;
    world.vy -= 1.5 * into * ny;
    world.tilt += Math.min(into * 0.04, 0.4);
    if (into > 2) say("knock", into);
  };

  // The walls: keep the shrine within the street around the nearest stretch of its middle line.
  let [nearest, cx, cy] = [Infinity, 0, 0];
  for (let i = Math.max(world.seg - 1, 0); i <= Math.min(world.seg + 1, SEGMENTS - 1); i++) {
    const [a, b] = [course.points[i], course.points[i + 1]];
    const [ex, ey] = [b.x - a.x, b.y - a.y];
    const along = Math.max(0, Math.min(1, ((world.x - a.x) * ex + (world.y - a.y) * ey) / (ex * ex + ey * ey)));
    const [px, py] = [a.x + ex * along, a.y + ey * along];
    const d = (world.x - px) ** 2 + (world.y - py) ** 2;
    if (d < nearest) [nearest, cx, cy, world.seg] = [d, px, py, i];
  }
  const fromMiddle = Math.sqrt(nearest);
  const room = course.half - SHRINE_R;
  if (fromMiddle > room) {
    const [nx, ny] = [(world.x - cx) / fromMiddle, (world.y - cy) / fromMiddle];
    world.x = cx + nx * room;
    world.y = cy + ny * room;
    knock(nx, ny);
  }

  for (const drum of course.drums) {
    const [dx, dy] = [drum.x - world.x, drum.y - world.y];
    const distance = Math.sqrt(dx * dx + dy * dy);
    if (distance >= SHRINE_R + DRUM_R || distance === 0) continue;
    const [nx, ny] = [dx / distance, dy / distance];
    world.x = drum.x - nx * (SHRINE_R + DRUM_R);
    world.y = drum.y - ny * (SHRINE_R + DRUM_R);
    knock(nx, ny);
  }

  course.offerings.forEach((offering, k) => {
    if (world.taken & (1 << k) || (offering.x - world.x) ** 2 + (offering.y - world.y) ** 2 > TAKE_R * TAKE_R) return;
    world.taken |= 1 << k;
    say("take", k);
  });

  if (world.tilt >= 1) {
    [world.tilt, world.stun, world.vx, world.vy] = [0.35, STUN_TICKS, 0, 0];
    world.drops++;
    say("drop");
  }
  if (world.y <= course.points[SEGMENTS].y + 1) {
    world.done = true;
    say("gate");
  }
  return events;
}

export const carryOver = (world: Carry) => world.done || world.tick >= STAGE_TICKS;

export function offeringsTaken(world: Carry) {
  let count = 0;
  for (let bits = world.taken; bits; bits >>>= 1) count += bits & 1;
  return count;
}

/** The team's points for a stage: offerings, a bonus for reaching the gate and for time left, less drops. */
export function carryPoints(world: Carry) {
  const gate = world.done ? 5 + Math.floor((STAGE_TICKS - world.tick) / TICK_RATE / 4) : 0;
  return Math.max(offeringsTaken(world) + gate - world.drops, 0);
}

/** One to three stars for a match total. */
export const mikoshiStars = (total: number) => (total >= 100 ? 3 : total >= 70 ? 2 : 1);

/** How each level carries: how hard it pushes, how far its aim wanders, how much it goes for offerings, and how many ticks it takes to answer a "wasshoi". */
const BOTS: Record<BotLevel, { drive: number; sway: number; greed: number; react: number; calls: number }> = {
  easy: { drive: 0.7, sway: 0.5, greed: 0, react: 10, calls: 0 },
  normal: { drive: 0.9, sway: 0.25, greed: 0.5, react: 5, calls: 240 },
  hard: { drive: 1, sway: 0.08, greed: 0.85, react: 1, calls: 150 },
};

/** A bot carrier: it follows the street, leans toward offerings, steers round drums, and joins a "wasshoi". */
export function botCarry(world: Carry, me: number, level: BotLevel = "normal"): Input {
  if (world.gone[me] || world.done || world.stun > 0) return IDLE;
  const bot = BOTS[level];
  const course = courseFor(world.stage);
  const ahead = course.points[Math.min(world.seg + 1, SEGMENTS)];
  // Close to the next corner, look past it.
  const corner = (ahead.x - world.x) ** 2 + (ahead.y - world.y) ** 2 < 16 ? course.points[Math.min(world.seg + 2, SEGMENTS)] : ahead;
  let [tx, ty] = [corner.x, corner.y];

  // Offering k lies on segment k + 1.
  for (const k of [world.seg - 1, world.seg]) {
    const offering = course.offerings[k];
    if (!offering || world.taken & (1 << k) || offering.y > world.y - 0.5) continue;
    [tx, ty] = [tx + (offering.x - tx) * bot.greed, ty + (offering.y - ty) * bot.greed];
    break;
  }

  // A drum coming up: head for the gap beside it until the shrine is past.
  for (const drum of course.drums) {
    if (drum.y > world.y + 1 || drum.y < world.y - 9) continue;
    [tx, ty] = [drum.pass.x, Math.min(drum.pass.y, world.y - 2)];
    break;
  }
  const [dx, dy] = [tx - world.x, ty - world.y];
  const distance = Math.sqrt(dx * dx + dy * dy) || 1;

  const mood = waver(world.tick >> 4, me);
  const x = (dx / distance - (dy / distance) * mood * bot.sway) * bot.drive;
  const y = (dy / distance + (dx / distance) * mood * bot.sway) * bot.drive;

  // Join a call once it has been open long enough for this level to notice; better bots also start one.
  let heard = 0;
  world.calls.forEach((call, i) => {
    if (i !== me && !world.gone[i]) heard = Math.max(heard, call);
  });
  const joins = heard > 0 && world.calls[me] === 0 && CALL_TICKS - heard >= bot.react;
  const starts = bot.calls > 0 && world.rest === 0 && world.calls[me] === 0 && (world.tick + me * 7) % bot.calls === 0;
  return { x, y, dash: joins || starts };
}

const HEAD = 13;

export const packCarry = (w: Carry) => [
  w.tick, w.stage, w.x, w.y, w.vx, w.vy, w.seg, w.tilt, w.stun, w.rest, w.taken, w.drops, w.done ? 1 : 0,
  ...w.calls,
  ...w.held.map(Number),
  ...w.gone.map(Number),
  ...w.pushX,
  ...w.pushY,
];

export function unpackCarry(p: number[]): Carry {
  const seats = (p.length - HEAD) / 5;
  const part = (n: number) => p.slice(HEAD + seats * n, HEAD + seats * (n + 1));
  const [tick, stage, x, y, vx, vy, seg, tilt, stun, rest, taken, drops, done] = p;
  return { tick, stage, x, y, vx, vy, seg, tilt, stun, rest, taken, drops, done: done === 1, calls: part(0), held: part(1).map(Boolean), gone: part(2).map(Boolean), pushX: part(3), pushY: part(4) };
}

/** Mikoshi as the match runner and the phones' prediction see it. Everyone scores the same. */
export const mikoshiRules: MatchRules<Carry, CarryEvent> = {
  roundTicks: STAGE_TICKS,
  create: createCarry,
  step: stepCarry,
  tick: (world) => world.tick,
  over: carryOver,
  points: (world) => world.calls.map(() => carryPoints(world)),
  bot: botCarry,
  drop: (world, seat) => void (world.gone[seat] = true),
  pack: packCarry,
  unpack: unpackCarry,
};
