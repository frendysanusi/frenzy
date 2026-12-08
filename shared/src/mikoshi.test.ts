import { describe, expect, it } from "vitest";
import { IDLE, type Input, ROUNDS } from "./match.ts";
import {
  CALL_TICKS,
  SHRINE_R,
  botCarry,
  carryOver,
  carryPoints,
  courseFor,
  createCarry,
  mikoshiRules,
  offeringsTaken,
  packCarry,
  stepCarry,
  unpackCarry,
} from "./mikoshi.ts";
import { BOT_LEVELS, type BotLevel } from "./room.ts";

const forward: Input = { x: 0, y: -1, dash: false };
const call: Input = { x: 0, y: -1, dash: true };
const kinds = (world: ReturnType<typeof createCarry>, inputs: Input[]) => stepCarry(world, inputs).map((e) => e.kind);

/** A whole match by a team of bots: the total, and whether every stage reached the gate. */
function botMatch(seats: number, level: BotLevel) {
  let [total, finished] = [0, true];
  for (let stage = 0; stage < ROUNDS; stage++) {
    const world = createCarry(seats, stage);
    while (!carryOver(world)) stepCarry(world, world.calls.map((_, i) => botCarry(world, i, level)));
    total += carryPoints(world);
    finished &&= world.done;
  }
  return { total, finished };
}

describe("the street", () => {
  it("always runs forward, and leaves a gap beside every drum", () => {
    for (let stage = 0; stage < ROUNDS; stage++) {
      const course = courseFor(stage);
      course.points.forEach((point, i) => i && expect(point.y).toBeLessThan(course.points[i - 1].y));
      expect(course.offerings.length).toBeLessThan(31);
      for (const drum of course.drums) {
        const gap = Math.hypot(drum.x - drum.pass.x, drum.y - drum.pass.y);
        expect(gap).toBeGreaterThan(SHRINE_R + 0.9);
      }
    }
  });

  it("gets narrower and has more drums each stage", () => {
    expect(courseFor(2).half).toBeLessThan(courseFor(0).half);
    expect(courseFor(2).drums.length).toBeGreaterThan(courseFor(0).drums.length);
  });

  it("holds the shrine inside its walls", () => {
    const world = createCarry(1, 0);
    for (let t = 0; t < 200; t++) {
      stepCarry(world, [{ x: 1, y: 0, dash: false }]);
      expect(world.x).toBeLessThanOrEqual(courseFor(0).half - SHRINE_R + 1e-9);
    }
  });
});

describe("carrying together", () => {
  it("stays level when everyone pushes the same way", () => {
    const world = createCarry(3, 0);
    for (let t = 0; t < 60; t++) stepCarry(world, [forward, forward, forward]);
    expect(world.tilt).toBe(0);
    expect(world.y).toBeLessThan(-5);
  });

  it("forgives carriers who only roughly agree", () => {
    const world = createCarry(2, 0);
    for (let t = 0; t < 60; t++) stepCarry(world, [{ x: 0.3, y: -1, dash: false }, { x: -0.3, y: -1, dash: false }]);
    expect(world.tilt).toBeLessThan(0.05);
  });

  it("tilts and drops when they pull apart", () => {
    const world = createCarry(2, 0);
    const seen: string[] = [];
    for (let t = 0; t < 120; t++) seen.push(...kinds(world, [{ x: 1, y: 0, dash: false }, { x: -1, y: 0, dash: false }]));
    expect(seen).toContain("drop");
    expect(world.drops).toBeGreaterThan(0);
  });

  it("is slower with a carrier who is not pushing", () => {
    const [both, one] = [createCarry(2, 0), createCarry(2, 0)];
    for (let t = 0; t < 30; t++) {
      stepCarry(both, [forward, forward]);
      stepCarry(one, [forward, IDLE]);
    }
    expect(both.y).toBeLessThan(one.y);
  });

  it("does not count a player who has left as dead weight", () => {
    const [alone, left] = [createCarry(1, 0), createCarry(2, 0)];
    mikoshiRules.drop(left, 1);
    for (let t = 0; t < 30; t++) {
      stepCarry(alone, [forward]);
      stepCarry(left, [forward, IDLE]);
    }
    expect(left.y).toBe(alone.y);
  });
});

describe("wasshoi", () => {
  it("heaves when everyone calls together", () => {
    const world = createCarry(2, 0);
    expect(kinds(world, [call, call])).toContain("heave");
    expect(world.vy).toBeLessThan(-5);
  });

  it("still counts when the second call comes a moment later", () => {
    const world = createCarry(2, 0);
    stepCarry(world, [call, forward]);
    for (let t = 0; t < CALL_TICKS - 4; t++) stepCarry(world, [forward, forward]);
    expect(kinds(world, [forward, call])).toContain("heave");
  });

  it("does nothing when the others answer too late, or not at all", () => {
    const world = createCarry(2, 0);
    const seen = kinds(world, [call, forward]);
    for (let t = 0; t < CALL_TICKS + 2; t++) seen.push(...kinds(world, [forward, forward]));
    seen.push(...kinds(world, [forward, call]));
    expect(seen).not.toContain("heave");
  });

  it("needs a fresh press: holding the button down calls once", () => {
    const world = createCarry(2, 0);
    const seen: string[] = [];
    for (let t = 0; t < CALL_TICKS + 6; t++) seen.push(...kinds(world, [call, forward]));
    seen.push(...kinds(world, [call, call]));
    expect(seen).not.toContain("heave");
  });

  it("has to rest between heaves", () => {
    const world = createCarry(2, 0);
    stepCarry(world, [call, call]);
    stepCarry(world, [forward, forward]);
    expect(kinds(world, [call, call])).not.toContain("heave");
  });
});

describe("the score", () => {
  it("is shared: every seat gets the team's points", () => {
    const world = createCarry(3, 0);
    while (!carryOver(world)) stepCarry(world, world.calls.map((_, i) => botCarry(world, i)));
    const points = mikoshiRules.points(world);
    expect(points).toEqual([points[0], points[0], points[0]]);
    expect(points[0]).toBe(carryPoints(world));
    expect(points[0]).toBeGreaterThan(offeringsTaken(world));
  });

  it("ends a stage at the time limit when the gate is not reached", () => {
    const world = createCarry(2, 0);
    while (!carryOver(world)) stepCarry(world, [IDLE, IDLE]);
    expect(world.done).toBe(false);
    expect(carryPoints(world)).toBe(0);
  });
});

describe("bots", () => {
  it.each([2, 5])("reach every gate at every level, as a team of %i", (seats) => {
    for (const level of BOT_LEVELS) expect(botMatch(seats, level).finished, level).toBe(true);
  });

  it("score more as their level rises", () => {
    const [easy, normal, hard] = BOT_LEVELS.map((level) => botMatch(2, level).total);
    expect(normal).toBeGreaterThan(easy);
    expect(hard).toBeGreaterThan(normal);
  });
});

describe("the wire format", () => {
  it("carries the world exactly", () => {
    const world = createCarry(4, 1);
    mikoshiRules.drop(world, 2);
    for (let t = 0; t < 200; t++) stepCarry(world, world.calls.map((_, i) => botCarry(world, i, "hard")));
    expect(unpackCarry(packCarry(world))).toEqual(world);
  });
});
