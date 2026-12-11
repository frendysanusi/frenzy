import { type Carry, type CarryEvent, ITEMS, ROUNDS, carryProgress, courseFor, mikoshiRules, quakeAt } from "@frenzy/shared";
import type { Room } from "@colyseus/sdk";
import type { Text } from "../../lib/i18n";
import { GameScreen } from "../GameScreen";
import type { GameKit } from "../kit";
import { playBoom, playBump, playChime, playFall, playFanfare, playHeave, playRing, playRumble, playWhoosh } from "../sfx";
import { createScene } from "./scene";

const KINDS: CarryEvent["kind"][] = ["knock", "ram", "heave", "drop", "gate", "box", "throw", "boom", "block", "mochi", "charm", "salt", "rumble", "quake", "caught"];

const kit: GameKit<Carry, CarryEvent> = {
  id: "mikoshi",
  rules: mikoshiRules,
  coop: true,
  music: "/audio/mikoshi.mp3",
  createScene,
  // The same kind of thing can happen to both shrines at once, and every box is its own moment.
  eventKey: (event) => KINDS.indexOf(event.kind) * 1000 + event.who * 100 + (event.kind === "box" ? event.power : 0),
  hear(event) {
    const ours = event.who === 0;
    if (event.kind === "knock" || event.kind === "ram") playBump(Math.min(event.power / 10, 1));
    else if (event.kind === "heave") ours && playHeave();
    else if (event.kind === "drop") playFall(ours);
    else if (event.kind === "gate") ours ? playFanfare() : playRumble();
    else if (event.kind === "box") ours && playChime();
    else if (event.kind === "throw") playWhoosh();
    else if (event.kind === "boom") playBoom();
    else if (event.kind === "block" || event.kind === "charm" || event.kind === "salt") playRing();
    else if (event.kind === "caught") ours ? playFall(true) : playFanfare();
    else if (event.kind === "rumble") playRumble();
  },
  hud(world, me, t) {
    const ours = world.shrines[0];
    const calling = world.calls[me] > 0;
    const others = world.calls.some((call, i) => i !== me && call > 0);
    const incoming = world.shots.some((shot) => shot.ttl > 0 && shot.owner === 1 && ITEMS[shot.item] === "firework");
    const item = ITEMS[ours.item];
    // The most urgent thing first.
    const note =
      ours.stun > 0 ? t.mik.dropped
      : incoming ? t.mik.incoming
      : quakeAt(courseFor(world.stage), world.tick) ? t.mik.rumble
      : world.oni - ours.y < 9 ? t.mik.oniNear
      : ours.rest === 0 && others && !calling && me >= 0 ? t.mik.join
      : undefined;
    const race = carryProgress(world);
    return {
      out: world.gone,
      ready: ours.stun === 0 && ours.rest === 0 && !calling,
      note,
      meter: ours.tilt,
      item: item === "none" ? undefined : t.mik.items[item],
      pull: item === "firework" || item === "mochi" ? t.mik.pull : undefined,
      race: { us: race.us, rival: race.rival, chaser: race.oni },
    };
  },
  text: (t) => ({ scene: t.mik.scene, action: t.mik.call, hintTouch: t.mik.hintTouch, hintKeys: t.mik.hintKeys, meter: t.mik.tilt }),
  place: (round, t) => t.mik.places[round] ?? "",
  verdict: (points, final, t) => (final ? t.mik.final(points, ROUNDS - points) : points ? t.mik.won : t.mik.lost),
};

export default function Mikoshi(props: { room: Room; me: string; t: Text }) {
  return <GameScreen kit={kit} {...props} />;
}
