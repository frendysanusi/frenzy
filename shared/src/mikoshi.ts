// Mikoshi, a kenka matsuri: the room carries one festival shrine and races a rival shrine down a
// street full of trouble, with an oni chasing both. Like every game's rules, `step` runs on the
// server and on each phone, so it uses no randomness and no maths that engines may round differently.

import { IDLE, type Input, type MatchRules, TICK_RATE, waver } from "./match.ts";
import { BOT_LEVELS, type BotLevel } from "./room.ts";

export const MIKOSHI = "mikoshi";

export const STAGE_TICKS = 75 * TICK_RATE;
export const SHRINE_R = 1.5;
export const ROCK_R = 0.9;
export const DEER_R = 0.8;
/** Radius of a patch of mud, water or mochi. */
export const PATCH_R = 2;
/** How long a carrier's "wasshoi" stays open for the others to join, in ticks. */
export const CALL_TICKS = 14;
export const QUAKE_WARN_TICKS = 2 * TICK_RATE;
export const QUAKE_TICKS = 1.5 * TICK_RATE;

const DT = 1 / TICK_RATE;
const ACCEL = 21 * DT;
const DRAG = 0.94;
/** The street is this many stretches long, each this long. */
export const SEGMENTS = 30;
export const SEGMENT = 11;
const HEAVE = 8;
const HEAVE_REST = 2.5 * TICK_RATE;
const STUN_TICKS = 1.5 * TICK_RATE;
const TAKE_R = SHRINE_R + 0.6;
/** How far a power can be thrown, and how near a firework has to land to hit a shrine. */
export const THROW_RANGE = 30;
export const BLAST_R = SHRINE_R + 1.7;
export const MOCHI_TICKS = 12 * TICK_RATE;
const CHARM_TICKS = 10 * TICK_RATE;
const SALT = 24;
const ONI_START = 32;
const DEER_PERIOD = 5 * TICK_RATE;

/** A firework and a mochi are thrown and land where they were aimed; a charm and salt work at once. */
export const ITEMS = ["none", "firework", "mochi", "charm", "salt"] as const;
export type Item = (typeof ITEMS)[number];

/** How long a fork lasts, in segments, and how far its island reaches from the middle of the street. */
const FORK_SEGMENTS = 3;
const ISLAND = 1.5;
const ROLLER_SPEED = 9 * DT;
export const ROLLER_R = 1;

/**
 * The three stages, each its own place and harder than the one before. `bend`: how far the street
 * may swing per segment. `half`: its half-width. `hazards`: how thick they are. `mix`: the share
 * that are rocks, mud and water; the rest are deer. `forks`: the segments where the street splits.
 * `box`: a gift box every this many segments. `rollers`: boulders rolling down against the race.
 * `oni`: its starting speed. `quakes`: when the ground shakes, in seconds.
 */
const STAGES = [
  // The festival street: wide and gentle, to learn on.
  { bend: 3, half: 5, hazards: 0.3, mix: [0.6, 1, 1], forks: [13], box: 5, rollers: 0, oni: 4.4, quakes: [] as number[] },
  // The deer forest after rain: deer everywhere, puddles, tighter bends.
  { bend: 5, half: 4.6, hazards: 0.6, mix: [0.1, 0.3, 0.55], forks: [8, 20], box: 4, rollers: 0, oni: 5, quakes: [26] },
  // The mountain pass: narrow, sharp, rocks rolling down, and the ground will not keep still.
  { bend: 6.5, half: 4.2, hazards: 0.75, mix: [0.6, 0.9, 0.9], forks: [5, 14, 23], box: 3, rollers: 3, oni: 5.4, quakes: [10, 26, 42] },
];

interface Point {
  x: number;
  y: number;
}

/** Something in the way. `pass` is the middle of the gap left beside it. */
type Blocker = Point & { pass: Point };

/** A stretch where the street widens and splits around an island. One side has a gift box, the other a fast strip. */
export interface Fork {
  /** Where the island starts and ends, in segments down the street. */
  from: number;
  to: number;
  /** How far the middle of each branch is from the middle of the street. */
  lane: number;
  /** Which side the gift box is on: -1 or 1. */
  box: number;
}

export interface Course {
  /** The middle of the street, from the start to the gate. It always runs toward -y, one segment per `SEGMENT`. */
  points: Point[];
  /** The street's half-width at each point; it is wider through a fork. */
  halves: number[];
  forks: Fork[];
  /** Fast strips: the shrine speeds up while it is on one. */
  boosts: Point[];
  /** Boulders rolling back up the street. Each keeps to one line, `off` from the middle, starting `phase` ticks in. */
  rollers: { off: number; phase: number }[];
  rocks: Blocker[];
  mud: Blocker[];
  water: Blocker[];
  /** Deer walk across the street through this point, along (`nx`, `ny`). */
  deer: (Point & { nx: number; ny: number; phase: number })[];
  boxes: Point[];
  /** The ticks at which each earthquake's warning starts. */
  quakes: number[];
}

const courses = new Map<number, Course>();

/** The street for a stage. It is the same every time, on every device. */
export function courseFor(stage: number): Course {
  const known = courses.get(stage);
  if (known) return known;
  const set = STAGES[Math.min(stage, STAGES.length - 1)];
  const points: Point[] = [
    { x: 0, y: 0 },
    { x: 0, y: -SEGMENT },
  ];
  for (let i = 2; i <= SEGMENTS; i++) points.push({ x: points[i - 1].x + waver(i, 100 + stage) * set.bend, y: -i * SEGMENT });

  // The street is `half` wide, and opens out for one segment either side of the middle of each fork.
  const halves = points.map((_, i) => (set.forks.some((start) => i === start + 1 || i === start + 2) ? set.half + 3.2 : set.half));
  const course: Course = {
    points,
    halves,
    forks: [],
    boosts: [],
    rollers: Array.from({ length: set.rollers }, (_, k) => ({ off: (k % 2 ? 1 : -1) * (1 + (k >> 1)), phase: k * 2.6 * TICK_RATE })),
    rocks: [],
    mud: [],
    water: [],
    deer: [],
    boxes: [],
    quakes: set.quakes.map((s) => s * TICK_RATE),
  };
  /** The spot `along` segments down the street and `across` to the right of its middle. */
  const at = (along: number, across: number) => {
    const i = Math.min(Math.floor(along), SEGMENTS - 1);
    const [a, b] = [points[i], points[i + 1]];
    const length = Math.sqrt((b.x - a.x) ** 2 + (b.y - a.y) ** 2);
    const part = along - i;
    return { x: a.x + (b.x - a.x) * part - ((b.y - a.y) / length) * across, y: a.y + (b.y - a.y) * part + ((b.x - a.x) / length) * across };
  };

  for (const start of set.forks) {
    const lane = (ISLAND + set.half + 3.2) / 2;
    const box = waver(start, 700 + stage) > 0 ? 1 : -1;
    course.forks.push({ from: start + 0.8, to: start + 2.2, lane, box });
    course.boxes.push(at(start + 1.5, box * lane));
    for (const along of [1.05, 1.5, 1.95]) course.boosts.push(at(start + along, -box * lane));
    // Past the first stage each branch has its price: mud after the box, a rock at the end of the fast strip.
    if (stage > 0) course.mud.push({ ...at(start + 2.05, box * lane), pass: at(start + 2.05, -box * lane) });
    if (stage > 1) course.rocks.push({ ...at(start + 2.3, -box * (ISLAND + 1.2)), pass: at(start + 2.3, -box * (lane + 1.4)) });
  }

  for (let i = 2; i < SEGMENTS - 1; i++) {
    if (set.forks.some((start) => i >= start && i < start + FORK_SEGMENTS)) continue;
    const half = set.half;
    const side = waver(i, 200 + stage) > 0 ? 1 : -1;
    const pass = at(i + 0.5, -side * 1.5);

    // One hazard at most per segment, hugging one wall so there is always a way past.
    const roll = (waver(i, 400 + stage) + 1) / 2 / set.hazards;
    if (roll < set.mix[0]) course.rocks.push({ ...at(i + 0.5, side * (half - 1.6)), pass });
    else if (roll < set.mix[1]) course.mud.push({ ...at(i + 0.5, side * (half - PATCH_R)), pass });
    else if (roll < set.mix[2]) course.water.push({ ...at(i + 0.5, side * (half - PATCH_R)), pass });
    else if (roll < 1) {
      const [a, b] = [points[i], points[i + 1]];
      const length = Math.sqrt((b.x - a.x) ** 2 + (b.y - a.y) ** 2);
      course.deer.push({ ...at(i + 0.5, 0), nx: -(b.y - a.y) / length, ny: (b.x - a.x) / length, phase: Math.round((waver(i, 600 + stage) + 1) * DEER_PERIOD) });
    }

    if (i % set.box === 1) course.boxes.push(at(i + 0.12, -side * 1.3));
  }
  // Everything is listed in the order the race meets it.
  for (const list of [course.rocks, course.mud, course.boxes]) list.sort((a, b) => b.y - a.y);
  courses.set(stage, course);
  return course;
}

/** The middle of the street at a given distance down it. */
export function middleAt(course: Course, y: number) {
  const along = Math.max(0, Math.min(-y / SEGMENT, SEGMENTS - 0.001));
  const i = Math.floor(along);
  return course.points[i].x + (course.points[i + 1].x - course.points[i].x) * (along - i);
}

/** The street's half-width this far down it, in segments. */
export function halfAt(course: Course, along: number) {
  const i = Math.max(0, Math.min(Math.floor(along), SEGMENTS - 1));
  return course.halves[i] + (course.halves[i + 1] - course.halves[i]) * (along - i);
}

/** Where a deer is at a tick: it walks from wall to wall and back. */
export function deerAt(course: Course, k: number, tick: number): Point {
  const deer = course.deer[k];
  const lap = ((tick + deer.phase) % DEER_PERIOD) / DEER_PERIOD;
  const across = (lap < 0.5 ? 4 * lap - 1 : 3 - 4 * lap) * (course.halves[0] - DEER_R - 0.2);
  return { x: deer.x + deer.nx * across, y: deer.y + deer.ny * across };
}

/** Where a boulder is at a tick: rolling back up the street on its line, then starting again from the gate. */
export function rollerAt(course: Course, k: number, tick: number): Point {
  const length = SEGMENTS * SEGMENT;
  const y = -length + ((tick + course.rollers[k].phase) * ROLLER_SPEED) % length;
  return { x: middleAt(course, y) + course.rollers[k].off, y };
}

/** How far the island reaches from the middle of the street, this far down it: 0 outside a fork, tapering at both ends. */
export function islandAt(course: Course, along: number) {
  for (const fork of course.forks) {
    if (along <= fork.from || along >= fork.to) continue;
    return ISLAND * Math.min(1, (along - fork.from) / 0.5, (fork.to - along) / 0.5);
  }
  return 0;
}

/** 0: the ground is still. 1: an earthquake is about to start. 2: it is shaking. */
export function quakeAt(course: Course, tick: number) {
  for (const start of course.quakes) {
    if (tick >= start && tick < start + QUAKE_WARN_TICKS) return 1;
    if (tick >= start + QUAKE_WARN_TICKS && tick < start + QUAKE_WARN_TICKS + QUAKE_TICKS) return 2;
  }
  return 0;
}

export interface Shrine {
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
  /** Index into `ITEMS` of the power held. */
  item: number;
  /** Ticks left on a charm. */
  shield: number;
  /** Caught by the oni. */
  out: boolean;
  /** Through the gate. */
  done: boolean;
}

/** A thrown power in the air. It flies in an arc from where it was thrown to where it was aimed. */
export interface Shot {
  /** Which shrine threw it. */
  owner: number;
  /** Index into `ITEMS`. */
  item: number;
  fx: number;
  fy: number;
  tx: number;
  ty: number;
  /** Ticks in the air so far. */
  age: number;
  /** Ticks the whole flight takes; 0 means the slot is free. */
  ttl: number;
}

interface Mochi {
  owner: number;
  x: number;
  y: number;
  ttl: number;
}

export interface Carry {
  tick: number;
  stage: number;
  /** The rival's level, as an index into `BOT_LEVELS`. */
  level: number;
  /** How far down the street the oni has come. */
  oni: number;
  /** One bit per gift box taken. */
  boxes: number;
  /** Ours, then the rival's. */
  shrines: [Shrine, Shrine];
  shots: Shot[];
  mochi: Mochi[];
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
  kind: "knock" | "ram" | "heave" | "drop" | "gate" | "box" | "throw" | "boom" | "block" | "mochi" | "charm" | "salt" | "rumble" | "quake" | "caught";
  /** 0 for our shrine, 1 for the rival. For a boom, the shrine it was thrown at. */
  who: number;
  x: number;
  y: number;
  /** For a knock or ram, how hard; for a box, which one; for a boom, 1 for a hit and 0 for a miss. */
  power: number;
}

const SLOTS = 4;
const US = 0;
const RIVAL = 1;

const newShrine = (x: number): Shrine => ({ x, y: -1, vx: 0, vy: 0, seg: 0, tilt: 0, stun: 0, rest: 0, item: 0, shield: 0, out: false, done: false });

export function createCarry(seats: number, stage: number, rival: BotLevel = "normal"): Carry {
  const each = <T>(value: T) => Array<T>(seats).fill(value);
  return {
    tick: 0,
    stage,
    level: BOT_LEVELS.indexOf(rival),
    oni: ONI_START,
    boxes: 0,
    shrines: [newShrine(-1.8), newShrine(1.8)],
    shots: Array.from({ length: SLOTS }, () => ({ owner: 0, item: 0, fx: 0, fy: 0, tx: 0, ty: 0, age: 0, ttl: 0 })),
    mochi: Array.from({ length: SLOTS }, () => ({ owner: 0, x: 0, y: 0, ttl: 0 })),
    calls: each(0),
    held: each(false),
    gone: each(false),
    pushX: each(0),
    pushY: each(0),
  };
}

/** How a driver plays: how hard it pushes, how far its aim wanders, how much it goes for boxes, how often it heaves (ticks, 0 never), and how many ticks it sits on a power. */
interface Skill {
  drive: number;
  sway: number;
  greed: number;
  heave: number;
  patience: number;
}

const RIVALS: Record<BotLevel, Skill> = {
  easy: { drive: 0.7, sway: 0.45, greed: 0.3, heave: 0, patience: 120 },
  normal: { drive: 0.84, sway: 0.25, greed: 0.6, heave: 270, patience: 50 },
  hard: { drive: 1, sway: 0.08, greed: 0.85, heave: 150, patience: 12 },
};

/** The way a shrine should push to follow the street, dodge what is in it and pick up boxes. */
function steer(world: Carry, who: number, skill: Skill): Point {
  const self = world.shrines[who];
  const course = courseFor(world.stage);
  const ahead = course.points[Math.min(self.seg + 1, SEGMENTS)];
  // Close to the next corner, look past it.
  const corner = (ahead.x - self.x) ** 2 + (ahead.y - self.y) ** 2 < 16 ? course.points[Math.min(self.seg + 2, SEGMENTS)] : ahead;
  let [tx, ty] = [corner.x, corner.y];
  const coming = (p: Point, reach: number) => p.y < self.y + 1 && p.y > self.y - reach;

  // A box is worth a detour only with empty hands and the oni not too close.
  if (!self.item && world.oni - self.y > 9) {
    const k = course.boxes.findIndex((box, i) => !(world.boxes & (1 << i)) && coming(box, 14) && box.y < self.y - 1);
    if (k >= 0) [tx, ty] = [tx + (course.boxes[k].x - tx) * skill.greed, ty + (course.boxes[k].y - ty) * skill.greed];
  }

  // A fork: commit to one branch. Empty-handed, the box; otherwise the fast strip. A weak driver just picks.
  const along = -self.y / SEGMENT;
  const fork = course.forks.find((f) => along > f.from - 1.6 && along < f.to - 0.2);
  if (fork) {
    const across = self.x - middleAt(course, self.y);
    // Already well to one side (a team's bots follow where their people are heading): stay there.
    const side = Math.abs(across) > ISLAND ? Math.sign(across) : skill.greed < 0.4 ? (waver(Math.floor(fork.from), who + 40) > 0 ? 1 : -1) : self.item ? -fork.box : fork.box;
    const reach = Math.min(along + 0.8, fork.to + 0.4);
    [tx, ty] = [middleAt(course, -reach * SEGMENT) + side * fork.lane, -reach * SEGMENT];
  }

  // Something solid, sticky or slippery coming up: head for the gap beside it until the shrine is past.
  const blocker = [...course.rocks, ...course.mud, ...course.water].find((b) => coming(b, 9) && (!fork || Math.abs(b.x - self.x) < 3));
  if (blocker && !(fork && blocker.pass.x !== tx && Math.sign(blocker.pass.x - middleAt(course, blocker.y)) !== Math.sign(tx - middleAt(course, ty)))) {
    [tx, ty] = [blocker.pass.x, Math.min(blocker.pass.y, self.y - 2)];
  }
  // A boulder rolling at us on our line: step off it.
  course.rollers.forEach((roller, k) => {
    const at = rollerAt(course, k, world.tick);
    if (at.y > self.y || at.y < self.y - 16 || Math.abs(at.x - self.x) > SHRINE_R + ROLLER_R + 0.6) return;
    tx += (roller.off > self.x - middleAt(course, self.y) ? -1 : 1) * 3;
  });
  const trap = world.mochi.find((m) => m.ttl > 0 && m.owner !== who && coming(m, 8));
  if (trap) tx = middleAt(course, trap.y) + (trap.x > middleAt(course, trap.y) ? -1.9 : 1.9);
  // A deer in the way: go for the side it is not on.
  const k = course.deer.findIndex((deer) => coming(deer, 7));
  if (k >= 0) {
    const deer = deerAt(course, k, world.tick);
    const middle = middleAt(course, deer.y);
    [tx, ty] = [middle + (deer.x > middle ? -1 : 1) * (course.halves[0] - SHRINE_R - 0.4), Math.min(deer.y, self.y - 2)];
  }

  const [dx, dy] = [tx - self.x, ty - self.y];
  const distance = Math.sqrt(dx * dx + dy * dy) || 1;
  const mood = waver(world.tick >> 4, who * 31 + 5);
  return { x: (dx / distance - (dy / distance) * mood * skill.sway) * skill.drive, y: (dy / distance + (dx / distance) * mood * skill.sway) * skill.drive };
}

/** Whether a driver holding a power would fire it now. */
function wouldFire(world: Carry, who: number, skill: Skill) {
  const [self, other] = [world.shrines[who], world.shrines[1 - who]];
  if (!self.item || world.tick % Math.max(skill.patience, 1) !== 0) return false;
  const item = ITEMS[self.item];
  // A throw is only worth it with the other shrine in reach.
  if (item === "firework" || item === "mochi") return (other.x - self.x) ** 2 + (other.y - self.y) ** 2 < THROW_RANGE * THROW_RANGE;
  if (item === "salt") return world.oni - self.y < 11;
  return true;
}

/**
 * Where a throw would land and how many ticks it would fly. (`ax`, `ay`) is the aim, a full pull
 * reaching `THROW_RANGE`. With no aim it goes for the other shrine, led by where that is heading;
 * a mochi is put a little further on, in its way.
 */
export function throwFrom(world: Carry, who: number, ax = 0, ay = 0) {
  const [self, other] = [world.shrines[who], world.shrines[1 - who]];
  let [dx, dy] = [ax * THROW_RANGE, ay * THROW_RANGE];
  if (ax * ax + ay * ay < 0.01) {
    const gap = Math.sqrt((other.x - self.x) ** 2 + (other.y - self.y) ** 2);
    const lead = (12 + Math.min(gap, THROW_RANGE) * 1.1) / TICK_RATE + (ITEMS[self.item] === "mochi" ? 0.6 : 0);
    [dx, dy] = [other.x + other.vx * lead - self.x, other.y + other.vy * lead - self.y];
  }
  const reach = Math.sqrt(dx * dx + dy * dy);
  if (reach > THROW_RANGE) [dx, dy] = [(dx / reach) * THROW_RANGE, (dy / reach) * THROW_RANGE];
  return { x: self.x + dx, y: self.y + dy, ticks: Math.round(12 + Math.min(reach, THROW_RANGE) * 1.1) };
}

/** A driver's aim: at the other shrine, off by as much as its hand wanders. */
function botAim(world: Carry, who: number, skill: Skill) {
  const self = world.shrines[who];
  const spot = throwFrom(world, who);
  const off = (seed: number) => waver(world.tick, seed + who) * skill.sway * 9;
  return { ax: (spot.x + off(90) - self.x) / THROW_RANGE, ay: (spot.y + off(95) - self.y) / THROW_RANGE };
}

function fire(world: Carry, who: number, ax: number, ay: number, say: (kind: CarryEvent["kind"], who: number, power?: number) => void) {
  const self = world.shrines[who];
  const item = ITEMS[self.item];
  if (item === "firework" || item === "mochi") {
    const spot = throwFrom(world, who, ax, ay);
    const slot = world.shots.find((shot) => shot.ttl === 0) ?? world.shots[0];
    Object.assign(slot, { owner: who, item: self.item, fx: self.x, fy: self.y, tx: spot.x, ty: spot.y, age: 0, ttl: spot.ticks });
    say("throw", who);
  } else if (item === "charm") {
    self.shield = CHARM_TICKS;
    say("charm", who);
  } else if (item === "salt") {
    world.oni += SALT;
    say("salt", who);
  }
  self.item = 0;
}

/** Advances the race one tick, in place. */
export function stepCarry(world: Carry, inputs: Input[]): CarryEvent[] {
  const events: CarryEvent[] = [];
  const [ours, theirs] = world.shrines;
  const say = (kind: CarryEvent["kind"], who: number, power = 0) =>
    events.push({ kind, who, x: world.shrines[who].x, y: world.shrines[who].y, power });
  const course = courseFor(world.stage);
  if (carryOver(world)) return events;
  world.tick++;

  // Our carriers: their pushes add up, and their calls and held buttons are counted.
  let [sumX, sumY, effort, carriers, calling, holding] = [0, 0, 0, 0, 0, 0];
  let thrower: Input | undefined;
  for (let i = 0; i < world.calls.length; i++) {
    if (world.gone[i]) continue;
    const input = inputs[i] ?? IDLE;
    carriers++;
    if (world.calls[i] > 0) world.calls[i]--;
    if (input.dash && !world.held[i]) world.calls[i] = CALL_TICKS;
    world.held[i] = input.dash;
    if (world.calls[i] > 0) calling++;
    if (input.dash) holding++;
    if (input.use) thrower ??= input;

    let { x, y } = input;
    const length = Math.sqrt(x * x + y * y);
    if (length > 1) [x, y] = [x / length, y / length];
    [world.pushX[i], world.pushY[i]] = [x, y];
    sumX += x;
    sumY += y;
    effort += Math.min(length, 1);
  }
  const pull = Math.sqrt(sumX * sumX + sumY * sumY);
  const rival = RIVALS[BOT_LEVELS[world.level]];
  const rivalPush = steer(world, RIVAL, rival);
  const pushes: Point[] = [carriers ? { x: sumX / carriers, y: sumY / carriers } : { x: 0, y: 0 }, rivalPush];

  const shaking = quakeAt(course, world.tick);
  if (shaking && !quakeAt(course, world.tick - 1)) say("rumble", US);
  if (shaking === 2 && quakeAt(course, world.tick - 1) === 1) say("quake", US);
  // Everyone holding on braces our shrine. The rival braces if it is good enough.
  const braced = [carriers > 0 && holding === carriers, world.level === 2 || (world.level === 1 && waver(world.tick >> 7, 77) > 0)];

  if (thrower && ours.item && !ours.stun) fire(world, US, thrower.ax ?? 0, thrower.ay ?? 0, say);
  if (wouldFire(world, RIVAL, rival) && !theirs.stun) {
    const aim = botAim(world, RIVAL, rival);
    fire(world, RIVAL, aim.ax, aim.ay, say);
  }

  world.shrines.forEach((shrine, who) => {
    shrine.tilt = Math.max(shrine.tilt - 0.004, 0);
    if (shrine.rest > 0) shrine.rest--;
    if (shrine.shield > 0) shrine.shield--;
    if (shrine.stun > 0) return void shrine.stun--;

    const inside = (p: Point) => (p.x - shrine.x) ** 2 + (p.y - shrine.y) ** 2 < PATCH_R * PATCH_R;
    const wet = course.water.some(inside);
    const stuck = course.mud.some(inside) || world.mochi.some((m) => m.ttl > 0 && m.owner !== who && inside(m));
    const push = pushes[who];
    // A fast strip, or the other shrine's wake just ahead, gives extra push.
    const other = world.shrines[1 - who];
    const towed = shrine.y - other.y > 2.4 && shrine.y - other.y < 9 && Math.abs(other.x - shrine.x) < 2.4;
    const lift = (course.boosts.some(inside) ? 1.7 : 1) * (towed ? 1.25 : 1);
    // On water the shrine barely answers and keeps sliding; in mud or mochi it crawls.
    shrine.vx += push.x * ACCEL * (wet ? 0.25 : lift);
    shrine.vy += push.y * ACCEL * (wet ? 0.25 : lift);

    if (who === US) {
      // Pulling apart tilts the shrine. Squared, so carriers who roughly agree are not punished.
      if (effort > 0.5) shrine.tilt += (1 - pull / effort) ** 2 * 0.02;
      if (carriers && calling === carriers && shrine.rest === 0) {
        // Everyone called together: a burst the way they are pushing, or straight on.
        const [dx, dy] = pull > 0.2 ? [sumX / pull, sumY / pull] : [0, -1];
        [shrine.vx, shrine.vy, shrine.rest] = [shrine.vx + dx * HEAVE, shrine.vy + dy * HEAVE, HEAVE_REST];
        world.calls.fill(0);
        say("heave", US);
      }
    } else if (rival.heave && shrine.rest === 0 && world.tick % rival.heave === 0) {
      [shrine.vx, shrine.vy, shrine.rest] = [shrine.vx + push.x * HEAVE, shrine.vy + push.y * HEAVE, HEAVE_REST];
      say("heave", RIVAL);
    }

    if (shaking === 2) {
      shrine.vx += waver(world.tick >> 2, 900 + world.stage) * (braced[who] ? 0.35 : 0.9);
      if (!braced[who]) shrine.tilt += 0.009;
    }

    const drag = wet ? 0.975 : stuck ? 0.8 : DRAG;
    shrine.vx *= drag;
    shrine.vy *= drag;
    shrine.x += shrine.vx * DT;
    shrine.y += shrine.vy * DT;

    const knock = (nx: number, ny: number) => {
      const into = shrine.vx * nx + shrine.vy * ny;
      if (into <= 0) return;
      shrine.vx -= 1.5 * into * nx;
      shrine.vy -= 1.5 * into * ny;
      shrine.tilt += Math.min(into * 0.04, 0.4);
      if (into > 2) say("knock", who, into);
    };

    // The walls: keep the shrine within the street around the nearest stretch of its middle line.
    let [nearest, cx, cy, down, ax, ay] = [Infinity, 0, 0, 0, 1, 0];
    for (let i = Math.max(shrine.seg - 1, 0); i <= Math.min(shrine.seg + 1, SEGMENTS - 1); i++) {
      const [a, b] = [course.points[i], course.points[i + 1]];
      const [ex, ey] = [b.x - a.x, b.y - a.y];
      const along = Math.max(0, Math.min(1, ((shrine.x - a.x) * ex + (shrine.y - a.y) * ey) / (ex * ex + ey * ey)));
      const [px, py] = [a.x + ex * along, a.y + ey * along];
      const d = (shrine.x - px) ** 2 + (shrine.y - py) ** 2;
      const length = Math.sqrt(ex * ex + ey * ey);
      if (d < nearest) [nearest, cx, cy, shrine.seg, down, ax, ay] = [d, px, py, i, i + along, -ey / length, ex / length];
    }
    const fromMiddle = Math.sqrt(nearest);
    // Which way is "out" from the middle line: toward the shrine, or to the right if it is dead centre.
    const [nx, ny] = fromMiddle > 0.01 ? [(shrine.x - cx) / fromMiddle, (shrine.y - cy) / fromMiddle] : [ax, ay];
    const room = halfAt(course, down) - SHRINE_R;
    const island = islandAt(course, down);
    if (fromMiddle > room) {
      [shrine.x, shrine.y] = [cx + nx * room, cy + ny * room];
      knock(nx, ny);
      // Scraping along a wall is slow, so the street has to be steered, not leaned on.
      [shrine.vx, shrine.vy] = [shrine.vx * 0.9, shrine.vy * 0.9];
    } else if (island && fromMiddle < island + SHRINE_R) {
      // The island in a fork: its pointed ends turn the shrine to one side or the other.
      [shrine.x, shrine.y] = [cx + nx * (island + SHRINE_R), cy + ny * (island + SHRINE_R)];
      knock(-nx, -ny);
    }

    const solid = (p: Point, radius: number) => {
      const [dx, dy] = [p.x - shrine.x, p.y - shrine.y];
      const distance = Math.sqrt(dx * dx + dy * dy);
      if (distance >= SHRINE_R + radius || distance === 0) return;
      const [nx, ny] = [dx / distance, dy / distance];
      [shrine.x, shrine.y] = [p.x - nx * (SHRINE_R + radius), p.y - ny * (SHRINE_R + radius)];
      knock(nx, ny);
    };
    for (const rock of course.rocks) solid(rock, ROCK_R);
    course.deer.forEach((_, k) => solid(deerAt(course, k, world.tick), DEER_R));
    course.rollers.forEach((_, k) => {
      const roller = rollerAt(course, k, world.tick);
      const [dx, dy] = [shrine.x - roller.x, shrine.y - roller.y];
      const distance = Math.sqrt(dx * dx + dy * dy);
      if (distance >= SHRINE_R + ROLLER_R || distance === 0) return;
      [shrine.x, shrine.y] = [roller.x + (dx / distance) * (SHRINE_R + ROLLER_R), roller.y + (dy / distance) * (SHRINE_R + ROLLER_R)];
      // A boulder coming the other way throws the shrine back and aside. Once thrown, it is not hit again.
      if (shrine.vy > 6) return;
      [shrine.vx, shrine.vy, shrine.tilt] = [(dx / distance) * 6, 7, shrine.tilt + 0.3];
      say("knock", who, 9);
    });

    course.boxes.forEach((box, k) => {
      if (shrine.item || world.boxes & (1 << k) || (box.x - shrine.x) ** 2 + (box.y - shrine.y) ** 2 > TAKE_R * TAKE_R) return;
      world.boxes |= 1 << k;
      // The shrine that is behind is likelier to get something to catch up with.
      const behind = world.shrines[1 - who].y < shrine.y - 10;
      const pool = behind ? [1, 4, 1, 3] : [2, 3, 1, 2];
      shrine.item = pool[Math.min(Math.floor(((waver(k * 7 + who, 500 + world.stage) + 1) / 2) * pool.length), pool.length - 1)];
      say("box", who, k);
    });
  });

  // The shrines ram each other: equal weight, and both are shaken by how hard they met.
  const [dx, dy] = [theirs.x - ours.x, theirs.y - ours.y];
  const apart = Math.sqrt(dx * dx + dy * dy);
  if (apart < SHRINE_R * 2 && apart > 0) {
    const [nx, ny] = [dx / apart, dy / apart];
    const closing = (theirs.vx - ours.vx) * nx + (theirs.vy - ours.vy) * ny;
    if (closing < 0) {
      const push = (-1.7 * closing) / 2;
      [ours.vx, ours.vy, theirs.vx, theirs.vy] = [ours.vx - push * nx, ours.vy - push * ny, theirs.vx + push * nx, theirs.vy + push * ny];
      for (const [who, shrine] of world.shrines.entries()) {
        if (closing > -2) continue;
        if (shrine.shield > 0) {
          shrine.shield = 0;
          say("block", who);
        } else shrine.tilt += Math.min(-closing * 0.035, 0.35);
      }
      if (closing < -2) say("ram", US, -closing);
    }
    const overlap = (SHRINE_R * 2 - apart) / 2;
    [ours.x, ours.y, theirs.x, theirs.y] = [ours.x - nx * overlap, ours.y - ny * overlap, theirs.x + nx * overlap, theirs.y + ny * overlap];
  }

  // Thrown powers come down where they were aimed, whoever is or is not there by then.
  for (const shot of world.shots) {
    if (shot.ttl === 0 || ++shot.age < shot.ttl) continue;
    shot.ttl = 0;
    const victim = 1 - shot.owner;
    const target = world.shrines[victim];
    if (ITEMS[shot.item] === "mochi") {
      const slot = world.mochi.find((m) => m.ttl === 0) ?? world.mochi[0];
      Object.assign(slot, { owner: shot.owner, x: shot.tx, y: shot.ty, ttl: MOCHI_TICKS });
      events.push({ kind: "mochi", who: shot.owner, x: shot.tx, y: shot.ty, power: 0 });
      continue;
    }
    const [dx, dy] = [target.x - shot.tx, target.y - shot.ty];
    const apart = Math.sqrt(dx * dx + dy * dy);
    const hit = apart < BLAST_R && !target.out;
    if (hit && target.shield > 0) {
      target.shield = 0;
      say("block", victim);
    } else if (hit) {
      // The blast tips the shrine, stops it short and shoves it away from where it went off.
      const shove = apart > 0.2 ? 4 / apart : 0;
      [target.tilt, target.vx, target.vy] = [target.tilt + 0.6, target.vx * 0.35 + dx * shove, target.vy * 0.35 + dy * shove];
    }
    events.push({ kind: "boom", who: victim, x: shot.tx, y: shot.ty, power: hit ? 1 : 0 });
  }
  for (const mochi of world.mochi) if (mochi.ttl > 0) mochi.ttl--;

  // The oni only ever speeds up.
  world.oni -= (STAGES[Math.min(world.stage, STAGES.length - 1)].oni + (world.tick / TICK_RATE) * 0.035) * DT;
  world.shrines.forEach((shrine, who) => {
    if (shrine.tilt >= 1 && !shrine.stun) {
      [shrine.tilt, shrine.stun, shrine.vx, shrine.vy] = [0.35, STUN_TICKS, 0, 0];
      say("drop", who);
    }
    if (shrine.y <= course.points[SEGMENTS].y + 1) {
      shrine.done = true;
      say("gate", who);
    } else if (world.oni <= shrine.y + 1.5) {
      shrine.out = true;
      say("caught", who);
    }
  });
  return events;
}

export const carryOver = (world: Carry) => world.tick >= STAGE_TICKS || world.shrines.some((shrine) => shrine.done || shrine.out);

/** Whether our shrine took the stage: through the gate first, or the rival caught, or further on when time ran out. */
export function carryWon(world: Carry) {
  const [ours, theirs] = world.shrines;
  if (ours.done || theirs.done) return ours.done;
  if (ours.out || theirs.out) return !ours.out;
  return ours.y < theirs.y;
}

/** How far down the street each one is, from 0 at the start to 1 at the gate. */
export function carryProgress(world: Carry) {
  const length = SEGMENTS * SEGMENT;
  const share = (y: number) => Math.max(0, Math.min(-y / length, 1));
  return { us: share(world.shrines[US].y), rival: share(world.shrines[RIVAL].y), oni: share(world.oni) };
}

/** How each level carries on our team: a driver's skill, plus how many ticks it takes to answer a "wasshoi" and how often it starts one. */
const BOTS: Record<BotLevel, Skill & { react: number; calls: number }> = {
  easy: { drive: 0.7, sway: 0.5, greed: 0, heave: 0, patience: 120, react: 10, calls: 0 },
  normal: { drive: 0.9, sway: 0.25, greed: 0.5, heave: 0, patience: 50, react: 5, calls: 240 },
  hard: { drive: 1, sway: 0.08, greed: 0.85, heave: 0, patience: 12, react: 1, calls: 150 },
};

/** A bot carrier on our team: it steers like a driver, joins a "wasshoi", holds on in an earthquake, and fires powers. */
export function botCarry(world: Carry, me: number, level: BotLevel = "normal"): Input {
  const shrine = world.shrines[US];
  if (world.gone[me] || carryOver(world) || shrine.stun > 0) return IDLE;
  const bot = BOTS[level];
  const push = steer(world, US, bot);

  // Join a call once it has been open long enough for this level to notice; better bots also start one.
  let heard = 0;
  world.calls.forEach((call, i) => {
    if (i !== me && !world.gone[i]) heard = Math.max(heard, call);
  });
  const joins = heard > 0 && world.calls[me] === 0 && CALL_TICKS - heard >= bot.react;
  const starts = bot.calls > 0 && shrine.rest === 0 && world.calls[me] === 0 && (world.tick + me * 7) % bot.calls === 0;
  const braces = level !== "easy" && quakeAt(courseFor(world.stage), world.tick) > 0;
  const use = wouldFire(world, US, bot);
  return { ...push, dash: joins || starts || braces, use, ...(use ? botAim(world, US, bot) : {}) };
}

const HEAD = 5;
const SHRINE_FIELDS = 12;
const SLOT_FIELDS = 8;
const FIXED = HEAD + SHRINE_FIELDS * 2 + SLOTS * SLOT_FIELDS + SLOTS * 4;

export const packCarry = (w: Carry) => [
  w.tick, w.stage, w.level, w.oni, w.boxes,
  ...w.shrines.flatMap((s) => [s.x, s.y, s.vx, s.vy, s.seg, s.tilt, s.stun, s.rest, s.item, s.shield, s.out ? 1 : 0, s.done ? 1 : 0]),
  ...w.shots.flatMap((s) => [s.owner, s.item, s.fx, s.fy, s.tx, s.ty, s.age, s.ttl]),
  ...w.mochi.flatMap((m) => [m.owner, m.x, m.y, m.ttl]),
  ...w.calls,
  ...w.held.map(Number),
  ...w.gone.map(Number),
  ...w.pushX,
  ...w.pushY,
];

export function unpackCarry(p: number[]): Carry {
  const shrine = (at: number): Shrine => {
    const [x, y, vx, vy, seg, tilt, stun, rest, item, shield, out, done] = p.slice(at, at + SHRINE_FIELDS);
    return { x, y, vx, vy, seg, tilt, stun, rest, item, shield, out: out === 1, done: done === 1 };
  };
  const shotsAt = HEAD + SHRINE_FIELDS * 2;
  const mochiAt = shotsAt + SLOTS * SLOT_FIELDS;
  const seats = (p.length - FIXED) / 5;
  const part = (n: number) => p.slice(FIXED + seats * n, FIXED + seats * (n + 1));
  return {
    tick: p[0],
    stage: p[1],
    level: p[2],
    oni: p[3],
    boxes: p[4],
    shrines: [shrine(HEAD), shrine(HEAD + SHRINE_FIELDS)],
    shots: Array.from({ length: SLOTS }, (_, i) => {
      const [owner, item, fx, fy, tx, ty, age, ttl] = p.slice(shotsAt + i * SLOT_FIELDS, shotsAt + (i + 1) * SLOT_FIELDS);
      return { owner, item, fx, fy, tx, ty, age, ttl };
    }),
    mochi: Array.from({ length: SLOTS }, (_, i) => {
      const [owner, x, y, ttl] = p.slice(mochiAt + i * 4, mochiAt + (i + 1) * 4);
      return { owner, x, y, ttl };
    }),
    calls: part(0),
    held: part(1).map(Boolean),
    gone: part(2).map(Boolean),
    pushX: part(3),
    pushY: part(4),
  };
}

/** Mikoshi as the match runner and the phones' prediction see it. The whole team scores a point for a stage won. */
export const mikoshiRules: MatchRules<Carry, CarryEvent> = {
  roundTicks: STAGE_TICKS,
  create: createCarry,
  step: stepCarry,
  tick: (world) => world.tick,
  over: carryOver,
  points: (world) => world.calls.map(() => (carryWon(world) ? 1 : 0)),
  bot: botCarry,
  drop: (world, seat) => void (world.gone[seat] = true),
  pack: packCarry,
  unpack: unpackCarry,
};
