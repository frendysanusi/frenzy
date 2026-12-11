import type { MatchRules } from "./match.ts";
import { MIKOSHI, mikoshiRules } from "./mikoshi.ts";
import { OSHIKURA, oshikuraRules } from "./oshikura.ts";
import { SPOT, spotRules } from "./spot.ts";

/** The rules of every game that can be played, by its id in the catalogue. */
// `any`: each game has its own world and events, which only that game's own code looks inside.
export const MATCH_RULES: Record<string, MatchRules<any, any>> = {
  [OSHIKURA]: oshikuraRules,
  [MIKOSHI]: mikoshiRules,
  [SPOT]: spotRules,
};
