import { describe, expect, it } from "vitest";
import { IDLE, type Input, ROUNDS } from "./match.ts";
import {
  CALL_TICKS,
  type Carry,
  DEER_R,
  ITEMS,
  PATCH_R,
  QUAKE_WARN_TICKS,
  ROCK_R,
  BLAST_R,
  ROLLER_R,
  SHRINE_R,
  THROW_RANGE,
  botCarry,
  carryOver,
  carryProgress,
  carryWon,
  courseFor,
  createCarry,
  deerAt,
  halfAt,
  islandAt,
  middleAt,
  mikoshiRules,
  packCarry,
  quakeAt,
  rollerAt,
  stepCarry,
  throwFrom,
  unpackCarry,
} from "./mikoshi.ts";
import { BOT_LEVELS, type BotLevel } from "./room.ts";

const forward: Input = { x: 0, y: -1, dash: false };
const call: Input = { x: 0, y: -1, dash: true };
const use: Input = { x: 0, y: -1, dash: false, use: true };
const item = (name: (typeof ITEMS)[number]) => ITEMS.indexOf(name);

/** A race against the gentlest rival, which never heaves, so only our own events show up. */
const race = (seats = 2, stage = 0) => createCarry(seats, stage, "easy");
/** What happened to one shrine this tick. */
const kinds = (world: Carry, inputs: Input[], who = 0) => stepCarry(world, inputs).filter((e) => e.who === who).map((e) => e.kind);
/** Puts the rival far away, where it cannot touch anything in a test. */
const parkRival = (world: Carry) => Object.assign(world.shrines[1], { x: middleAt(courseFor(world.stage), -200), y: -200, seg: 18 });

/** Stages our bot team wins against a rival, out of three. */
function wins(team: BotLevel, rival: BotLevel, seats = 2) {
  let won = 0;
  for (let stage = 0; stage < ROUNDS; stage++) {
    const world = createCarry(seats, stage, rival);
    while (!carryOver(world)) stepCarry(world, world.calls.map((_, i) => botCarry(world, i, team)));
    if (carryWon(world)) won++;
  }
  return won;
}

describe("the street", () => {
  it("always runs forward, and leaves a gap beside everything in it", () => {
    for (let stage = 0; stage < ROUNDS; stage++) {
      const course = courseFor(stage);
      course.points.forEach((point, i) => i && expect(point.y).toBeLessThan(course.points[i - 1].y));
      expect(course.boxes.length).toBeLessThan(31);
      for (const rock of course.rocks) expect(Math.hypot(rock.x - rock.pass.x, rock.y - rock.pass.y)).toBeGreaterThan(SHRINE_R + ROCK_R);
      for (const patch of [...course.mud, ...course.water]) expect(Math.hypot(patch.x - patch.pass.x, patch.y - patch.pass.y)).toBeGreaterThan(PATCH_R);
    }
  });

  it("is a different place each stage, and harder than the one before", () => {
    const [street, forest, pass] = [courseFor(0), courseFor(1), courseFor(2)];
    // The festival street: nothing that moves, nothing that shakes.
    expect([street.deer.length, street.rollers.length, street.quakes.length, street.water.length]).toEqual([0, 0, 0, 0]);
    // The forest: deer and puddles, and no boulders.
    expect(forest.deer.length).toBeGreaterThan(2);
    expect(forest.water.length).toBeGreaterThan(forest.rocks.length);
    expect(forest.rollers.length).toBe(0);
    // The mountain pass: boulders, the most quakes, the narrowest street, the most forks.
    expect(pass.rollers.length).toBeGreaterThan(0);
    expect(pass.quakes.length).toBeGreaterThan(forest.quakes.length);
    expect(pass.halves[0]).toBeLessThan(forest.halves[0]);
    expect(forest.halves[0]).toBeLessThan(street.halves[0]);
    expect([street.forks.length, forest.forks.length, pass.forks.length]).toEqual([1, 2, 3]);
  });

  it("holds a shrine inside its walls", () => {
    const world = race(1);
    parkRival(world);
    for (let t = 0; t < 120; t++) {
      stepCarry(world, [{ x: 1, y: 0, dash: false }]);
      expect(world.shrines[0].x).toBeLessThanOrEqual(courseFor(0).halves[0] - SHRINE_R + 1e-9);
    }
  });
});

describe("carrying together", () => {
  it("stays level when everyone pushes the same way", () => {
    const world = race(3);
    parkRival(world);
    for (let t = 0; t < 45; t++) stepCarry(world, [forward, forward, forward]);
    expect(world.shrines[0].tilt).toBe(0);
    expect(world.shrines[0].y).toBeLessThan(-4);
  });

  it("tilts and drops when they pull apart", () => {
    const world = race();
    parkRival(world);
    const seen: string[] = [];
    for (let t = 0; t < 120; t++) seen.push(...kinds(world, [{ x: 1, y: 0, dash: false }, { x: -1, y: 0, dash: false }]));
    expect(seen).toContain("drop");
  });

  it("heaves when everyone calls together, even a moment apart, but not when the answer is late", () => {
    const together = race();
    expect(kinds(together, [call, call])).toContain("heave");

    const staggered = race();
    stepCarry(staggered, [call, forward]);
    for (let t = 0; t < CALL_TICKS - 4; t++) stepCarry(staggered, [forward, forward]);
    expect(kinds(staggered, [forward, call])).toContain("heave");

    const late = race();
    const seen = kinds(late, [call, forward]);
    for (let t = 0; t < CALL_TICKS + 2; t++) seen.push(...kinds(late, [forward, forward]));
    seen.push(...kinds(late, [forward, call]));
    expect(seen).not.toContain("heave");
  });
});

describe("the street's trouble", () => {
  /** How far a lone shrine gets in two-thirds of a second from a standing start at a spot. */
  function travel(at: { x: number; y: number }, input: Input) {
    const world = race(1, 1);
    parkRival(world);
    Object.assign(world.shrines[0], { x: at.x, y: at.y, seg: Math.floor(-at.y / 11) });
    for (let t = 0; t < 20; t++) stepCarry(world, [input]);
    return Math.hypot(world.shrines[0].x - at.x, world.shrines[0].y - at.y);
  }
  const course = courseFor(1);
  const open = { x: middleAt(course, -16), y: -16 };

  it("crawls through mud", () => {
    expect(travel(course.mud[0], forward)).toBeLessThan(travel(open, forward) * 0.6);
  });

  it("barely answers on water", () => {
    expect(travel(course.water[0], forward)).toBeLessThan(travel(open, forward) * 0.7);
  });

  it("cannot pass through a rock", () => {
    const world = race(1, 0);
    parkRival(world);
    const rock = courseFor(0).rocks[0];
    Object.assign(world.shrines[0], { x: rock.x, y: rock.y + 4, seg: Math.floor(-rock.y / 11) });
    for (let t = 0; t < 60; t++) {
      stepCarry(world, [forward]);
      expect(Math.hypot(world.shrines[0].x - rock.x, world.shrines[0].y - rock.y)).toBeGreaterThanOrEqual(SHRINE_R + ROCK_R - 1e-9);
    }
    expect(world.shrines[0].tilt).toBeGreaterThan(0);
  });

  it("has deer that walk from wall to wall", () => {
    const seen = new Set<number>();
    for (let tick = 0; tick < 300; tick += 10) {
      const deer = deerAt(course, 0, tick);
      const across = Math.hypot(deer.x - course.deer[0].x, deer.y - course.deer[0].y);
      expect(across).toBeLessThanOrEqual(course.halves[0] - DEER_R);
      seen.add(Math.round(deer.x));
    }
    expect(seen.size).toBeGreaterThan(3);
  });

  it("warns before an earthquake, which tilts a shrine unless everyone holds on", () => {
    const start = course.quakes[0];
    expect([quakeAt(course, start - 1), quakeAt(course, start), quakeAt(course, start + QUAKE_WARN_TICKS)]).toEqual([0, 1, 2]);
    const shaken = (input: Input) => {
      const world = race(2, 1);
      parkRival(world);
      world.tick = start + QUAKE_WARN_TICKS;
      for (let t = 0; t < 30; t++) stepCarry(world, [input, input]);
      return world.shrines[0].tilt;
    };
    expect(shaken({ x: 0, y: 0, dash: false })).toBeGreaterThan(0.1);
    expect(shaken({ x: 0, y: 0, dash: true })).toBe(0);
  });

  it("shakes both shrines when they ram", () => {
    const world = race(1);
    Object.assign(world.shrines[0], { x: -2, y: -20, vx: 8, seg: 1 });
    Object.assign(world.shrines[1], { x: 2, y: -20, vx: -8, seg: 1 });
    const seen: string[] = [];
    for (let t = 0; t < 10; t++) seen.push(...kinds(world, [IDLE]));
    expect(seen).toContain("ram");
    expect(world.shrines[0].tilt).toBeGreaterThan(0);
    expect(world.shrines[1].tilt).toBeGreaterThan(0);
  });
});

describe("forks", () => {
  const course = courseFor(1);
  const fork = course.forks[0];
  const middle = (fork.from + fork.to) / 2;
  /** A lone shrine placed in a fork, `across` from the middle of the street. */
  function inFork(across: number, stage = 1) {
    const world = race(1, stage);
    parkRival(world);
    const y = -middle * 11;
    Object.assign(world.shrines[0], { x: middleAt(courseFor(stage), y) + across, y, seg: Math.floor(middle) });
    return world;
  }

  it("widen the street and put an island down its middle", () => {
    expect(halfAt(course, middle)).toBeGreaterThan(halfAt(course, fork.from - 2) + 2);
    expect(islandAt(course, middle)).toBeGreaterThan(1);
    expect(islandAt(course, fork.from - 0.1)).toBe(0);
    // Each branch is wide enough to carry a shrine down.
    expect(halfAt(course, middle) - islandAt(course, middle)).toBeGreaterThan(SHRINE_R * 2 + 1);
  });

  it("do not let a shrine through the island", () => {
    const world = inFork(3);
    for (let t = 0; t < 60; t++) {
      stepCarry(world, [{ x: -1, y: 0, dash: false }]);
      const across = Math.abs(world.shrines[0].x - middleAt(course, world.shrines[0].y));
      expect(across).toBeGreaterThan(islandAt(course, -world.shrines[0].y / 11) + SHRINE_R - 0.3);
    }
  });

  it("offer a gift box down one branch and a fast strip down the other", () => {
    const box = course.boxes.find((b) => Math.abs(-b.y / 11 - middle) < 0.2)!;
    const boxSide = Math.sign(box.x - middleAt(course, box.y));
    expect(boxSide).toBe(fork.box);
    for (const boost of course.boosts.slice(0, 3)) expect(Math.sign(boost.x - middleAt(course, boost.y))).toBe(-fork.box);

    const run = (side: number) => {
      const world = inFork(side * fork.lane);
      for (let t = 0; t < 12; t++) stepCarry(world, [forward]);
      return -world.shrines[0].vy;
    };
    expect(run(-fork.box)).toBeGreaterThan(run(fork.box) * 1.2);
  });
});

describe("catching up", () => {
  it("is easier in the other shrine's wake", () => {
    const speed = (gap: number) => {
      const world = race(1);
      Object.assign(world.shrines[0], { x: 0, y: -14, seg: 1 });
      Object.assign(world.shrines[1], { x: 0, y: -14 - gap, seg: 1, stun: 9999 });
      for (let t = 0; t < 8; t++) stepCarry(world, [forward]);
      return -world.shrines[0].vy;
    };
    expect(speed(5)).toBeGreaterThan(speed(40) * 1.1);
  });
});

describe("the mountain pass", () => {
  it("has boulders rolling back up the street that throw a shrine back", () => {
    const course = courseFor(2);
    const [now, later] = [rollerAt(course, 0, 100), rollerAt(course, 0, 130)];
    expect(later.y).toBeGreaterThan(now.y);

    const world = race(1, 2);
    parkRival(world);
    world.tick = 100;
    Object.assign(world.shrines[0], { x: now.x, y: now.y + ROLLER_R + SHRINE_R - 0.2, seg: Math.floor(-now.y / 11), vy: -6 });
    const seen = kinds(world, [forward]);
    expect(seen).toContain("knock");
    expect(world.shrines[0].vy).toBeGreaterThan(0);
    expect(world.shrines[0].tilt).toBeGreaterThan(0.2);
  });
});

describe("the oni", () => {
  it("catches a shrine that stands still, which loses the stage", () => {
    const world = race();
    const seen: string[] = [];
    while (!carryOver(world)) seen.push(...kinds(world, [IDLE, IDLE]));
    expect(seen).toContain("caught");
    expect(world.shrines[0].out).toBe(true);
    expect(carryWon(world)).toBe(false);
    expect(mikoshiRules.points(world)).toEqual([0, 0]);
  });

  it("hands us the stage when it catches the rival", () => {
    const world = race();
    world.shrines[1].stun = 9999;
    while (!carryOver(world)) stepCarry(world, world.calls.map((_, i) => botCarry(world, i)));
    expect(world.shrines[1].out).toBe(true);
    expect(carryWon(world)).toBe(true);
    expect(mikoshiRules.points(world)).toEqual([1, 1]);
  });

  it("only ever gains on the street", () => {
    const world = race();
    parkRival(world);
    let last = carryProgress(world).oni;
    for (let t = 0; t < 200 && !carryOver(world); t++) {
      stepCarry(world, [forward, forward]);
      expect(carryProgress(world).oni).toBeGreaterThanOrEqual(last);
      last = carryProgress(world).oni;
    }
  });
});

describe("powers", () => {
  /** Our shrine a little way down a straight stretch, holding a power, with the rival dead ahead. */
  function armed(power: (typeof ITEMS)[number]) {
    const world = race(1);
    const course = courseFor(0);
    Object.assign(world.shrines[0], { x: middleAt(course, -3), y: -3, item: item(power) });
    Object.assign(world.shrines[1], { x: middleAt(course, -9), y: -9, stun: 9999 });
    return world;
  }

  it("come from gift boxes, one at a time", () => {
    const world = race(1);
    parkRival(world);
    const [first, second] = courseFor(0).boxes;
    Object.assign(world.shrines[0], { x: first.x, y: first.y, seg: Math.floor(-first.y / 11) });
    expect(kinds(world, [IDLE])).toContain("box");
    const held = world.shrines[0].item;
    expect(held).toBeGreaterThan(0);
    Object.assign(world.shrines[0], { x: second.x, y: second.y, seg: Math.floor(-second.y / 11), vx: 0, vy: 0 });
    expect(kinds(world, [IDLE])).not.toContain("box");
    expect(world.shrines[0].item).toBe(held);
  });

  it("favour the shrine that is behind with ways to catch up", () => {
    const given = (rivalY: number) =>
      courseFor(0).boxes.map((box) => {
        const world = race(1);
        Object.assign(world.shrines[1], { x: middleAt(courseFor(0), rivalY), y: rivalY, stun: 9999 });
        Object.assign(world.shrines[0], { x: box.x, y: box.y, seg: Math.floor(-box.y / 11) });
        stepCarry(world, [IDLE]);
        return ITEMS[world.shrines[0].item];
      });
    expect(given(-320)).not.toContain("mochi");
    expect(given(5)).not.toContain("salt");
  });

  /** Steps until nothing is in the air, and says what was seen. */
  const land = (world: Carry, seen: string[] = []) => {
    for (let t = 0; t < 60 && world.shots.some((shot) => shot.ttl > 0); t++) seen.push(...stepCarry(world, [IDLE]).map((e) => e.kind));
    return seen;
  };

  it("firework: with no aim it is thrown at the other shrine, tipping it and stopping it short", () => {
    const world = armed("firework");
    const seen = stepCarry(world, [use]).map((e) => e.kind);
    expect(seen).toContain("throw");
    expect(world.shots.filter((shot) => shot.ttl > 0)).toHaveLength(1);
    expect(world.shrines[1].tilt).toBe(0);
    expect(land(world, seen)).toContain("boom");
    expect(world.shrines[1].tilt).toBeGreaterThan(0.5);
    expect(world.shrines[0].item).toBe(0);
  });

  it("firework: lands where it was aimed, so a bad aim or a shrine that has moved on is a miss", () => {
    const wide = armed("firework");
    stepCarry(wide, [{ ...use, ax: 0.6, ay: -0.2 }]);
    const shot = wide.shots.find((s) => s.ttl > 0)!;
    expect(shot.tx - shot.fx).toBeCloseTo(0.6 * THROW_RANGE, 5);
    expect(shot.ty - shot.fy).toBeCloseTo(-0.2 * THROW_RANGE, 5);
    const booms = (world: Carry) => {
      const seen: number[] = [];
      for (let t = 0; t < 60; t++) for (const e of stepCarry(world, [IDLE])) if (e.kind === "boom") seen.push(e.power);
      return seen;
    };
    expect(booms(wide)).toEqual([0]);
    expect(wide.shrines[1].tilt).toBe(0);

    const dodged = armed("firework");
    stepCarry(dodged, [use]);
    dodged.shrines[1].x += BLAST_R + 1;
    expect(booms(dodged)).toEqual([0]);
  });

  it("a longer throw flies longer, and never further than the range", () => {
    const near = armed("firework");
    const far = armed("firework");
    expect(throwFrom(far, 0, 0, -1).ticks).toBeGreaterThan(throwFrom(near, 0, 0, -0.3).ticks);
    const over = throwFrom(far, 0, 1, -1);
    expect(Math.hypot(over.x - far.shrines[0].x, over.y - far.shrines[0].y)).toBeCloseTo(THROW_RANGE, 5);
  });

  it("charm: blocks the next firework", () => {
    const world = armed("firework");
    world.shrines[1].shield = 300;
    const seen = land(world, stepCarry(world, [use]).map((e) => e.kind));
    expect(seen).toContain("block");
    expect(world.shrines[1].tilt).toBe(0);
    expect(world.shrines[1].shield).toBe(0);

    const ours = armed("charm");
    stepCarry(ours, [use]);
    expect(ours.shrines[0].shield).toBeGreaterThan(0);
  });

  it("mochi: lands as a patch where it was aimed and slows the other shrine, not its owner", () => {
    const world = armed("mochi");
    stepCarry(world, [{ ...use, ax: 0, ay: -0.5 }]);
    expect(world.mochi.some((m) => m.ttl > 0)).toBe(false);
    expect(land(world)).toContain("mochi");
    const patch = world.mochi.find((m) => m.ttl > 0)!;
    expect(patch.owner).toBe(0);
    expect(patch.y).toBeCloseTo(-3 - 0.5 * THROW_RANGE, 5);

    const speedOn = (who: number) => {
      const copy = unpackCarry(packCarry(world));
      const other = copy.shrines[1 - who];
      Object.assign(copy.shrines[who], { x: patch.x, y: patch.y, seg: 1, vx: 0, vy: -8, stun: 0 });
      Object.assign(other, { x: middleAt(courseFor(0), -200), y: -200, seg: 18, stun: 9999 });
      stepCarry(copy, [IDLE]);
      return -copy.shrines[who].vy;
    };
    expect(speedOn(1)).toBeLessThan(speedOn(0));
  });

  it("salt: throws the oni back", () => {
    const world = armed("salt");
    const before = carryProgress(world).oni;
    world.oni = -40;
    stepCarry(world, [use]);
    expect(world.oni).toBeGreaterThan(-25);
    expect(before).toBe(0);
  });
});

describe("bots", () => {
  it.each(BOT_LEVELS)("finish every stage as a team at level %s, one way or the other", (level) => {
    for (let stage = 0; stage < ROUNDS; stage++) {
      const world = createCarry(3, stage, "normal");
      while (!carryOver(world)) stepCarry(world, world.calls.map((_, i) => botCarry(world, i, level)));
      expect(world.shrines.some((shrine) => shrine.done || shrine.out)).toBe(true);
    }
  });

  it("win less against a stronger rival, and more as their own level rises", () => {
    expect(wins("normal", "easy")).toBeGreaterThanOrEqual(wins("normal", "hard"));
    expect(wins("easy", "hard")).toBeLessThan(wins("hard", "hard"));
    expect(wins("easy", "normal")).toBeLessThan(wins("normal", "normal"));
  });
});

describe("the wire format", () => {
  it("carries the world exactly", () => {
    const world = createCarry(4, 2, "hard");
    mikoshiRules.drop(world, 2);
    for (let t = 0; t < 400 && !carryOver(world); t++) stepCarry(world, world.calls.map((_, i) => botCarry(world, i, "hard")));
    expect(unpackCarry(packCarry(world))).toEqual(world);
  });
});
