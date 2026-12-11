import { describe, expect, it } from "vitest";
import { BOT_LEVELS, type BotLevel } from "./room.ts";
import { IDLE, type Input, ROUNDS, TICK_RATE, packInput, unpackInput } from "./match.ts";
import {
  BODY_R,
  BUMPER_R,
  DASH_TICKS,
  GUARD_MAX,
  ROUND_TICKS,
  SHRINK_WARN_TICKS,
  WIND_MAX,
  type World,
  botInput,
  bumpersAt,
  createWorld,
  launchSpeed,
  packWorld,
  radiusAt,
  roundOver,
  roundPoints,
  shrinkWarning,
  spinAt,
  startRadius,
  step,
  tiltAt,
  unpackWorld,
} from "./oshikura.ts";

const right: Input = { x: 1, y: 0, dash: false };
const left: Input = { x: -1, y: 0, dash: false };
const hold: Input = { x: 0, y: 0, dash: true };
const guard: Input = { x: 0, y: 0, dash: false, use: true };

/** Two bodies on the x axis, facing each other across the centre. */
function duel(stage = 0) {
  const world = createWorld(2, stage);
  Object.assign(world.bodies[0], { x: -4, y: 0, fx: 1, fy: 0 });
  Object.assign(world.bodies[1], { x: 4, y: 0, fx: -1, fy: 0 });
  return world;
}

/** Two bodies close enough for even a tap of a launch to land. */
function close() {
  const world = duel();
  [world.bodies[0].x, world.bodies[1].x] = [-2.5, 2.5];
  return world;
}

/** The first body winds up for `wind` ticks and lets go at the second, which then does `answer`. Returns what was seen. */
function charge(world: World, wind: number, answer: Input) {
  const seen: string[] = [];
  for (let t = 0; t < wind; t++) step(world, [hold, IDLE]);
  for (let t = 0; t < 40; t++) seen.push(...step(world, [IDLE, answer]).map((hit) => hit.kind));
  return seen;
}

describe("step", () => {
  it.each([0, 1, 2])("gives the same world for the same inputs on ring %i", (stage) => {
    const run = () => {
      const world = createWorld(4, stage);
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
    expect(world.bodies[1].x).toBeGreaterThan(radiusAt({ ...world, tick: world.tick - 1 }));
    expect(world.bodies[0].alive).toBe(true);
  });

  it("caps steering, so a diagonal is no faster than straight", () => {
    const [a, b] = [duel(), duel()];
    step(a, [{ x: 1, y: 1, dash: false }, IDLE]);
    step(b, [right, IDLE]);
    const speed = (w: typeof a) => Math.hypot(w.bodies[0].vx, w.bodies[0].vy);
    expect(speed(a)).toBeCloseTo(speed(b), 9);
  });
});

describe("a launch", () => {
  it("goes when the button is let go, the way the body faces, then has to rest", () => {
    const world = duel();
    step(world, [hold, IDLE]);
    expect(world.bodies[0].vx).toBe(0);
    expect(step(world, [IDLE, IDLE]).map((hit) => hit.kind)).toEqual(["launch"]);
    expect(world.bodies[0].vx).toBeGreaterThan(5);
    expect(world.bodies[0].dash).toBe(DASH_TICKS);
    step(world, [hold, IDLE]);
    expect(world.bodies[0].wind).toBe(0);
  });

  it("is harder the longer it was wound up, up to a limit", () => {
    expect(launchSpeed(WIND_MAX)).toBeGreaterThan(launchSpeed(1) * 2);
    expect(launchSpeed(WIND_MAX * 3)).toBe(launchSpeed(WIND_MAX));
    const world = duel();
    for (let t = 0; t < WIND_MAX * 2; t++) step(world, [hold, IDLE]);
    expect(world.bodies[0].wind).toBe(WIND_MAX);
  });

  it("slows the body while it winds up", () => {
    const [winding, free] = [duel(), duel()];
    for (let t = 0; t < 10; t++) {
      step(winding, [{ x: 0, y: 1, dash: true }, IDLE]);
      step(free, [{ x: 0, y: 1, dash: false }, IDLE]);
    }
    expect(winding.bodies[0].vy).toBeLessThan(free.bodies[0].vy);
  });

  it("at full speed sends the other much further than a tap does, reeling", () => {
    const pushed = (wind: number) => {
      const world = close();
      const seen = charge(world, wind, IDLE);
      expect(seen).toContain("bump");
      return world.bodies[1].alive ? world.bodies[1].x - 2.5 : Infinity;
    };
    expect(pushed(WIND_MAX)).toBeGreaterThan(pushed(1) * 1.8);

    const world = close();
    for (let t = 0; t < WIND_MAX; t++) step(world, [hold, IDLE]);
    while (world.bodies[1].reel === 0 && world.tick < 80) step(world, [IDLE, IDLE]);
    expect(world.bodies[1].reel).toBeGreaterThan(0);
    // Reeling, it cannot steer back.
    const before = world.bodies[1].vx;
    step(world, [IDLE, left]);
    expect(world.bodies[1].vx).toBeGreaterThan(before * 0.9);
  });
});

describe("a guard", () => {
  it("turns a charge away: the one dug in barely moves and the one who charged is thrown back, reeling", () => {
    const open = close();
    charge(open, WIND_MAX, IDLE);
    const held = close();
    const seen = charge(held, WIND_MAX, guard);
    expect(seen).toContain("parry");
    expect(held.bodies[1].x - 2.5).toBeLessThan((open.bodies[1].alive ? open.bodies[1].x - 2.5 : 99) * 0.4);
    expect(held.bodies[0].x).toBeLessThan(open.bodies[0].x);
  });

  it("runs out, and comes back only once it is let go", () => {
    const world = duel();
    for (let t = 0; t < GUARD_MAX; t++) {
      step(world, [guard, IDLE]);
      expect(world.bodies[0].guarding).toBe(true);
    }
    step(world, [guard, IDLE]);
    expect(world.bodies[0].guarding).toBe(false);
    for (let t = 0; t < 30; t++) step(world, [guard, IDLE]);
    expect(world.bodies[0].guard).toBe(0);
    for (let t = 0; t < GUARD_MAX * 3 + 3; t++) step(world, [IDLE, IDLE]);
    expect(world.bodies[0].guard).toBe(GUARD_MAX);
  });

  it("roots the body: it hardly moves, and cannot wind up", () => {
    const world = duel();
    for (let t = 0; t < 20; t++) step(world, [{ x: 0, y: 1, dash: true, use: true }, { x: 0, y: 1, dash: false }]);
    expect(world.bodies[0].y).toBeLessThan(world.bodies[1].y * 0.3);
    expect(world.bodies[0].wind).toBe(0);
  });
});

describe("the rings", () => {
  it.each([0, 1, 2])("ring %i only ever shrinks, and stays big enough to stand on", (stage) => {
    let previous = Infinity;
    for (let tick = 0; tick <= ROUND_TICKS; tick++) {
      const radius = radiusAt({ r0: startRadius(2), tick, stage });
      expect(radius).toBeLessThanOrEqual(previous);
      previous = radius;
    }
    expect(previous).toBeGreaterThan(BODY_R * 3);
  });

  it("are bigger than a body by a wide margin, and bigger for more players", () => {
    expect(startRadius(2)).toBeGreaterThan(11);
    expect(startRadius(5)).toBeGreaterThan(startRadius(2));
  });

  it("warn before each shrink with the radius it is going to", () => {
    const firstShrink = 14 * TICK_RATE;
    const at = (tick: number) => shrinkWarning({ r0: 10, tick, stage: 0 });
    expect(at(firstShrink - SHRINK_WARN_TICKS - 1)).toBeNull();
    expect(at(firstShrink - SHRINK_WARN_TICKS)).toBeCloseTo(8.6);
    expect(at(firstShrink + TICK_RATE)).toBeNull();
  });

  it("the first is still: a body left alone stays where it is", () => {
    const world = duel(0);
    for (let t = 0; t < 200; t++) step(world, [IDLE, IDLE]);
    expect(world.bodies[0]).toMatchObject({ x: -4, y: 0 });
    expect(bumpersAt(world)).toEqual([]);
  });

  it("the second spins, faster and faster, carrying a body round and flinging it outward", () => {
    const world = duel(1);
    expect(spinAt({ stage: 1, tick: 50 * TICK_RATE })).toBeGreaterThan(spinAt(world) * 2);
    for (let t = 0; t < 90; t++) step(world, [IDLE, IDLE]);
    expect(Math.abs(world.bodies[0].y)).toBeGreaterThan(1);
    expect(Math.hypot(world.bodies[0].x, world.bodies[0].y)).toBeGreaterThan(4.05);
    expect(Math.hypot(world.ax, world.ay)).toBeCloseTo(1, 9);
  });

  it("the second has three bumpers that go round with it and throw a body back harder than it came", () => {
    const world = duel(1);
    const before = bumpersAt(world);
    expect(before).toHaveLength(3);
    const [bumper] = before;
    Object.assign(world.bodies[0], { x: bumper.x, y: bumper.y - BODY_R - BUMPER_R - 0.3, vx: 0, vy: 6 });
    world.bodies[1].alive = false;
    const seen = step(world, [IDLE, IDLE]);
    for (let t = 0; t < 3; t++) seen.push(...step(world, [IDLE, IDLE]));
    expect(seen.map((hit) => hit.kind)).toContain("bumper");
    expect(world.bodies[0].vy).toBeLessThan(-6);
    for (let t = 0; t < 60; t++) step(world, [IDLE, IDLE]);
    expect(bumpersAt(world)[0].x).not.toBeCloseTo(bumper.x, 1);
  });

  it("the third tilts, further and further, pulling a body downhill; a guard holds against it", () => {
    const world = duel(2);
    world.tick = 20 * TICK_RATE;
    expect(tiltAt({ stage: 2, tick: 50 * TICK_RATE })).toBeGreaterThan(tiltAt(world));
    [world.ax, world.ay] = [0, 1];
    const guarded = unpackWorld(packWorld(world));
    for (let t = 0; t < 20; t++) {
      step(world, [IDLE, IDLE]);
      step(guarded, [guard, IDLE]);
    }
    expect(world.bodies[0].y).toBeGreaterThan(0.5);
    expect(guarded.bodies[0].y).toBeLessThan(world.bodies[0].y * 0.5);
    // The downhill side has gone round a little.
    expect(world.ax).not.toBe(0);
    expect(tiltAt({ stage: 0, tick: 999 })).toBe(0);
    expect(spinAt({ stage: 2, tick: 999 })).toBe(0);
  });

  it("each round is played on the next ring", () => {
    expect(Array.from({ length: ROUNDS }, (_, round) => createWorld(2, round).stage)).toEqual([0, 1, 2]);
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
      for (let stage = 0; stage < ROUNDS; stage++) {
        const world = createWorld(players, stage);
        while (!roundOver(world)) step(world, world.bodies.map((_, i) => botInput(world, i)));
        expect(world.tick).toBeLessThanOrEqual(ROUND_TICKS);
      }
    }
  });
});

/** Round wins for `a` and `b` over a fixed set of duels on every ring, each played from both sides and from different starts. */
function duels(a: BotLevel, b: BotLevel) {
  const wins = [0, 0];
  for (let stage = 0; stage < ROUNDS; stage++) {
    for (let turn = 0; turn < 8; turn++) {
      for (const flip of [false, true]) {
        const world = createWorld(2, stage);
        world.bodies.forEach((body, i) => {
          const [cos, sin] = [Math.cos(turn * 0.7 + i * Math.PI), Math.sin(turn * 0.7 + i * Math.PI)];
          Object.assign(body, { x: cos * world.r0 * (0.4 + turn * 0.03), y: sin * world.r0 * (0.4 + turn * 0.03), fx: -cos, fy: -sin });
        });
        const levels = flip ? [b, a] : [a, b];
        while (!roundOver(world)) step(world, levels.map((level, i) => botInput(world, i, level)));
        const points = roundPoints(world);
        if (points[0] !== points[1]) wins[(points[0] > points[1]) === flip ? 1 : 0]++;
      }
    }
  }
  return wins;
}

describe("a bot", () => {
  it.each(BOT_LEVELS.flatMap((level) => [0, 1, 2].map((stage) => [level, stage] as const)))("at level %s does not leave ring %i by itself", (level, stage) => {
    const world = createWorld(2, stage);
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

  it("winds up, lets go and digs in, the better ones more", () => {
    const seen = (level: BotLevel) => {
      const count = { launch: 0, guard: 0 };
      for (let stage = 0; stage < ROUNDS; stage++) {
        const world = createWorld(2, stage);
        while (!roundOver(world)) {
          const inputs = [botInput(world, 0, level), botInput(world, 1, "normal")];
          if (inputs[0].use) count.guard++;
          count.launch += step(world, inputs).filter((hit) => hit.kind === "launch" && hit.a === 0).length;
        }
      }
      return count;
    };
    expect(seen("easy").guard).toBe(0);
    expect(seen("hard").guard).toBeGreaterThan(0);
    expect(seen("normal").launch).toBeGreaterThan(0);
  });

  it("wins more as its level rises", () => {
    for (const [stronger, weaker] of [["hard", "easy"], ["hard", "normal"], ["normal", "easy"]] as const) {
      const [won, lost] = duels(stronger, weaker);
      expect(won, `${stronger} against ${weaker}: ${won} to ${lost}`).toBeGreaterThan(lost * 1.5);
    }
  });
});

describe("the wire format", () => {
  it("carries the world exactly", () => {
    for (let stage = 0; stage < ROUNDS; stage++) {
      const world = createWorld(5, stage);
      for (let t = 0; t < 60; t++) step(world, world.bodies.map((_, i) => botInput(world, i, "hard")));
      expect(unpackWorld(packWorld(world))).toEqual(world);
    }
  });

  it("clamps and cleans an input from a phone", () => {
    expect(unpackInput(packInput({ x: 0.5, y: -1, dash: true }))).toEqual({ x: 0.5, y: -1, dash: true, use: false, ax: 0, ay: 0, pick: 0 });
    expect(unpackInput(packInput({ x: 0, y: 0, dash: false, use: true })).use).toBe(true);
    expect(unpackInput([9999, "x", 7, 7])).toEqual({ x: 1, y: 0, dash: false, use: false, ax: 0, ay: 0, pick: 0 });
    expect(unpackInput(packInput({ x: 0, y: 0, dash: false, use: true, ax: -0.4, ay: 0.255 }))).toMatchObject({ ax: -0.4, ay: 0.26 });
    expect(unpackInput(packInput({ x: 0, y: 0, dash: false, pick: 17 })).pick).toBe(17);
    expect(unpackInput([0, 0, 0, 0, 0, 0, 1e9]).pick).toBe(4095);
    expect(unpackInput("nonsense")).toEqual({ ...IDLE, use: false, ax: 0, ay: 0, pick: 0 });
  });
});
