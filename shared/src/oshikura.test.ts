import { describe, expect, it } from "vitest";
import { BOT_LEVELS, type BotLevel } from "./room.ts";
import { IDLE, type Input, TICK_RATE, packInput, unpackInput } from "./match.ts";
import {
  BODY_R,
  ROUND_TICKS,
  SHRINK_WARN_TICKS,
  botInput,
  createWorld,
  packWorld,
  radiusAt,
  roundOver,
  roundPoints,
  shrinkWarning,
  step,
  unpackWorld,
} from "./oshikura.ts";

const right: Input = { x: 1, y: 0, dash: false };
const left: Input = { x: -1, y: 0, dash: false };

/** Two bodies on the x axis, facing each other across the centre. */
function duel() {
  const world = createWorld(2, 0);
  Object.assign(world.bodies[0], { x: -4, y: 0, fx: 1, fy: 0 });
  Object.assign(world.bodies[1], { x: 4, y: 0, fx: -1, fy: 0 });
  return world;
}

describe("step", () => {
  it("gives the same world for the same inputs", () => {
    const run = () => {
      const world = createWorld(4, 1);
      for (let t = 0; t < 300; t++) step(world, world.bodies.map((_, i) => botInput(world, i)));
      return packWorld(world);
    };
    expect(run()).toEqual(run());
  });

  it("treats both sides of a head-on bump alike", () => {
    const world = duel();
    let hits = 0;
    for (let t = 0; t < 60; t++) hits += step(world, [right, left]).length;
    expect(hits).toBeGreaterThan(0);
    expect(world.bodies[0].x).toBeCloseTo(-world.bodies[1].x, 9);
    expect(world.bodies[0].vx).toBeCloseTo(-world.bodies[1].vx, 9);
  });

  it("never leaves two bodies overlapping", () => {
    const world = duel();
    for (let t = 0; t < 90; t++) {
      step(world, [right, left]);
      expect(world.bodies[1].x - world.bodies[0].x).toBeGreaterThanOrEqual(BODY_R * 2 - 1e-9);
    }
  });

  it("knocks out a body whose centre crosses the edge", () => {
    const world = duel();
    while (world.bodies[1].alive) step(world, [IDLE, right]);
    expect(world.bodies[1].out).toBe(world.tick - 1);
    expect(world.bodies[1].x).toBeGreaterThan(radiusAt(world.r0, world.tick - 1));
    expect(world.bodies[0].alive).toBe(true);
  });

  it("dashes the way the body faces, then makes it wait", () => {
    const world = duel();
    step(world, [{ x: 0, y: 0, dash: true }, IDLE]);
    expect(world.bodies[0].vx).toBeGreaterThan(5);
    const speed = world.bodies[0].vx;
    step(world, [{ x: 0, y: 0, dash: true }, IDLE]);
    expect(world.bodies[0].vx).toBeLessThan(speed);
  });

  it("caps steering, so a diagonal is no faster than straight", () => {
    const [a, b] = [duel(), duel()];
    step(a, [{ x: 1, y: 1, dash: false }, IDLE]);
    step(b, [right, IDLE]);
    const speed = (w: typeof a) => Math.hypot(w.bodies[0].vx, w.bodies[0].vy);
    expect(speed(a)).toBeCloseTo(speed(b), 9);
  });
});

describe("the ring", () => {
  it("only ever shrinks, and stays big enough to stand on", () => {
    let previous = Infinity;
    for (let tick = 0; tick <= ROUND_TICKS; tick++) {
      const radius = radiusAt(8.6, tick);
      expect(radius).toBeLessThanOrEqual(previous);
      previous = radius;
    }
    expect(previous).toBeGreaterThan(BODY_R);
  });

  it("warns before each shrink with the radius it is going to", () => {
    const firstShrink = 10 * TICK_RATE;
    expect(shrinkWarning(10, firstShrink - SHRINK_WARN_TICKS - 1)).toBeNull();
    expect(shrinkWarning(10, firstShrink - SHRINK_WARN_TICKS)).toBeCloseTo(8.8);
    expect(shrinkWarning(10, firstShrink + TICK_RATE)).toBeNull();
  });
});

describe("a round", () => {
  it("ends when one body is left", () => {
    const world = duel();
    while (world.bodies[1].alive) step(world, [IDLE, right]);
    expect(roundOver(world)).toBe(true);
    expect(roundPoints(world)).toEqual([1, 0]);
  });

  it("ends at the time limit, with the one nearest the centre ahead", () => {
    const world = createWorld(3, 0);
    world.tick = ROUND_TICKS;
    Object.assign(world.bodies[0], { x: 1, y: 0 });
    Object.assign(world.bodies[1], { x: 0.2, y: 0 });
    Object.assign(world.bodies[2], { alive: false, out: 100 });
    expect(roundOver(world)).toBe(true);
    expect(roundPoints(world)).toEqual([1, 2, 0]);
  });

  it("scores bodies that fell on the same tick the same", () => {
    const world = createWorld(3, 0);
    Object.assign(world.bodies[1], { alive: false, out: 50 });
    Object.assign(world.bodies[2], { alive: false, out: 50 });
    expect(roundPoints(world)).toEqual([2, 0, 0]);
  });

  it("always finishes when bots play it", () => {
    for (const players of [2, 3, 5]) {
      const world = createWorld(players, 2);
      while (!roundOver(world)) step(world, world.bodies.map((_, i) => botInput(world, i)));
      expect(world.tick).toBeLessThanOrEqual(ROUND_TICKS);
    }
  });
});

/** Round wins for `a` and `b` over a fixed set of duels, each played from both sides of the ring. */
function duels(a: BotLevel, b: BotLevel) {
  const wins = [0, 0];
  for (let round = 0; round < 12; round++) {
    for (const flip of [false, true]) {
      const world = createWorld(2, round);
      const levels = flip ? [b, a] : [a, b];
      while (!roundOver(world)) step(world, levels.map((level, i) => botInput(world, i, level)));
      const points = roundPoints(world);
      if (points[0] !== points[1]) wins[(points[0] > points[1]) === flip ? 1 : 0]++;
    }
  }
  return wins;
}

describe("a bot", () => {
  it.each(BOT_LEVELS)("at level %s does not roll off an empty ring by itself", (level) => {
    const world = createWorld(2, 0);
    world.bodies[1].alive = false;
    for (let t = 0; t < 50 * TICK_RATE; t++) step(world, [botInput(world, 0, level), IDLE]);
    expect(world.bodies[0].alive).toBe(true);
  });

  it("plays at the normal level unless told otherwise", () => {
    const world = createWorld(3, 1);
    for (let t = 0; t < 200; t++) {
      expect(botInput(world, 0)).toEqual(botInput(world, 0, "normal"));
      step(world, world.bodies.map((_, i) => botInput(world, i)));
    }
  });

  it("wins more as its level rises", () => {
    for (const [stronger, weaker] of [["hard", "easy"], ["hard", "normal"], ["normal", "easy"]] as const) {
      const [won, lost] = duels(stronger, weaker);
      expect(won, `${stronger} against ${weaker}: ${won} to ${lost}`).toBeGreaterThan(lost);
    }
  });
});

describe("the wire format", () => {
  it("carries the world exactly", () => {
    const world = createWorld(5, 1);
    for (let t = 0; t < 40; t++) step(world, world.bodies.map((_, i) => botInput(world, i)));
    expect(unpackWorld(packWorld(world))).toEqual(world);
  });

  it("clamps and cleans an input from a phone", () => {
    expect(unpackInput(packInput({ x: 0.5, y: -1, dash: true }))).toEqual({ x: 0.5, y: -1, dash: true, use: false, ax: 0, ay: 0 });
    expect(unpackInput(packInput({ x: 0, y: 0, dash: false, use: true })).use).toBe(true);
    expect(unpackInput([9999, "x", 7, 7])).toEqual({ x: 1, y: 0, dash: false, use: false, ax: 0, ay: 0 });
    expect(unpackInput(packInput({ x: 0, y: 0, dash: false, use: true, ax: -0.4, ay: 0.255 }))).toMatchObject({ ax: -0.4, ay: 0.26 });
    expect(unpackInput("nonsense")).toEqual({ ...IDLE, use: false, ax: 0, ay: 0 });
  });
});
