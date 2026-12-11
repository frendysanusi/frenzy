import { describe, expect, it } from "vitest";
import { GAMES, botChoices } from "./games.ts";
import { IDLE, ROUND_END_TICKS, TICK_RATE, packInput, unpackInput } from "./match.ts";
import { MATCH_RULES } from "./rules.ts";
import { FINDS, FREEZE_TICKS, ISLAND_R, REVEAL_EACH, SHAPES, SPOT, SPOT_STAGES, SPOT_TICKS, createHunt, heightOf, huntEndTicks, huntOver, huntPoints, missed, packHunt, placeFor, spotRules, stepHunt, tapInput, unpackHunt } from "./spot.ts";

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

  it.each(stages)("stage %i is a crowded city: well over a hundred things, on the island, most of them small", (stage) => {
    const { things, blocks } = placeFor(stage, 7);
    expect(things.length).toBeGreaterThan(150);
    expect(blocks.length).toBe(21);
    for (const thing of things) expect(Math.hypot(thing.x, thing.y) + SHAPES[thing.shape].r).toBeLessThan(ISLAND_R);
    expect(things.filter((thing) => SHAPES[thing.shape].small).length).toBeGreaterThan(things.length / 2);
  });

  it.each(stages)("stage %i hides nothing small inside a building", (stage) => {
    const { things } = placeFor(stage, 11);
    const buildings = things.filter((thing) => SHAPES[thing.shape].fixed && thing.h < 0.2 && SHAPES[thing.shape].r > 1.3);
    for (const thing of things.filter((t) => t.shape === "person" || t.shape === "pot" || t.shape === "crate")) {
      if (thing.h > 0.2 || thing.h === 0) continue;
      for (const b of buildings) expect(Math.hypot(thing.x - b.x, thing.y - b.y)).toBeGreaterThan(SHAPES[b.shape].r * 0.9);
    }
  });

  it("stands things on roofs, at the height of the building under them", () => {
    const { things } = placeFor(2, 7);
    const towers = things.filter((thing) => thing.shape === "tower");
    expect(towers.length).toBeGreaterThan(3);
    const [tower] = towers;
    expect(heightOf(tower)).toBeCloseTo(SHAPES.tower.tall * tower.floors);
    expect(things.some((thing) => thing.h > 1 && Math.hypot(thing.x - tower.x, thing.y - tower.y) < 1.2 && thing.h === tower.h + heightOf(tower))).toBe(true);
  });

  it("is the same for the same seed and different for another", () => {
    expect(placeFor(2, 5)).toEqual(placeFor(2, 5));
    const picks = (seed: number) => placeFor(2, seed).differences.map((d) => d.thing).join();
    expect(picks(5)).not.toBe(picks(6));
  });

  it("is harder stage by stage: more differences on small things, and more of them slight", () => {
    const seeds = [1, 2, 3, 4, 5, 6, 7, 8];
    const share = (stage: number, of: (place: ReturnType<typeof placeFor>, d: ReturnType<typeof placeFor>["differences"][number]) => boolean) =>
      seeds.reduce((sum, seed) => sum + placeFor(stage, seed).differences.filter((d) => of(placeFor(stage, seed), d)).length, 0);
    const small = (stage: number) => share(stage, (place, d) => SHAPES[place.things[d.thing].shape].small);
    const slight = (stage: number) => share(stage, (_, d) => d.subtle);
    expect(small(4)).toBeGreaterThan(small(0));
    expect(slight(4)).toBeGreaterThan(slight(2));
    expect(slight(2)).toBeGreaterThan(slight(0));
  });

  it("values a difference by how hard it is, and never moves a building aside", () => {
    for (const stage of stages) {
      const place = placeFor(stage, 3);
      for (const d of place.differences) {
        const shape = SHAPES[place.things[d.thing].shape];
        expect(d.points).toBe({ gone: 1, color: 2, size: 3, turn: 3, move: 3 }[d.kind] + (shape.small ? 2 : 0));
        if (d.kind === "move") {
          expect(shape.fixed).toBe(false);
          expect(Math.abs(d.dx) + Math.abs(d.dy)).toBe(1);
        }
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
  });

  it("reaches the server whichever thing it was on: every thing's number survives the wire", () => {
    for (const stage of stages) {
      const last = placeFor(stage, 9).things.length - 1;
      expect(unpackInput(packInput(tapInput(last))).pick).toBe(last + 1);
    }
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

  it("shows what nobody found before its result: longer the more were missed, and no wait when none were", () => {
    const world = createHunt(1, 0, 1);
    expect(missed(world)).toHaveLength(FINDS);
    const all = huntEndTicks(world);
    const { differences } = placeFor(0, 1);
    for (const d of differences.slice(0, 4)) stepHunt(world, [tapInput(d.thing)]);
    expect(missed(world)).toEqual([4, 5, 6, 7, 8, 9]);
    expect(all - huntEndTicks(world)).toBe(4 * REVEAL_EACH * TICK_RATE);
    for (const d of differences.slice(4)) stepHunt(world, [tapInput(d.thing)]);
    expect(huntEndTicks(world)).toBe(ROUND_END_TICKS);
    expect(spotRules.endTicks).toBe(huntEndTicks);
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
