// Spot the Difference: two copies of a small city, ten differences between them, and a clock
// that is meant to run out first. The first to tap a difference takes its points; a wrong tap
// costs a short wait. Like every game's rules, `step` runs on the server and on each phone, so it
// takes no randomness: the city and its differences come from a seed the server picks when the
// stage is made.

import { IDLE, type Input, type MatchRules, ROUND_END_TICKS, TICK_RATE } from "./match.ts";

export const SPOT = "spot";

export const SPOT_STAGES = 5;
export const SPOT_TICKS = 90 * TICK_RATE;
/** Differences in a stage. */
export const FINDS = 10;
/** How long a wrong tap stops a player's taps. */
export const FREEZE_TICKS = 2 * TICK_RATE;
/** The last seconds of a stage, when the clock is counted down aloud. */
export const ALARM_SECONDS = 15;
/** When time runs out the differences nobody found are shown one by one: a pause first, then this long on each, in seconds. */
export const REVEAL_LEAD = 1;
export const REVEAL_EACH = 1.3;

/** The island a city stands on is this far across, from its middle. */
export const ISLAND_R = 24;
/** City blocks are laid on a grid this far apart, each this wide, with streets between; a block stands this high above the street. */
export const PITCH = 8.5;
export const BLOCK = 6.5;
export const CURB = 0.12;

/**
 * What a thing is. `r`: the room it takes on the ground. `tall`: its height, or the height of one
 * floor for a building that has floors. `small` ones are harder to see and worth more. `turns`: it
 * looks different turned round. `fixed`: too big to be nudged aside.
 */
export const SHAPES = {
  tower: { r: 2.1, tall: 0.62, small: false, turns: true, floors: true, fixed: true },
  office: { r: 2.3, tall: 0.62, small: false, turns: true, floors: true, fixed: true },
  shop: { r: 1.9, tall: 2.6, small: false, turns: true, floors: false, fixed: true },
  house: { r: 1.4, tall: 2.2, small: false, turns: true, floors: false, fixed: true },
  warehouse: { r: 2.3, tall: 2.4, small: false, turns: true, floors: false, fixed: true },
  monument: { r: 1.2, tall: 9, small: false, turns: false, floors: false, fixed: true },
  fountain: { r: 1.6, tall: 1.3, small: false, turns: false, floors: false, fixed: true },
  crane: { r: 1.2, tall: 6, small: false, turns: true, floors: false, fixed: true },
  stall: { r: 1.1, tall: 1.9, small: false, turns: true, floors: false, fixed: false },
  billboard: { r: 0.9, tall: 1.4, small: false, turns: true, floors: false, fixed: false },
  bus: { r: 1.4, tall: 1.4, small: false, turns: true, floors: false, fixed: false },
  boat: { r: 1.3, tall: 1.5, small: false, turns: true, floors: false, fixed: false },
  car: { r: 0.95, tall: 0.9, small: false, turns: true, floors: false, fixed: false },
  cart: { r: 0.7, tall: 1.3, small: false, turns: true, floors: false, fixed: false },
  tree: { r: 0.9, tall: 2.6, small: false, turns: false, floors: false, fixed: false },
  palm: { r: 0.7, tall: 3.4, small: false, turns: false, floors: false, fixed: false },
  umbrella: { r: 0.9, tall: 1.9, small: false, turns: false, floors: false, fixed: false },
  tank: { r: 0.5, tall: 0.9, small: true, turns: false, floors: false, fixed: false },
  antenna: { r: 0.25, tall: 1.8, small: true, turns: false, floors: false, fixed: false },
  aircon: { r: 0.45, tall: 0.5, small: true, turns: true, floors: false, fixed: false },
  dish: { r: 0.45, tall: 0.7, small: true, turns: true, floors: false, fixed: false },
  bike: { r: 0.5, tall: 0.8, small: true, turns: true, floors: false, fixed: false },
  bicycle: { r: 0.5, tall: 0.7, small: true, turns: true, floors: false, fixed: false },
  lamp: { r: 0.3, tall: 2.4, small: true, turns: false, floors: false, fixed: false },
  sign: { r: 0.3, tall: 1.6, small: true, turns: true, floors: false, fixed: false },
  cone: { r: 0.22, tall: 0.45, small: true, turns: false, floors: false, fixed: false },
  bush: { r: 0.5, tall: 0.6, small: true, turns: false, floors: false, fixed: false },
  pot: { r: 0.3, tall: 0.6, small: true, turns: false, floors: false, fixed: false },
  bench: { r: 0.7, tall: 0.7, small: true, turns: true, floors: false, fixed: false },
  table: { r: 0.5, tall: 0.6, small: true, turns: false, floors: false, fixed: false },
  chair: { r: 0.28, tall: 0.6, small: true, turns: true, floors: false, fixed: false },
  person: { r: 0.25, tall: 1.1, small: true, turns: true, floors: false, fixed: false },
  crate: { r: 0.4, tall: 0.5, small: true, turns: false, floors: false, fixed: false },
  flag: { r: 0.3, tall: 2.2, small: true, turns: true, floors: false, fixed: false },
  ball: { r: 0.22, tall: 0.4, small: true, turns: false, floors: false, fixed: false },
} as const;
export type Shape = keyof typeof SHAPES;

/** What a city block is given over to. */
export const BLOCKS = ["towers", "shops", "park", "cafe", "market", "kampung", "parking", "landmark", "dock", "basin"] as const;
export type BlockKind = (typeof BLOCKS)[number];

/** What is different: the thing is missing, another colour, another size, turned round, or moved over. */
export const KINDS = ["gone", "color", "size", "turn", "move"] as const;
export type Kind = (typeof KINDS)[number];
const WORTH: Record<Kind, number> = { gone: 1, color: 2, size: 3, turn: 3, move: 3 };

/**
 * The five stages, each harder than the one before; players are never told how hard. `blocks`:
 * how likely each kind of block is, in the order of `BLOCKS`. `middle`: what the block in the
 * middle is. `floors`: how tall the buildings go. `kinds`: how likely each kind of difference
 * is, in the order of `KINDS`. `small`: the share of differences on small things. `subtle`: the
 * share that are slight: a near shade, a little bigger, barely moved.
 */
const STAGES: { blocks: number[]; middle: BlockKind; floors: [number, number]; colors: string[]; kinds: number[]; small: number; subtle: number }[] = [
  // Kota Tua: the old town, low and open.
  { blocks: [0, 5, 2, 4, 1, 2, 1, 0, 0, 0], middle: "park", floors: [3, 5], colors: ["#d8362c", "#f5c542", "#2a7de1", "#22b573", "#ff9be6"], kinds: [4, 4, 2, 2, 1], small: 0.4, subtle: 0.2 },
  // Monas: the monument in its park, offices around.
  { blocks: [4, 1, 5, 1, 0, 1, 2, 0, 0, 0], middle: "landmark", floors: [5, 9], colors: ["#e5484d", "#f5b82e", "#3b82f6", "#22b573", "#b65cff"], kinds: [3, 4, 3, 2, 2], small: 0.5, subtle: 0.35 },
  // Bundaran HI: the business district, all towers.
  { blocks: [8, 1, 1, 2, 0, 0, 2, 0, 0, 0], middle: "landmark", floors: [7, 14], colors: ["#e5484d", "#f5b82e", "#3b82f6", "#1fa88a", "#8b5cf6"], kinds: [3, 3, 3, 3, 3], small: 0.6, subtle: 0.5 },
  // Sunda Kelapa: the old harbour.
  { blocks: [0, 1, 0, 0, 3, 3, 1, 0, 5, 4], middle: "dock", floors: [3, 5], colors: ["#d8362c", "#f5c542", "#2a7de1", "#22b573", "#ff8a1f"], kinds: [2, 3, 4, 3, 3], small: 0.7, subtle: 0.65 },
  // Pasar Malam: the night market.
  { blocks: [2, 2, 0, 3, 7, 3, 0, 0, 0, 0], middle: "market", floors: [4, 8], colors: ["#ff5a36", "#ffd23f", "#4aa8e8", "#5fc27a", "#ff8ac4"], kinds: [1, 3, 4, 3, 4], small: 0.8, subtle: 0.8 },
];
const stageOf = (stage: number) => STAGES[Math.min(stage, STAGES.length - 1)];

export interface Thing {
  shape: Shape;
  x: number;
  y: number;
  /** How high its foot is above the street: on a block, or up on a roof. */
  h: number;
  /** Quarter turns. */
  turn: number;
  /** Index into the stage's colours. */
  color: number;
  /** Floors, for a building that has them. */
  floors: number;
}

export interface Difference {
  /** Index of the thing that differs. */
  thing: number;
  kind: Kind;
  /** Which copy has the changed thing: 0 or 1. */
  side: number;
  /** The change is slight. */
  subtle: boolean;
  /** For a move: which way, as a unit vector. */
  dx: number;
  dy: number;
  points: number;
}

export interface Place {
  /** The city blocks, by where their middles are. */
  blocks: { x: number; y: number; kind: BlockKind }[];
  things: Thing[];
  colors: string[];
  differences: Difference[];
}

/** How tall a thing stands above its own foot. */
export const heightOf = (thing: Thing) => SHAPES[thing.shape].tall * (SHAPES[thing.shape].floors ? thing.floors : 1);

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

/** Picks an index by weight. */
function weighted(weights: number[], roll: number) {
  let left = roll * weights.reduce((sum, w) => sum + w, 0);
  const at = weights.findIndex((w) => (left -= w) < 0);
  return at < 0 ? weights.length - 1 : at;
}

/** Fills a city with things: every block by its kind, then the streets between them. */
function build(stage: number, next: () => number) {
  const set = stageOf(stage);
  const things: Thing[] = [];
  const blocks: Place["blocks"] = [];
  const any = (n: number) => Math.floor(next() * n);
  const spread = (reach: number) => (next() * 2 - 1) * reach;
  const paint = () => any(set.colors.length);

  for (let i = -2; i <= 2; i++) {
    for (let j = -2; j <= 2; j++) {
      const [cx, cy] = [i * PITCH, j * PITCH];
      if (cx * cx + cy * cy > 19.5 * 19.5) continue;
      const kind = i === 0 && j === 0 ? set.middle : BLOCKS[weighted(set.blocks, next())];
      blocks.push({ x: cx, y: cy, kind });
      const put = (shape: Shape, x: number, y: number, more: Partial<Thing> = {}) => {
        const thing = { shape, x: cx + x, y: cy + y, h: CURB, turn: any(4), color: paint(), floors: 1, ...more };
        things.push(thing);
        return thing;
      };
      const first = things.length;
      /** A few of something, scattered over the block, clear of whatever big already stands on it: nothing may end up inside a building. */
      const strew = (shape: Shape, count: number, reach = 2.8) => {
        for (let n = 0; n < count; n++) {
          for (let attempt = 0; attempt < 8; attempt++) {
            const [x, y] = [cx + spread(reach), cy + spread(reach)];
            const blocked = things.slice(first).some((t) => t.h <= CURB && SHAPES[t.shape].r > 0.6 && (t.x - x) ** 2 + (t.y - y) ** 2 < (SHAPES[t.shape].r + SHAPES[shape].r) ** 2);
            if (blocked) continue;
            put(shape, x - cx, y - cy);
            break;
          }
        }
      };
      /** A building with what stands on its roof. */
      const raise = (shape: Shape, x: number, y: number, floors: number, turn: number) => {
        const building = put(shape, x, y, { floors, turn });
        const roof = CURB + heightOf(building);
        const extras: Shape[] = ["tank", "antenna", "aircon", "dish", "aircon", "tank"];
        for (let n = 0; n < 2 + any(2); n++) put(extras[any(extras.length)], x + spread(0.75), y + spread(0.75), { h: roof });
        if (next() < 0.3) put("billboard", x, y, { h: roof, turn });
      };
      const floors = () => set.floors[0] + any(set.floors[1] - set.floors[0] + 1);

      if (kind === "towers") {
        raise("tower", -1.1, -1, floors(), any(4));
        if (next() < 0.6) raise("office", 1.2, 1.9, Math.max(2, floors() >> 1), any(2) * 2);
        for (const [x, y] of [[2.6, -2.6], [-2.8, 2.6], [2.7, -0.6]]) if (next() < 0.8) put(next() < 0.5 ? "tree" : "palm", x, y);
        strew("person", 2 + any(3));
        strew("pot", 2);
        put("lamp", 2.9, 2.9);
        if (next() < 0.5) put("bench", -2.6, 0.6);
      } else if (kind === "shops") {
        for (const x of [-1.7, 1.7]) {
          put("shop", x, -1.7, { turn: 0 });
          put("aircon", x + spread(0.8), -1.7 + spread(0.5), { h: CURB + SHAPES.shop.tall });
        }
        for (const x of [-2, 0.2]) {
          put("table", x, 1.4);
          for (const [dx, dy, turn] of [[-0.55, 0, 1], [0.55, 0, 3], [0, 0.55, 2]]) if (next() < 0.8) put("chair", x + dx, 1.4 + dy, { turn });
          if (next() < 0.7) put("umbrella", x + 0.15, 1.55);
        }
        strew("bicycle", 1 + any(2), 2.9);
        strew("pot", 3);
        strew("person", 3);
        put("lamp", 2.9, 2.8);
      } else if (kind === "park") {
        put(next() < 0.5 || (i === 0 && j === 0) ? "fountain" : "tree", 0, 0);
        for (let n = 0; n < 6; n++) if (next() < 0.85) put(next() < 0.7 ? "tree" : "palm", [2.4, 1.2, -1.2, -2.4, -1.2, 1.2][n], [0, 2.2, 2.2, 0, -2.2, -2.2][n]);
        put("bench", 0, 2.7, { turn: 2 });
        put("bench", 0, -2.7, { turn: 0 });
        strew("person", 3 + any(2));
        strew("bush", 3);
        strew("ball", 1 + any(2));
        put("lamp", -2.9, -2.9);
      } else if (kind === "cafe") {
        for (const [x, y] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) {
          put("table", x, y);
          for (const [dx, dy, turn] of [[-0.55, 0, 1], [0.55, 0, 3], [0, 0.55, 2], [0, -0.55, 0]]) if (next() < 0.7) put("chair", x + dx, y + dy, { turn });
          if (next() < 0.6) put("umbrella", x + 0.1, y + 0.1);
        }
        strew("person", 3 + any(2));
        for (const [x, y] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) put("pot", x, y);
        put("cart", 0, 0);
      } else if (kind === "market") {
        for (const [x, y, turn] of [[-1.7, -1.6, 0], [1.7, -1.6, 0], [-1.7, 1.6, 2], [1.7, 1.6, 2]]) if (next() < 0.9) put("stall", x, y, { turn });
        strew("crate", 5 + any(3));
        strew("person", 4 + any(3));
        strew("flag", 2);
        put("cart", spread(0.6), spread(0.4));
        put("lamp", -3, 0);
        put("lamp", 3, 0);
      } else if (kind === "kampung") {
        for (const [x, y] of [[-1.7, -1.7], [1.7, -1.7], [-1.7, 1.7], [1.7, 1.7]]) if (next() < 0.9) put("house", x, y);
        strew("pot", 4);
        strew("flag", 2);
        strew("crate", 2);
        strew("person", 3);
        put(next() < 0.5 ? "bike" : "bicycle", spread(0.5), spread(0.5));
        put("tree", 0, 0.2 + spread(0.3));
      } else if (kind === "parking") {
        for (const x of [-2.2, 0, 2.2]) for (const y of [-1.6, 1.6]) if (next() < 0.8) put(next() < 0.85 ? "car" : "bike", x, y, { turn: y < 0 ? 0 : 2 });
        strew("cone", 3);
        put("lamp", 0, 0);
        put("sign", -3, -3);
      } else if (kind === "landmark") {
        put("monument", 0, 0);
        for (const [x, y] of [[-2.3, -2.3], [2.3, -2.3], [-2.3, 2.3], [2.3, 2.3]]) {
          put("flag", x, y);
          put("lamp", x * 1.25, y * 1.25);
          put("bush", x * 0.6, y * 0.6);
        }
        strew("person", 4 + any(3));
        put("bench", 0, 2.8, { turn: 2 });
      } else if (kind === "dock") {
        put("warehouse", -1.3, -1.5, { turn: any(2) * 2 });
        put("crane", 2, -1.8);
        for (const [x, y] of [[0.6, 1.2], [1.4, 1.2], [0.6, 2], [1.4, 2], [2.2, 1.6]]) {
          put("crate", x, y);
          if (next() < 0.5) put("crate", x, y, { h: CURB + SHAPES.crate.tall });
        }
        strew("person", 2 + any(2));
        strew("cone", 2);
        put("bike", -2.4, 2.2);
        put("lamp", -3, 3);
      } else {
        // A basin of water with boats in it, lower than the street.
        for (const [x, y] of [[-1.6, -1.6], [1.5, -0.4], [-1, 1.8]]) if (next() < 0.9) put("boat", x + spread(0.3), y + spread(0.3), { h: -0.3 });
        put("ball", spread(2), spread(2), { h: -0.3 });
      }
    }
  }

  // The streets run between the blocks: traffic on them, and now and then a lamp, a cone or someone crossing.
  const lanes = [-1.5, -0.5, 0.5, 1.5].map((n) => n * PITCH);
  for (const lane of lanes) {
    for (const across of [false, true]) {
      for (let along = -21; along <= 21; along += 2.9) {
        if (lane * lane + along * along > 21 * 21 || lanes.some((other) => Math.abs(along - other) < 1.4) || next() > 0.4) continue;
        const forward = next() < 0.5;
        const [a, b] = [lane + (forward ? 0.5 : -0.5), along + spread(0.4)];
        const roll = next();
        const shape: Shape = roll < 0.55 ? "car" : roll < 0.75 ? "bike" : roll < 0.87 ? "bus" : roll < 0.94 ? "cart" : roll < 0.97 ? "cone" : "person";
        const turn = across ? (forward ? 1 : 3) : forward ? 0 : 2;
        things.push({ shape, x: across ? b : a, y: across ? a : b, h: 0, turn, color: paint(), floors: 1 });
      }
    }
  }
  return { blocks, things, colors: set.colors };
}

let last: { stage: number; seed: number; place: Place } | null = null;

/** A stage's city and its ten differences. The same stage and seed always give the same ones. */
export function placeFor(stage: number, seed: number): Place {
  if (last?.stage === stage && last.seed === seed) return last.place;
  const set = stageOf(stage);
  const next = stream(seed * 31 + stage * 7919 + 1);
  const { blocks, things, colors } = build(stage, next);

  const differences: Difference[] = [];
  const free = things.map((_, i) => i);
  while (differences.length < FINDS && free.length) {
    // Later stages put more of their differences on small things, and make more of them slight.
    const wantSmall = next() < set.small;
    const pool = free.filter((i) => SHAPES[things[i].shape].small === wantSmall);
    const from = pool.length ? pool : free;
    const thing = from[Math.floor(next() * from.length)];
    free.splice(free.indexOf(thing), 1);
    const shape = SHAPES[things[thing].shape];
    let kind = KINDS[weighted(set.kinds, next())];
    if (kind === "turn" && !shape.turns) kind = "size";
    if (kind === "move" && shape.fixed) kind = "color";
    const way = next() * 4;
    differences.push({
      thing,
      kind,
      side: next() < 0.5 ? 0 : 1,
      subtle: next() < set.subtle,
      dx: way < 1 ? 1 : way < 2 ? -1 : 0,
      dy: way < 2 ? 0 : way < 3 ? 1 : -1,
      points: WORTH[kind] + (shape.small ? 2 : 0),
    });
  }
  const place = { blocks, things, colors, differences };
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

/** The differences nobody found, in the order they are shown once time is up. */
export const missed = (world: Hunt) => world.found.flatMap((seat, i) => (seat < 0 ? [i] : []));

/** How long the stage's result stays up: longer when there are missed differences to show first. */
export function huntEndTicks(world: Hunt) {
  const left = missed(world).length;
  return ROUND_END_TICKS + (left ? Math.round((REVEAL_LEAD + left * REVEAL_EACH) * TICK_RATE) : 0);
}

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
  endTicks: huntEndTicks,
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
