import { GUARD_MAX, type Hit, type World, oshikuraRules } from "@frenzy/shared";
import type { Room } from "@colyseus/sdk";
import type { Text } from "../../lib/i18n";
import { GameScreen } from "../GameScreen";
import type { GameKit } from "../kit";
import { playBump, playChime, playFall, playRing, playWhoosh } from "../sfx";
import { createScene } from "./scene";

const KINDS: Hit["kind"][] = ["bump", "parry", "launch", "bumper"];

const kit: GameKit<World, Hit> = {
  id: "oshikura",
  rules: oshikuraRules,
  coop: false,
  holdUse: true,
  music: "/audio/oshikura.m4a",
  createScene,
  eventKey: (hit) => KINDS.indexOf(hit.kind) * 100 + hit.a * 8 + hit.b + 1,
  hear(hit) {
    if (hit.kind === "launch") playWhoosh();
    else {
      playBump(Math.min(hit.power / 12, 1));
      if (hit.kind === "parry") playRing();
      if (hit.kind === "bumper") playChime();
    }
  },
  watch() {
    /** Who was standing on the last frame, to notice the moment someone falls. */
    const standing: boolean[] = [];
    return (world, me, sound) =>
      world.bodies.forEach((body, i) => {
        // `out` is 0 for a seat whose player left before the round; that is not a fall.
        if (standing[i] && !body.alive && body.out > 0 && sound) playFall(i === me);
        standing[i] = body.alive;
      });
  },
  hud(world, me, t) {
    const own = world.bodies[me];
    return {
      out: world.bodies.map((body) => !body.alive),
      ready: !!own?.alive && own.dash === 0 && own.reel === 0,
      note: !own ? undefined : !own.alive ? t.osh.fell : own.reel > 0 ? t.osh.reeling : undefined,
      meter: own?.alive ? own.guard / GUARD_MAX : undefined,
      item: own?.alive ? t.osh.guard : undefined,
    };
  },
  text: (t) => ({ scene: t.osh.scene, action: t.osh.dash, hintTouch: t.osh.hintTouch, hintKeys: t.osh.hintKeys, meter: t.osh.stamina, go: t.osh.go }),
  place: (round, t) => t.osh.places[round] ?? "",
};

export default function Oshikura(props: { room: Room; me: string; t: Text }) {
  return <GameScreen kit={kit} {...props} />;
}
