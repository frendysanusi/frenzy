import { BUMP_MIN, type Hit, type Input, type OshikuraInfo, type OshikuraSnap, type Phase, ROUNDS, TICK_RATE } from "@frenzy/shared";
import type { Room } from "@colyseus/sdk";
import { useEffect, useRef, useState } from "react";
import type { Text } from "../../lib/i18n";
import { useStored } from "../../lib/storage";
import { SEAT_COLORS, createScene } from "./scene";
import { playBump, playFall, unlockSound } from "./sfx";
import { Prediction } from "./sim";

interface Props {
  room: Room;
  /** This phone's id in the room. */
  me: string;
  t: Text;
}

const TICK = 1 / TICK_RATE;
/** How far the thumb travels, in pixels, for full steering. */
const STICK_REACH = 56;
const KEYS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  KeyA: [-1, 0],
  KeyD: [1, 0],
  KeyW: [0, -1],
  KeyS: [0, 1],
};

export default function Oshikura({ room, me, t }: Props) {
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stick = useRef<HTMLSpanElement>(null);
  const tags = useRef<(HTMLSpanElement | null)[]>([]);
  const delay = useRef(0);
  const dashNow = useRef(false);

  const [sound, setSound] = useStored("sound", true);
  const soundOn = useRef(sound);
  soundOn.current = sound;
  const [info, setInfo] = useState<OshikuraInfo | null>(null);
  const [hud, setHud] = useState({ phase: "countdown" as Phase, seconds: 3, alive: [] as boolean[], canDash: true, delay: 0 });
  const seats = info?.seats ?? [];
  const mine = seats.findIndex((s) => s.id === me);

  useEffect(() => {
    const stop = [
      room.onMessage("game", setInfo),
      room.onMessage("pong", (sent: number) => (delay.current = Math.round(performance.now() - sent))),
    ];
    room.send("sync");
    room.send("ping", performance.now());
    const pinger = setInterval(() => room.send("ping", performance.now()), 2000);
    return () => {
      stop.forEach((off) => off());
      clearInterval(pinger);
    };
  }, [room]);

  // Music loops for the whole match. Browsers only let it start after a tap or key press,
  // which a player who did not press Start has not made yet, so it also waits for one.
  useEffect(() => {
    if (!sound) return;
    const music = new Audio("/audio/oshikura.m4a");
    music.loop = true;
    music.volume = 0.45;
    const play = () => {
      unlockSound();
      void music.play().catch(() => {});
    };
    const quiet = () => (document.hidden ? music.pause() : play());
    play();
    addEventListener("pointerdown", play);
    addEventListener("keydown", play);
    document.addEventListener("visibilitychange", quiet);
    return () => {
      music.pause();
      removeEventListener("pointerdown", play);
      removeEventListener("keydown", play);
      document.removeEventListener("visibilitychange", quiet);
    };
  }, [sound]);

  useEffect(() => {
    const [area, view] = [stage.current, canvas.current];
    if (!seats.length || !area || !view) return;
    const scene = createScene(view, seats.length, matchMedia("(prefers-reduced-motion: reduce)").matches);
    const sim = new Prediction(mine);
    const stopSnaps = room.onMessage("snap", (snap: OshikuraSnap) => sim.onSnap(snap));

    // A bump is shown once, whether this phone predicted it or the server reported it first.
    const shown = new Map<number, number>();
    const bump = (hit: Hit) => {
      const pair = hit.a * 8 + hit.b;
      if (hit.power < BUMP_MIN || performance.now() - (shown.get(pair) ?? -1000) < 300) return;
      shown.set(pair, performance.now());
      scene.hit(hit);
      if (soundOn.current) playBump(Math.min(hit.power / 12, 1));
    };
    const stopHits = room.onMessage("hits", (hits: Hit[]) => hits.forEach(bump));

    const fit = () => scene.resize(area.clientWidth, area.clientHeight);
    const watcher = new ResizeObserver(fit);
    watcher.observe(area);
    fit();

    // Steering comes from the keys held and from a thumb dragged anywhere on the screen.
    const held = new Set<string>();
    let thumb = { id: -1, x: 0, y: 0, dx: 0, dy: 0, at: 0, moved: false };
    const read = (): Input => {
      let [x, y] = [thumb.dx, thumb.dy];
      for (const key of held) [x, y] = [x + (KEYS[key]?.[0] ?? 0), y + (KEYS[key]?.[1] ?? 0)];
      const dash = dashNow.current || held.has("Space");
      dashNow.current = false;
      return { x: Math.max(-1, Math.min(1, x)), y: Math.max(-1, Math.min(1, y)), dash };
    };

    const onKey = (e: KeyboardEvent) => {
      if (!(e.code in KEYS) && e.code !== "Space") return;
      e.preventDefault();
      if (e.type === "keydown") held.add(e.code);
      else held.delete(e.code);
    };
    const showStick = (on: boolean) => {
      if (!stick.current) return;
      stick.current.hidden = !on;
      stick.current.style.transform = `translate(${thumb.x}px, ${thumb.y}px)`;
      stick.current.style.setProperty("--dx", `${thumb.dx * STICK_REACH}px`);
      stick.current.style.setProperty("--dy", `${thumb.dy * STICK_REACH}px`);
    };
    const onDown = (e: PointerEvent) => {
      if ((e.target as HTMLElement).closest("button")) return;
      // A second finger while steering is a dash.
      if (thumb.id !== -1) return void (dashNow.current = true);
      const box = area.getBoundingClientRect();
      thumb = { id: e.pointerId, x: e.clientX - box.left, y: e.clientY - box.top, dx: 0, dy: 0, at: performance.now(), moved: false };
      showStick(true);
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== thumb.id) return;
      const box = area.getBoundingClientRect();
      const [dx, dy] = [e.clientX - box.left - thumb.x, e.clientY - box.top - thumb.y];
      const length = Math.hypot(dx, dy);
      if (length > 10) thumb.moved = true;
      const scale = 1 / Math.max(length, STICK_REACH);
      [thumb.dx, thumb.dy] = [dx * scale, dy * scale];
      showStick(true);
    };
    const onUp = (e: PointerEvent) => {
      if (e.pointerId !== thumb.id) return;
      // A quick tap without dragging is also a dash, so one thumb can do everything.
      if (!thumb.moved && performance.now() - thumb.at < 220) dashNow.current = true;
      thumb = { ...thumb, id: -1, dx: 0, dy: 0 };
      showStick(false);
    };
    const onHide = () => {
      held.clear();
      thumb = { ...thumb, id: -1, dx: 0, dy: 0 };
      showStick(false);
    };

    addEventListener("keydown", onKey);
    addEventListener("keyup", onKey);
    addEventListener("blur", onHide);
    area.addEventListener("pointerdown", onDown);
    addEventListener("pointermove", onMove);
    addEventListener("pointerup", onUp);
    addEventListener("pointercancel", onUp);

    /** Who was standing on the last frame, to notice the moment someone falls. */
    const standing: boolean[] = [];
    let frame = 0;
    let last = performance.now();
    let owed = 0;
    let hudAt = 0;
    const loop = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.1);
      last = now;
      owed += dt;
      while (owed >= TICK) {
        owed -= TICK;
        const out = sim.tick(read());
        if (!out) continue;
        if (out.message.length) room.send("in", out.message);
        out.hits.forEach(bump);
      }
      if (sim.world) {
        sim.world.bodies.forEach((body, i) => {
          // `out` is 0 for a seat whose player left before the round; that is not a fall.
          if (standing[i] && !body.alive && body.out > 0 && soundOn.current) playFall(i === mine);
          standing[i] = body.alive;
        });
        scene.render(sim.world, mine, dt, sim.phase === "play" ? owed : 0);
        const [width, height] = [area.clientWidth, area.clientHeight];
        tags.current.forEach((tag, i) => {
          const at = tag && scene.tag(i, width, height);
          if (!tag) return;
          tag.hidden = !at;
          if (at) tag.style.transform = `translate(${at.x}px, ${at.y}px) translate(-50%, -100%)`;
        });
      }
      if (now - hudAt > 100) {
        hudAt = now;
        const bodies = sim.world?.bodies ?? [];
        setHud({
          phase: sim.phase,
          seconds: Math.max(Math.ceil(sim.left / TICK_RATE), 0),
          alive: bodies.map((b) => b.alive),
          canDash: bodies[mine]?.dash === 0,
          delay: delay.current,
        });
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(frame);
      stopSnaps();
      stopHits();
      watcher.disconnect();
      removeEventListener("keydown", onKey);
      removeEventListener("keyup", onKey);
      removeEventListener("blur", onHide);
      area.removeEventListener("pointerdown", onDown);
      removeEventListener("pointermove", onMove);
      removeEventListener("pointerup", onUp);
      removeEventListener("pointercancel", onUp);
      scene.dispose();
    };
  }, [room, seats.length, mine]);

  const o = t.osh;
  const { phase } = hud;
  const round = (info?.round ?? 0) + 1;
  const all = seats.map((seat, i) => ({
    ...seat,
    i,
    // A bot wears its level, so everyone knows what they are up against.
    name: seat.level ? `${seat.name} · ${t.botLevel[seat.level]}` : seat.name,
    score: info!.scores[i],
    gained: info!.gained[i] ?? 0,
  }));
  /** Best first, each with its place; equal results share a place. */
  const rank = (by: "score" | "gained") =>
    [...all].sort((a, b) => b[by] - a[by]).map((seat) => ({ ...seat, place: 1 + all.filter((s) => s[by] > seat[by]).length }));
  const byScore = rank("score");
  const fell = phase === "play" && mine >= 0 && hud.alive[mine] === false;
  const connection = hud.delay < 90 ? "good" : hud.delay < 200 ? "fair" : "poor";

  return (
    <div className="osh" ref={stage}>
      <canvas ref={canvas} aria-label={o.scene} />

      <header className="osh-top">
        <span className="osh-pill">{o.round(round, ROUNDS)}</span>
        {phase === "play" && <span className="osh-pill osh-clock">{hud.seconds}</span>}
        <span className={`osh-pill osh-delay is-${connection}`} title={o.delay}>
          {hud.delay} ms
        </span>
        <button type="button" className="osh-pill osh-sound" aria-pressed={sound} aria-label={o.sound} onClick={() => setSound(!sound)}>
          {sound ? "♪" : <s>♪</s>}
        </button>
      </header>

      <ul className="osh-scores">
        {byScore.map((seat) => (
          <li key={seat.i} className={phase !== "podium" && hud.alive[seat.i] === false ? "is-out" : ""} style={{ "--seat": SEAT_COLORS[seat.i] } as React.CSSProperties}>
            <b />
            <span>{seat.name}</span>
            <strong>{seat.score}</strong>
            {hud.alive[seat.i] === false && <span className="sr">{o.out}</span>}
          </li>
        ))}
      </ul>

      {seats.map((seat, i) => (
        <span
          key={i}
          ref={(el) => void (tags.current[i] = el)}
          className={`osh-tag${i === mine ? " is-me" : ""}`}
          style={{ "--seat": SEAT_COLORS[i] } as React.CSSProperties}
          hidden
        >
          {i === mine ? t.you : seat.name}
        </span>
      ))}

      <div className="osh-centre" role="status">
        {!info && <p className="osh-note">{o.loading}</p>}
        {info && phase === "countdown" && (
          <>
            <p className="osh-note">{o.round(round, ROUNDS)}</p>
            <p className="osh-count" key={hud.seconds}>
              {hud.seconds || o.go}
            </p>
            <p className="osh-note">{mine < 0 ? o.watching : matchMedia("(pointer: coarse)").matches ? o.hintTouch : o.hintKeys}</p>
          </>
        )}
        {fell && <p className="osh-note">{o.fell}</p>}
        {info && (phase === "roundEnd" || phase === "podium") && (
          <div className="osh-card">
            <h2>{phase === "podium" ? o.final : o.roundDone(round)}</h2>
            <ol>
              {(phase === "podium" ? byScore : rank("gained")).map((seat) => (
                <li
                  key={seat.i}
                  className={phase === "podium" && seat.place === 1 ? "is-best" : ""}
                  style={{ "--seat": SEAT_COLORS[seat.i] } as React.CSSProperties}
                >
                  <i>{seat.place}</i>
                  <b />
                  <span>
                    {seat.name}
                    {seat.i === mine && ` (${t.you})`}
                  </span>
                  {phase === "podium" ? <strong>{o.points(seat.score)}</strong> : seat.gained > 0 && <strong>+{seat.gained}</strong>}
                </li>
              ))}
            </ol>
            {phase === "podium" && <p className="osh-note">{o.backIn(hud.seconds)}</p>}
          </div>
        )}
      </div>

      <span className="osh-stick" ref={stick} hidden aria-hidden="true" />
      {mine >= 0 && (
        <button
          type="button"
          className="osh-dash"
          disabled={phase !== "play" || !hud.canDash || fell}
          onPointerDown={() => (dashNow.current = true)}
        >
          {o.dash}
        </button>
      )}
    </div>
  );
}
