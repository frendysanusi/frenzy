import { describe, expect, it } from "vitest";
import { type Game, ROOM_MAX, botsNeeded, canStart, fitsGroup } from "./games.ts";

const game = (over: Partial<Game>): Game => ({
  id: "test",
  name: { id: "Tes", en: "Test" },
  minPlayers: 2,
  maxPlayers: 5,
  minutes: 4,
  icon: "🎲",
  shape: "arch",
  accent: "#fff",
  accent2: "#000",
  status: "ready",
  url: "/games/test",
  blurb: { id: "", en: "" },
  ...over,
});

const freeForAll = game({ minPlayers: 2, maxPlayers: 5 });
const pairs = game({ minPlayers: 2, maxPlayers: 4, teamSize: 2 });
const sizes = Array.from({ length: ROOM_MAX }, (_, i) => i + 1);

describe("botsNeeded", () => {
  it("fills up to the minimum, so one person can play alone", () => {
    expect(sizes.map((n) => botsNeeded(freeForAll, n))).toEqual([1, 0, 0, 0, 0]);
  });

  it("completes every team", () => {
    expect(sizes.map((n) => botsNeeded(pairs, n))).toEqual([1, 0, 1, 0, 1]);
  });
});

describe("fitsGroup", () => {
  it("lets every group size play a game for up to five", () => {
    expect(sizes.every((n) => fitsGroup(freeForAll, n))).toBe(true);
  });

  // The PRD's example: pairs with a maximum of 4.
  it("refuses five in a pairs game for four, since completing the pairs needs six seats", () => {
    expect(sizes.map((n) => fitsGroup(pairs, n))).toEqual([true, true, true, true, false]);
  });

  it("never seats more than the game's maximum", () => {
    for (const g of [freeForAll, pairs])
      for (const n of sizes) if (fitsGroup(g, n)) expect(n + botsNeeded(g, n)).toBeLessThanOrEqual(g.maxPlayers);
  });
});

describe("canStart", () => {
  it("starts a built game the group fits", () => {
    expect(canStart(pairs, 3)).toBe(true);
  });

  it("does not start a game that is not built yet", () => {
    expect(canStart(game({ status: "soon" }), 2)).toBe(false);
    expect(canStart(game({ url: undefined }), 2)).toBe(false);
  });

  it("does not start a game the group is too big for", () => {
    expect(canStart(pairs, 5)).toBe(false);
  });
});
