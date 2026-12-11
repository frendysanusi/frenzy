import { ALARM_SECONDS, FINDS, type Hunt, type HuntEvent, REVEAL_EACH, REVEAL_LEAD, SPOT_TICKS, TICK_RATE, huntOver, huntPoints, missed, placeFor, spotRules } from "@frenzy/shared";
import type { Room } from "@colyseus/sdk";
import type { Text } from "../../lib/i18n";
import { GameScreen } from "../GameScreen";
import type { GameKit } from "../kit";
import { playBuzz, playFanfare, playFind, playShow, playStart, playTick, playTimeUp } from "../sfx";
import { type SpotScene, createScene } from "./scene";

const TURN_KEYS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
const SLIDE_KEYS: Record<string, [number, number]> = { KeyA: [1, 0], KeyD: [-1, 0], KeyW: [0, 1], KeyS: [0, -1] };

/**
 * One finger or the mouse turns the view; two fingers pinch to zoom and drag to slide it; the wheel
 * zooms toward the pointer; a tap that does not move picks what is under it.
 */
function controls(area: HTMLElement, scene: SpotScene) {
  const fingers = new Map<number, { x: number; y: number; at: number; moved: boolean }>();
  const keys = new Set<string>();
  let [spread, pick] = [0, 0];
  let middle = { x: 0, y: 0 };
  const pinch = () => {
    const [a, b] = [...fingers.values()];
    return { spread: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  };

  const onDown = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest("button")) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, at: performance.now(), moved: false });
    if (fingers.size !== 2) return;
    // A second finger makes it a pinch, and neither finger is a tap any more.
    ({ spread, ...middle } = pinch());
    for (const finger of fingers.values()) finger.moved = true;
  };
  const onMove = (e: PointerEvent) => {
    const finger = fingers.get(e.pointerId);
    if (!finger) return;
    const [dx, dy] = [e.clientX - finger.x, e.clientY - finger.y];
    if (!finger.moved && Math.hypot(dx, dy) < 8) return;
    [finger.x, finger.y, finger.moved] = [e.clientX, e.clientY, true];
    if (fingers.size === 1) return scene.orbit(dx * 0.007, dy * 0.005);
    if (fingers.size !== 2) return;
    const now = pinch();
    const box = area.getBoundingClientRect();
    scene.zoom(spread / Math.max(now.spread, 1), now.x - box.left, now.y - box.top);
    scene.pan(now.x - middle.x, now.y - middle.y);
    ({ spread, ...middle } = now);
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
    const box = area.getBoundingClientRect();
    // A busy browser hands over several steps of the wheel as one, so a big step is let through; the view's own glide keeps it smooth.
    scene.zoom(Math.exp(Math.max(-600, Math.min(600, e.deltaY)) * 0.0022), e.clientX - box.left, e.clientY - box.top);
  };
  const onKey = (e: KeyboardEvent) => {
    if (!(e.code in TURN_KEYS) && !(e.code in SLIDE_KEYS) && e.code !== "Equal" && e.code !== "Minus") return;
    e.preventDefault();
    if (e.type === "keydown") keys.add(e.code);
    else keys.delete(e.code);
  };
  const onBlur = () => {
    keys.clear();
    fingers.clear();
  };

  area.addEventListener("pointerdown", onDown);
  addEventListener("pointermove", onMove);
  addEventListener("pointerup", onUp);
  addEventListener("pointercancel", onUp);
  area.addEventListener("wheel", onWheel, { passive: false });
  addEventListener("keydown", onKey);
  addEventListener("keyup", onKey);
  addEventListener("blur", onBlur);

  return {
    read() {
      for (const key of keys) {
        if (key in TURN_KEYS) scene.orbit(TURN_KEYS[key][0] * 0.05, TURN_KEYS[key][1] * 0.03);
        else if (key in SLIDE_KEYS) scene.pan(SLIDE_KEYS[key][0] * 14, SLIDE_KEYS[key][1] * 14);
        else scene.zoom(key === "Equal" ? 0.96 : 1.04);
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
      removeEventListener("blur", onBlur);
    },
  };
}

/** Whole seconds left on the stage's clock. */
const secondsLeft = (world: Hunt) => Math.ceil((SPOT_TICKS - world.tick) / TICK_RATE);

const kit: GameKit<Hunt, HuntEvent> = {
  id: "spot",
  rules: spotRules,
  coop: false,
  createScene,
  controls: (area, scene) => controls(area, scene as SpotScene),
  // A find is one moment for everybody; a miss is its own for whoever made it.
  eventKey: (event) => (event.kind === "found" ? 1000 + event.thing : 2000 + event.seat * 300 + event.thing),
  // Finds are heard by everyone; whose it was is told apart in `watch`, which knows this phone's seat.
  hear() {},
  watch() {
    // This game is played by ear instead of to music: every sound comes from the stage changing.
    let before: { stage: number; tick: number; found: number[]; frozen: boolean; second: number; over: boolean } | null = null;
    let [overAt, shown] = [0, 0];
    return (world, me, sound) => {
      const now = { stage: world.stage, tick: world.tick, found: [...world.found], frozen: (world.frozen[me] ?? 0) > 0, second: secondsLeft(world), over: huntOver(world) };
      const was = before?.stage === now.stage && before.tick <= now.tick ? before : null;
      before = now;
      if (!sound) return;
      if (!was) return void (now.tick < TICK_RATE && playStart());
      const { differences } = placeFor(world.stage, world.seed);
      now.found.forEach((seat, i) => seat >= 0 && was.found[i] < 0 && playFind(differences[i].points, seat === me));
      if (now.frozen && !was.frozen) playBuzz();
      // The clock is heard in its last seconds: a tick each second, doubled in the last five.
      if (!now.over && now.second !== was.second && now.second <= ALARM_SECONDS) playTick(now.second, now.second <= 5);
      if (now.over && !was.over) {
        [overAt, shown] = [performance.now(), 0];
        if (missed(world).length) playTimeUp();
        else playFanfare();
      }
      // Each missed difference is heard as the view reaches it.
      const due = Math.floor(((performance.now() - overAt) / 1000 - REVEAL_LEAD) / REVEAL_EACH) + 1;
      if (now.over && shown < Math.min(due, missed(world).length)) {
        shown++;
        playShow();
      }
    };
  },
  hud(world, me, t) {
    const found = world.found.filter((seat) => seat >= 0).length;
    const wait = world.frozen[me] ?? 0;
    const left = secondsLeft(world);
    const over = huntOver(world);
    return {
      out: [],
      live: huntPoints(world),
      ready: false,
      alarm: !over && left <= ALARM_SECONDS ? left : undefined,
      note: over ? (found < FINDS ? t.spot.missed(FINDS - found) : undefined) : wait > 0 ? t.spot.wrong(Math.ceil(wait / TICK_RATE)) : left <= ALARM_SECONDS && left > ALARM_SECONDS - 3 ? t.spot.hurry : undefined,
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
