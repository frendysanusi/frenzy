import { FINDS, type Hunt, type HuntEvent, TICK_RATE, huntPoints, spotRules } from "@frenzy/shared";
import type { Room } from "@colyseus/sdk";
import type { Text } from "../../lib/i18n";
import { GameScreen } from "../GameScreen";
import type { GameKit } from "../kit";
import { playBump, playChime, playFall, playRing } from "../sfx";
import { type SpotScene, createScene } from "./scene";

const TURN_KEYS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };

/** Drag turns the view, two fingers or the wheel zoom it, and a tap that does not move picks what is under it. */
function controls(area: HTMLElement, scene: SpotScene) {
  const fingers = new Map<number, { x: number; y: number; at: number; moved: boolean }>();
  const keys = new Set<string>();
  let [spread, pick] = [0, 0];
  const apart = () => {
    const [a, b] = [...fingers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };

  const onDown = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest("button")) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, at: performance.now(), moved: false });
    if (fingers.size < 2) return;
    // A second finger makes it a pinch, and neither finger is a tap any more.
    spread = apart();
    for (const finger of fingers.values()) finger.moved = true;
  };
  const onMove = (e: PointerEvent) => {
    const finger = fingers.get(e.pointerId);
    if (!finger) return;
    const [dx, dy] = [e.clientX - finger.x, e.clientY - finger.y];
    if (!finger.moved && Math.hypot(dx, dy) < 8) return;
    [finger.x, finger.y, finger.moved] = [e.clientX, e.clientY, true];
    if (fingers.size === 1) return scene.orbit(dx * 0.008, dy * 0.006);
    const now = apart();
    scene.zoom(spread / Math.max(now, 1));
    spread = now;
  };
  const onUp = (e: PointerEvent) => {
    const finger = fingers.get(e.pointerId);
    fingers.delete(e.pointerId);
    if (!finger || finger.moved || e.type === "pointercancel" || performance.now() - finger.at > 450) return;
    const box = area.getBoundingClientRect();
    pick = scene.pick(e.clientX - box.left, e.clientY - box.top) + 1;
  };
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    scene.zoom(Math.exp(e.deltaY * 0.0012));
  };
  const onKey = (e: KeyboardEvent) => {
    if (!(e.code in TURN_KEYS) && e.code !== "Equal" && e.code !== "Minus") return;
    e.preventDefault();
    if (e.type === "keydown") keys.add(e.code);
    else keys.delete(e.code);
  };

  area.addEventListener("pointerdown", onDown);
  addEventListener("pointermove", onMove);
  addEventListener("pointerup", onUp);
  addEventListener("pointercancel", onUp);
  area.addEventListener("wheel", onWheel, { passive: false });
  addEventListener("keydown", onKey);
  addEventListener("keyup", onKey);

  return {
    read() {
      for (const key of keys) {
        if (key in TURN_KEYS) scene.orbit(TURN_KEYS[key][0] * 0.05, TURN_KEYS[key][1] * 0.03);
        else scene.zoom(key === "Equal" ? 0.97 : 1.03);
      }
      const tapped = pick;
      pick = 0;
      return { pick: tapped };
    },
    dispose() {
      area.removeEventListener("pointerdown", onDown);
      removeEventListener("pointermove", onMove);
      removeEventListener("pointerup", onUp);
      removeEventListener("pointercancel", onUp);
      area.removeEventListener("wheel", onWheel);
      removeEventListener("keydown", onKey);
      removeEventListener("keyup", onKey);
    },
  };
}

const kit: GameKit<Hunt, HuntEvent> = {
  id: "spot",
  rules: spotRules,
  coop: false,
  music: "/audio/mikoshi.mp3",
  createScene,
  controls: (area, scene) => controls(area, scene as SpotScene),
  // A find is one moment for everybody; a miss is its own for whoever made it.
  eventKey: (event) => (event.kind === "found" ? 1000 + event.thing : 2000 + event.seat * 300 + event.thing),
  hear(event) {
    if (event.kind === "found") {
      playChime();
      if (event.points >= 4) playRing();
    } else playBump(0.35);
  },
  watch() {
    /** Whether this phone was frozen on the last frame, to notice the moment a wrong tap lands. */
    let frozen = false;
    return (world, me, sound) => {
      const now = (world.frozen[me] ?? 0) > 0;
      if (now && !frozen && sound) playFall(false);
      frozen = now;
    };
  },
  hud(world, me, t) {
    const found = world.found.filter((seat) => seat >= 0).length;
    const wait = world.frozen[me] ?? 0;
    return {
      out: [],
      live: huntPoints(world),
      ready: false,
      note: wait > 0 ? t.spot.wrong(Math.ceil(wait / TICK_RATE)) : undefined,
      meter: found / FINDS,
      meterLabel: t.spot.found(found, FINDS),
    };
  },
  text: (t) => ({ scene: t.spot.scene, action: "", hintTouch: t.spot.hintTouch, hintKeys: t.spot.hintKeys, meter: t.spot.found(0, FINDS) }),
  place: (round, t) => t.spot.places[round] ?? "",
};

export default function Spot(props: { room: Room; me: string; t: Text }) {
  return <GameScreen kit={kit} {...props} />;
}
