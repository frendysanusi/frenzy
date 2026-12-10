import { type Hit, type World, oshikuraRules } from "@frenzy/shared";
import type { Room } from "@colyseus/sdk";
import type { Text } from "../../lib/i18n";
import { GameScreen } from "../GameScreen";
import type { GameKit } from "../kit";
import { playBump, playFall } from "../sfx";
import { createScene } from "./scene";

const kit: GameKit<World, Hit> = {
  id: "oshikura",
  rules: oshikuraRules,
  coop: false,
  music: "/audio/oshikura.m4a",
  createScene,
  eventKey: (hit) => hit.a * 8 + hit.b,
  hear: (hit) => playBump(Math.min(hit.power / 12, 1)),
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
      ready: !!own?.alive && own.dash === 0,
      note: own && !own.alive ? t.osh.fell : undefined,
    };
  },
  text: (t) => ({ scene: t.osh.scene, action: t.osh.dash, hintTouch: t.osh.hintTouch, hintKeys: t.osh.hintKeys }),
};

export default function Oshikura(props: { room: Room; me: string; t: Text }) {
  return <GameScreen kit={kit} {...props} />;
}
