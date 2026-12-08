import { type Carry, type CarryEvent, courseFor, mikoshiRules, mikoshiStars, offeringsTaken } from "@frenzy/shared";
import type { Room } from "@colyseus/sdk";
import type { Text } from "../../lib/i18n";
import { GameScreen } from "../GameScreen";
import type { GameKit } from "../kit";
import { playBump, playChime, playFall, playFanfare, playHeave } from "../sfx";
import { createScene } from "./scene";

const KINDS: CarryEvent["kind"][] = ["knock", "take", "heave", "drop", "gate"];

const kit: GameKit<Carry, CarryEvent> = {
  rules: mikoshiRules,
  coop: true,
  music: "/audio/mikoshi.mp3",
  createScene,
  // Each offering is its own moment; every other kind happens one at a time.
  eventKey: (event) => KINDS.indexOf(event.kind) * 100 + (event.kind === "take" ? event.power : 0),
  hear(event) {
    if (event.kind === "knock") playBump(Math.min(event.power / 10, 1));
    else if (event.kind === "take") playChime();
    else if (event.kind === "heave") playHeave();
    else if (event.kind === "drop") playFall(true);
    else playFanfare();
  },
  hud(world, me, t) {
    const others = world.calls.some((call, i) => i !== me && call > 0);
    const mine = world.calls[me] > 0;
    return {
      out: world.gone,
      ready: !world.done && world.stun === 0 && world.rest === 0 && !mine,
      note: world.stun > 0 ? t.mik.dropped : world.rest === 0 && others && !mine && me >= 0 ? t.mik.join : undefined,
      meter: world.tilt,
      tally: `${offeringsTaken(world)}/${courseFor(world.stage).offerings.length}`,
    };
  },
  text: (t) => ({ scene: t.mik.scene, action: t.mik.call, hintTouch: t.mik.hintTouch, hintKeys: t.mik.hintKeys, meter: t.mik.tilt }),
  stars: mikoshiStars,
};

export default function Mikoshi(props: { room: Room; me: string; t: Text }) {
  return <GameScreen kit={kit} {...props} />;
}
