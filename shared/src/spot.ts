// Spot the Difference: two copies of a small place, ten differences between them, and a clock.
// The first to tap a difference takes its points; a wrong tap costs a short wait. Like every
// game's rules, `step` runs on the server and on each phone, so it takes no randomness: the
// place and its differences come from a seed the server picks when the stage is made.

import { IDLE, type Input, type MatchRules, TICK_RATE } from "./match.ts";

export const SPOT = "spot";

export const SPOT_STAGES = 5;
export const SPOT_TICKS = 90 * TICK_RATE;
/** Differences in a stage. */
export const FINDS = 10;
/** How long a wrong tap stops a player's taps. */
export const FREEZE_TICKS = 2 * TICK_RATE;
/** The island every place stands on is this far across, from its middle. */
export const ISLAND_R = 10;

/** What a thing is. `r`: the room it takes on the ground. `tall`: its height. `small` ones are harder to see and worth more. `turns`: it looks different turned round. */
export const SHAPES = {
  palm: { r: 0.7, tall: 3.4, small: false, turns: false },
  tree: { r: 0.9, tall: 2.6, small: false, turns: false },
  pine: { r: 0.9, tall: 3.2, small: false, turns: false },
  house: { r: 1.5, tall: 2.6, small: false, turns: true },
  tower: { r: 1.2, tall: 4.6, small: false, turns: true },
  stall: { r: 1.2, tall: 2, small: false, turns: true },
  boat: { r: 1.2, tall: 1.6, small: false, turns: true },
  car: { r: 1, tall: 1, small: false, turns: true },
  umbrella: { r: 0.9, tall: 1.9, small: false, turns: false },
  snowman: { r: 0.7, tall: 1.7, small: false, turns: true },
  bench: { r: 0.7, tall: 0.7, small: false, turns: true },
  lamp: { r: 0.35, tall: 2.4, small: true, turns: false },
  flag: { r: 0.35, tall: 2.2, small: true, turns: true },
  crate: { r: 0.5, tall: 0.6, small: true, turns: false },
  rock: { r: 0.5, tall: 0.5, small: true, turns: false },
  ball: { r: 0.35, tall: 0.5, small: true, turns: false },
  flower: { r: 0.3, tall: 0.5, small: true, turns: false },
} as const;
export type Shape = keyof typeof SHAPES;

/**
 * The five places, each fuller and subtler than the one before. `things`: what stands there and
 * how many. `colors`: the paints a thing may wear. `kinds`: how likely each kind of difference is,
 * in the order of `KINDS`. `small`: the share of differences that are on small things.
 */
const PLACES: { things: [Shape, number][]; colors: string[]; kinds: number[]; small: number }[] = [
  // The beach.
  { things: [["palm", 6], ["umbrella", 5], ["boat", 3], ["bench", 3], ["crate", 4], ["ball", 5], ["rock", 4], ["flower", 3]], colors: ["#e5484d", "#f5b82e", "#3b82f6", "#22b573", "#ff8ac4"], kinds: [5, 4, 1, 0], small: 0.1 },
  // The village.
  { things: [["house", 5], ["tree", 8], ["bench", 3], ["flag", 3], ["lamp", 3], ["crate", 4], ["rock", 4], ["flower", 8]], colors: ["#d8362c", "#f5c542", "#2a7de1", "#8b5cf6", "#ff9be6"], kinds: [4, 4, 2, 1], small: 0.25 },
  // The city.
  { things: [["tower", 7], ["car", 8], ["tree", 5], ["bench", 4], ["lamp", 6], ["flag", 3], ["crate", 5], ["ball", 4]], colors: ["#e5484d", "#f5b82e", "#3b82f6", "#22b573", "#b65cff"], kinds: [3, 4, 3, 2], small: 0.4 },
  // The night market.
  { things: [["stall", 7], ["car", 3], ["tree", 4], ["bench", 4], ["lamp", 8], ["flag", 5], ["crate", 8], ["ball", 6]], colors: ["#ff5a36", "#ffd23f", "#4aa8e8", "#5fc27a", "#ff8ac4"], kinds: [2, 3, 4, 3], small: 0.55 },
  // The snow.
  { things: [["pine", 10], ["house", 5], ["snowman", 6], ["bench", 3], ["lamp", 5], ["flag", 4], ["crate", 5], ["rock", 6], ["ball", 6]], colors: ["#d8362c", "#f5c542", "#2a7de1", "#22b573", "#b65cff"], kinds: [1, 3, 4, 4], small: 0.7 },
];
const placeOf = (stage: number) => PLACES[Math.min(stage, PLACES.length - 1)];

/** What is different: the thing is missing, another colour, another size, or turned round. */
export const KINDS = ["gone", "color", "size", "turn"] as const;
export type Kind = (typeof KINDS)[number];
const WORTH: Record<Kind, number> = { gone: 1, color: 2, size: 3, turn: 3 };

export interface Thing {
  shape: Shape;
  x: number;
  y: number;
  /** Quarter turns. */
  turn: number;
  /** Index into the place's colours. */
  color: number;
}

export interface Difference {
  /** Index of the thing that differs. */
  thing: number;
  kind: Kind;
  /** Which copy has the changed thing: 0 or 1. */
  side: number;
  points: number;
}

export interface Place {
  things: Thing[];
  colors: string[];
  differences: Difference[];
}

/** A repeatable stream of numbers in [0, 1) from a seed, in whole-number maths every engine agrees on. */
function stream(seed: number) {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

let last: { stage: number; seed: number; place: Place } | null = null;

/** A stage's place and its ten differences. The same stage and seed always give the same ones. */
export function placeFor(stage: number, seed: number): Place {
  if (last?.stage === stage && last.seed === seed) return last.place;
  const set = placeOf(stage);
  const next = stream(seed * 31 + stage * 7919 + 1);

  // Each thing looks for a free spot on the island; one that finds none in a fair number of tries is left out.
  const things: Thing[] = [];
  for (const [shape, count] of set.things) {
    for (let n = 0; n < count; n++) {
      for (let attempt = 0; attempt < 60; attempt++) {
        const [x, y] = [(next() * 2 - 1) * ISLAND_R, (next() * 2 - 1) * ISLAND_R];
        const edge = ISLAND_R - SHAPES[shape].r - 0.4;
        if (x * x + y * y > edge * edge) continue;
        if (things.some((t) => (t.x - x) ** 2 + (t.y - y) ** 2 < (SHAPES[t.shape].r + SHAPES[shape].r + 0.25) ** 2)) continue;
        things.push({ shape, x, y, turn: Math.floor(next() * 4), color: Math.floor(next() * set.colors.length) });
        break;
      }
    }
  }

  const weight = set.kinds.reduce((sum, w) => sum + w, 0);
  const differences: Difference[] = [];
  const free = things.map((_, i) => i);
  while (differences.length < FINDS && free.length) {
    // Later places put more of their differences on small things.
    const wantSmall = next() < set.small;
    const pool = free.filter((i) => SHAPES[things[i].shape].small === wantSmall);
    const from = pool.length ? pool : free;
    const thing = from[Math.floor(next() * from.length)];
    free.splice(free.indexOf(thing), 1);
    let roll = next() * weight;
    let kind = KINDS[set.kinds.findIndex((w) => (roll -= w) < 0)] ?? "color";
    if (kind === "turn" && !SHAPES[things[thing].shape].turns) kind = "size";
    differences.push({ thing, kind, side: next() < 0.5 ? 0 : 1, points: WORTH[kind] + (SHAPES[things[thing].shape].small ? 2 : 0) });
  }
  const place = { things, colors: set.colors, differences };
  last = { stage, seed, place };
  return place;
}

export interface Hunt {
  tick: number;
  stage: number;
  seed: number;
  /** By difference: the seat that found it, or -1. */
  found: number[];
  /** By seat: ticks left before that player may tap again. */
  frozen: number[];
}

export interface HuntEvent {
  kind: "found" | "miss";
  seat: number;
  /** The thing tapped. */
  thing: number;
  /** What a find was worth. */
  points: number;
}

export function createHunt(seats: number, stage: number, seed = Math.floor(Math.random() * 1e9)): Hunt {
  return { tick: 0, stage, seed, found: Array<number>(FINDS).fill(-1), frozen: Array<number>(seats).fill(0) };
}

/** The input for tapping a thing. */
export const tapInput = (thing: number): Input => ({ ...IDLE, pick: thing + 1 });

/** Advances the stage one tick, in place. */
export function stepHunt(world: Hunt, inputs: Input[]): HuntEvent[] {
  const events: HuntEvent[] = [];
  if (huntOver(world)) return events;
  world.tick++;
  const { differences } = placeFor(world.stage, world.seed);
  for (let seat = 0; seat < world.frozen.length; seat++) {
    if (world.frozen[seat] > 0) {
      world.frozen[seat]--;
      continue;
    }
    const thing = (inputs[seat]?.pick ?? 0) - 1;
    if (thing < 0) continue;
    const which = differences.findIndex((d) => d.thing === thing);
    if (which < 0) {
      world.frozen[seat] = FREEZE_TICKS;
      events.push({ kind: "miss", seat, thing, points: 0 });
    } else if (world.found[which] < 0) {
      // A difference somebody already has is nobody's any more, and costs nothing to tap.
      world.found[which] = seat;
      events.push({ kind: "found", seat, thing, points: differences[which].points });
    }
  }
  return events;
}

export const huntOver = (world: Hunt) => world.tick >= SPOT_TICKS || world.found.every((seat) => seat >= 0);

/** Points for the stage, by seat: what each one's finds were worth. */
export function huntPoints(world: Hunt) {
  const { differences } = placeFor(world.stage, world.seed);
  return world.frozen.map((_, seat) => world.found.reduce((sum, finder, i) => sum + (finder === seat ? (differences[i]?.points ?? 0) : 0), 0));
}

export const packHunt = (w: Hunt) => [w.tick, w.stage, w.seed, ...w.found, ...w.frozen];

export const unpackHunt = (p: number[]): Hunt => ({ tick: p[0], stage: p[1], seed: p[2], found: p.slice(3, 3 + FINDS), frozen: p.slice(3 + FINDS) });

/** Spot the Difference as the match runner and the phones' prediction see it. There are no bots, and a player who leaves just stops finding. */
export const spotRules: MatchRules<Hunt, HuntEvent> = {
  rounds: SPOT_STAGES,
  roundTicks: SPOT_TICKS,
  create: (seats, round) => createHunt(seats, round),
  step: stepHunt,
  tick: (world) => world.tick,
  over: huntOver,
  points: huntPoints,
  bot: () => IDLE,
  drop: () => {},
  pack: packHunt,
  unpack: unpackHunt,
};
