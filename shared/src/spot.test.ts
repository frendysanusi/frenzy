import { describe, expect, it } from "vitest";
import { GAMES, botChoices } from "./games.ts";
import { IDLE, TICK_RATE } from "./match.ts";
import { MATCH_RULES } from "./rules.ts";
import { FINDS, FREEZE_TICKS, ISLAND_R, SHAPES, SPOT, SPOT_STAGES, SPOT_TICKS, createHunt, huntOver, huntPoints, packHunt, placeFor, spotRules, stepHunt, tapInput, unpackHunt } from "./spot.ts";

const stages = Array.from({ length: SPOT_STAGES }, (_, stage) => stage);
/** A thing in the place that is not one of its differences. */
const plain = (stage: number, seed: number) => {
  const place = placeFor(stage, seed);
  return place.things.findIndex((_, i) => !place.differences.some((d) => d.thing === i));
};

describe("a place", () => {
  it.each(stages)("stage %i has ten differences, each on its own thing", (stage) => {
    for (const seed of [1, 2, 99]) {
      const { things, differences } = placeFor(stage, seed);
      expect(differences).toHaveLength(FINDS);
      expect(new Set(differences.map((d) => d.thing)).size).toBe(FINDS);
      for (const d of differences) {
        expect(things[d.thing]).toBeDefined();
        if (d.kind === "turn") expect(SHAPES[things[d.thing].shape].turns).toBe(true);
      }
    }
  });

  it.each(stages)("stage %i keeps its things on the island and apart", (stage) => {
    const { things } = placeFor(stage, 7);
    expect(things.length).toBeGreaterThan(25);
    things.forEach((a, i) => {
      expect(Math.hypot(a.x, a.y) + SHAPES[a.shape].r).toBeLessThan(ISLAND_R);
      for (const b of things.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(SHAPES[a.shape].r + SHAPES[b.shape].r);
    });
  });

  it("is the same for the same seed and different for another", () => {
    expect(placeFor(2, 5)).toEqual(placeFor(2, 5));
    const picks = (seed: number) => placeFor(2, seed).differences.map((d) => d.thing).join();
    expect(picks(5)).not.toBe(picks(6));
  });

  it("is fuller and harder stage by stage: more things, and differences worth more", () => {
    const worth = (stage: number) => [1, 2, 3, 4, 5, 6].reduce((sum, seed) => sum + placeFor(stage, seed).differences.reduce((s, d) => s + d.points, 0), 0);
    expect(placeFor(4, 1).things.length).toBeGreaterThan(placeFor(0, 1).things.length);
    expect(worth(4)).toBeGreaterThan(worth(2));
    expect(worth(2)).toBeGreaterThan(worth(0));
  });

  it("values a difference by how hard it is: small things and subtle changes are worth more", () => {
    for (const stage of stages) {
      for (const d of placeFor(stage, 3).differences) {
        const small = SHAPES[placeFor(stage, 3).things[d.thing].shape].small ? 2 : 0;
        expect(d.points).toBe({ gone: 1, color: 2, size: 3, turn: 3 }[d.kind] + small);
      }
    }
  });
});

describe("a tap", () => {
  it("on a difference scores for the first to tap it, and only once", () => {
    const world = createHunt(2, 0, 11);
    const [first] = placeFor(0, 11).differences;
    expect(stepHunt(world, [IDLE, tapInput(first.thing)])).toEqual([{ kind: "found", seat: 1, thing: first.thing, points: first.points }]);
    expect(world.found[0]).toBe(1);
    // The other player is too late, and is not punished for it.
    expect(stepHunt(world, [tapInput(first.thing), IDLE])).toEqual([]);
    expect(world.frozen).toEqual([0, 0]);
    expect(huntPoints(world)).toEqual([0, first.points]);
  });

  it("by two players in the same tick goes to one of them", () => {
    const world = createHunt(2, 0, 11);
    const { thing } = placeFor(0, 11).differences[3];
    expect(stepHunt(world, [tapInput(thing), tapInput(thing)])).toHaveLength(1);
    expect(huntPoints(world).filter((points) => points > 0)).toHaveLength(1);
  });

  it("on anything else stops that player's taps for two seconds", () => {
    const world = createHunt(2, 1, 4);
    const [first] = placeFor(1, 4).differences;
    expect(stepHunt(world, [tapInput(plain(1, 4)), IDLE]).map((e) => e.kind)).toEqual(["miss"]);
    expect(world.frozen[0]).toBe(FREEZE_TICKS);
    expect(stepHunt(world, [tapInput(first.thing), IDLE])).toEqual([]);
    expect(world.found[0]).toBe(-1);
    for (let t = 0; t < FREEZE_TICKS; t++) stepHunt(world, [IDLE, IDLE]);
    expect(stepHunt(world, [tapInput(first.thing), IDLE]).map((e) => e.kind)).toEqual(["found"]);
  });

  it("that is not a tap changes nothing", () => {
    const world = createHunt(1, 0, 2);
    expect(stepHunt(world, [IDLE])).toEqual([]);
    expect(stepHunt(world, [{ ...IDLE, pick: 250 }]).map((e) => e.kind)).toEqual(["miss"]);
  });
});

describe("a stage", () => {
  it("ends when all ten are found, with the points shared out by who found what", () => {
    const world = createHunt(3, 2, 8);
    const { differences } = placeFor(2, 8);
    differences.forEach((d, i) => stepHunt(world, [0, 1, 2].map((seat) => (seat === i % 3 ? tapInput(d.thing) : IDLE))));
    expect(huntOver(world)).toBe(true);
    const points = huntPoints(world);
    expect(points.reduce((a, b) => a + b)).toBe(differences.reduce((sum, d) => sum + d.points, 0));
    expect(points[0]).toBe(differences.filter((_, i) => i % 3 === 0).reduce((sum, d) => sum + d.points, 0));
    expect(stepHunt(world, [IDLE, IDLE, IDLE])).toEqual([]);
  });

  it("ends when the clock runs out", () => {
    const world = createHunt(1, 0, 1);
    world.tick = SPOT_TICKS - 1;
    expect(huntOver(world)).toBe(false);
    stepHunt(world, [IDLE]);
    expect(huntOver(world)).toBe(true);
    expect(SPOT_TICKS).toBe(90 * TICK_RATE);
  });

  it("is made with a new seed each time", () => {
    const seeds = new Set(Array.from({ length: 6 }, () => spotRules.create(2, 0, "normal").seed));
    expect(seeds.size).toBeGreaterThan(1);
  });
});

describe("the game", () => {
  it("has five stages, is in the catalogue, and seats no bots", () => {
    expect(spotRules.rounds).toBe(5);
    expect(MATCH_RULES[SPOT]).toBe(spotRules);
    const game = GAMES.find((g) => g.id === SPOT)!;
    for (let players = 1; players <= 5; players++) expect(botChoices(game, players)).toEqual([0]);
    expect(spotRules.bot(createHunt(2, 0, 1), 0, "hard")).toEqual(IDLE);
  });

  it("carries the world exactly", () => {
    const world = createHunt(4, 3, 123456789);
    stepHunt(world, [tapInput(placeFor(3, 123456789).differences[2].thing), tapInput(plain(3, 123456789)), IDLE, IDLE]);
    expect(unpackHunt(packHunt(world))).toEqual(world);
  });
});
