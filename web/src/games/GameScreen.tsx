import { IDLE, type Input, type MatchInfo, type MatchSnap, type Phase, ROUNDS, ROUND_END_TICKS, TICK_RATE } from "@frenzy/shared";
import type { Room } from "@colyseus/sdk";
import { useEffect, useRef, useState } from "react";
import type { Text } from "../lib/i18n";
import { useStored } from "../lib/storage";
import { SEAT_COLORS } from "./art";
import type { GameKit, Hud } from "./kit";
import { Prediction } from "./prediction";
import { unlockSound } from "./sfx";

interface Props<World, Event> {
  kit: GameKit<World, Event>;
  room: Room;
  /** This phone's id in the room. */
  me: string;
  t: Text;
}

const TICK = 1 / TICK_RATE;
/** How far the thumb travels, in pixels, for full steering. */
const STICK_REACH = 56;
/** How far a power is pulled back, in pixels, for the longest throw. */
const PULL_REACH = 110;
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

/** The screen every game is played on: canvas, controls, score, results and sound. */
export function GameScreen<World, Event>({ kit, room, me, t }: Props<World, Event>) {
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stick = useRef<HTMLSpanElement>(null);
  const tags = useRef<(HTMLSpanElement | null)[]>([]);
  const delay = useRef(0);
  const dashNow = useRef(false);
  /** The action button is being held down, for games where holding it matters. */
  const dashHeld = useRef(false);
  /** The power button being pulled back like a sling: where the pull started and the aim it gives so far. */
  const pull = useRef<{ id: number; x: number; y: number; ax: number; ay: number } | null>(null);
  /** The aim of a power let go since the last tick. */
  const thrown = useRef<{ x: number; y: number } | null>(null);

  const [sound, setSound] = useStored("sound", true);
  const soundOn = useRef(sound);
  soundOn.current = sound;
  const [info, setInfo] = useState<MatchInfo | null>(null);
  const [hud, setHud] = useState<Hud & { phase: Phase; seconds: number; delay: number }>({ phase: "countdown", seconds: 3, delay: 0, out: [], ready: true });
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
    const music = kit.music ? new Audio(kit.music) : null;
    if (music) [music.loop, music.volume] = [true, 0.45];
    const play = () => {
      unlockSound();
      void music?.play().catch(() => {});
    };
    const quiet = () => (document.hidden ? music?.pause() : play());
    play();
    addEventListener("pointerdown", play);
    addEventListener("keydown", play);
    document.addEventListener("visibilitychange", quiet);
    return () => {
      music?.pause();
      removeEventListener("pointerdown", play);
      removeEventListener("keydown", play);
      document.removeEventListener("visibilitychange", quiet);
    };
  }, [sound, kit]);

  useEffect(() => {
    const [area, view] = [stage.current, canvas.current];
    if (!seats.length || !area || !view) return;
    const scene = kit.createScene(view, seats.length, matchMedia("(prefers-reduced-motion: reduce)").matches);
    const sim = new Prediction(mine, kit.rules);
    const stopSnaps = room.onMessage("snap", (snap: MatchSnap) => sim.onSnap(snap));
    const watch = kit.watch?.();

    // An event is shown once, whether this phone predicted it or the server reported it first.
    const shown = new Map<number, number>();
    const show = (event: Event) => {
      const key = kit.eventKey(event);
      if (performance.now() - (shown.get(key) ?? -1000) < 300) return;
      shown.set(key, performance.now());
      scene.event(event);
      if (soundOn.current) kit.hear(event);
    };
    const stopEvents = room.onMessage("events", (events: Event[]) => events.forEach(show));

    const fit = () => scene.resize(area.clientWidth, area.clientHeight);
    const watcher = new ResizeObserver(fit);
    watcher.observe(area);
    fit();

    // Steering comes from the keys held and from a thumb dragged anywhere on the screen.
    const held = new Set<string>();
    let thumb = { id: -1, x: 0, y: 0, dx: 0, dy: 0, at: 0, moved: false };
    // A game with its own controls reads them itself; the stick, the keys and the buttons are for the others.
    const own = kit.controls?.(area, scene);
    const read = (): Input => {
      if (own) return { ...IDLE, ...own.read() };
      let [x, y] = [thumb.dx, thumb.dy];
      for (const key of held) [x, y] = [x + (KEYS[key]?.[0] ?? 0), y + (KEYS[key]?.[1] ?? 0)];
      const dash = dashNow.current || dashHeld.current || held.has("Space");
      // A key throws without an aim, which the game then takes for itself.
      const shot = thrown.current ?? (held.has("KeyE") || held.has("Enter") ? { x: 0, y: 0 } : null);
      [dashNow.current, thrown.current] = [false, null];
      return { x: Math.max(-1, Math.min(1, x)), y: Math.max(-1, Math.min(1, y)), dash, use: !!shot || (!!kit.holdUse && !!pull.current), ax: shot?.x ?? 0, ay: shot?.y ?? 0 };
    };

    const onKey = (e: KeyboardEvent) => {
      if (!(e.code in KEYS) && !["Space", "KeyE", "Enter"].includes(e.code)) return;
      e.preventDefault();
      if (e.type === "keyup") return void held.delete(e.code);
      held.add(e.code);
      // A key tapped between two ticks still counts once.
      if (e.repeat) return;
      if (e.code === "Space") dashNow.current = true;
      else if (e.code === "KeyE" || e.code === "Enter") thrown.current ??= { x: 0, y: 0 };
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
      [dashHeld.current, pull.current] = [false, null];
      thumb = { ...thumb, id: -1, dx: 0, dy: 0 };
      showStick(false);
    };

    if (!own) {
      addEventListener("keydown", onKey);
      addEventListener("keyup", onKey);
      addEventListener("blur", onHide);
      area.addEventListener("pointerdown", onDown);
      addEventListener("pointermove", onMove);
      addEventListener("pointerup", onUp);
      addEventListener("pointercancel", onUp);
    }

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
        out.events.forEach(show);
      }
      if (sim.world) {
        watch?.(sim.world, mine, soundOn.current);
        scene.aim?.(pull.current && { x: pull.current.ax, y: pull.current.ay });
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
        setHud({
          ...(sim.world ? kit.hud(sim.world, mine, t) : { out: [], ready: false }),
          phase: sim.phase,
          seconds: Math.max(Math.ceil(sim.left / TICK_RATE), 0),
          delay: delay.current,
        });
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(frame);
      stopSnaps();
      stopEvents();
      watcher.disconnect();
      removeEventListener("keydown", onKey);
      removeEventListener("keyup", onKey);
      removeEventListener("blur", onHide);
      area.removeEventListener("pointerdown", onDown);
      removeEventListener("pointermove", onMove);
      removeEventListener("pointerup", onUp);
      removeEventListener("pointercancel", onUp);
      own?.dispose();
      scene.dispose();
    };
  }, [room, kit, seats.length, mine]);

  const g = t.game;
  const text = kit.text(t);
  const { phase } = hud;
  const round = (info?.round ?? 0) + 1;
  const rounds = kit.rules.rounds ?? ROUNDS;
  // A game that has something to show when a round ends holds the result back until its last seconds.
  const showing = phase === "roundEnd" && !!kit.rules.endTicks && hud.seconds > Math.ceil(ROUND_END_TICKS / TICK_RATE);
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
  const team = info?.scores[0] ?? 0;
  const connection = hud.delay < 90 ? "good" : hud.delay < 200 ? "fair" : "poor";

  return (
    <div className="osh" data-game={kit.id} ref={stage}>
      <canvas ref={canvas} aria-label={text.scene} />

      <header className="osh-top">
        <span className="osh-pill">{g.round(round, rounds)}</span>
        {phase === "play" && <span className={`osh-pill osh-clock${hud.alarm ? " is-late" : ""}`}>{hud.seconds}</span>}
        <span className={`osh-pill osh-delay is-${connection}`} title={g.delay}>
          {hud.delay} ms
        </span>
        <button type="button" className="osh-pill osh-sound" aria-pressed={sound} aria-label={g.sound} onClick={() => setSound(!sound)}>
          {sound ? "♪" : <s>♪</s>}
        </button>
      </header>

      <ul className="osh-scores">
        {kit.coop && (
          <li className="osh-team">
            <span>{g.team}</span>
            <strong>{team}</strong>
          </li>
        )}
        {(kit.coop ? all : byScore).map((seat) => (
          <li key={seat.i} className={phase !== "podium" && hud.out[seat.i] ? "is-out" : ""} style={{ "--seat": SEAT_COLORS[seat.i] } as React.CSSProperties}>
            <b />
            <span>{seat.name}</span>
            {!kit.coop && <strong>{seat.score + (phase === "play" ? (hud.live?.[seat.i] ?? 0) : 0)}</strong>}
            {hud.out[seat.i] && <span className="sr">{g.out}</span>}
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
        {!info && <p className="osh-note">{g.loading}</p>}
        {info && phase === "countdown" && (
          <>
            <p className="osh-note osh-place">
              {g.round(round, rounds)}
              {kit.place && ` · ${kit.place(info.round, t)}`}
            </p>
            <p className="osh-count" key={hud.seconds}>
              {hud.seconds || text.go || g.go}
            </p>
            <p className="osh-note">{mine < 0 ? g.watching : matchMedia("(pointer: coarse)").matches ? text.hintTouch : text.hintKeys}</p>
          </>
        )}
        {phase === "play" && !!hud.alarm && (
          <p className="osh-alarm" key={hud.alarm} aria-hidden="true">
            {hud.alarm}
          </p>
        )}
        {(phase === "play" || showing) && hud.note && <p className="osh-note">{hud.note}</p>}
        {info && (phase === "podium" || (phase === "roundEnd" && !showing)) && (
          <div className="osh-card">
            <h2>{phase === "podium" ? g.final : g.roundDone(round)}</h2>
            {kit.coop && (
              <p className="osh-total">
                {phase === "podium"
                  ? (kit.verdict?.(team, true, t) ?? g.points(team))
                  : (kit.verdict?.(info.gained[0] ?? 0, false, t) ?? `+${info.gained[0] ?? 0}`)}
              </p>
            )}
            {!kit.coop && (
              <ol>
                {/* After every round, the standings so far, with what the round just added. */}
                {byScore.map((seat) => (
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
                    {phase === "roundEnd" && seat.gained > 0 && <em>+{seat.gained}</em>}
                    <strong>{g.points(seat.score)}</strong>
                  </li>
                ))}
              </ol>
            )}
            {phase === "podium" && <p className="osh-note">{g.backIn(hud.seconds)}</p>}
          </div>
        )}
      </div>

      {phase === "play" && hud.meter !== undefined && (
        <span className="osh-pill osh-meter" role="meter" aria-label={text.meter} aria-valuenow={Math.round(hud.meter * 100)} aria-valuemin={0} aria-valuemax={100}>
          {hud.meterLabel ?? text.meter}
          <i style={{ "--level": hud.meter } as React.CSSProperties} />
        </span>
      )}
      {phase === "play" && hud.race && (
        <div className="osh-race" aria-hidden="true">
          {(["chaser", "rival", "us"] as const).map((who) => (
            <i key={who} className={`is-${who}`} style={{ "--at": hud.race![who] } as React.CSSProperties} />
          ))}
        </div>
      )}
      <span className="osh-stick" ref={stick} hidden aria-hidden="true" />
      {mine >= 0 && phase === "play" && hud.item && (
        <button
          type="button"
          className="osh-use"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            pull.current = { id: e.pointerId, x: e.clientX, y: e.clientY, ax: 0, ay: 0 };
          }}
          onPointerMove={(e) => {
            const held = pull.current;
            if (held?.id !== e.pointerId) return;
            // Pulled back like a sling: the power flies the opposite way, further the further it is pulled.
            const [dx, dy] = [e.clientX - held.x, e.clientY - held.y];
            const length = Math.hypot(dx, dy);
            const scale = length < 14 ? 0 : 1 / Math.max(length, PULL_REACH);
            [held.ax, held.ay] = [-dx * scale, -dy * scale];
            const slack = kit.holdUse ? 0 : Math.min(1, PULL_REACH / (length || 1));
            e.currentTarget.style.translate = `${dx * slack}px ${dy * slack}px`;
          }}
          onPointerUp={(e) => {
            if (pull.current?.id !== e.pointerId) return;
            thrown.current = { x: pull.current.ax, y: pull.current.ay };
            pull.current = null;
            e.currentTarget.style.translate = "";
          }}
          onPointerCancel={(e) => {
            pull.current = null;
            e.currentTarget.style.translate = "";
          }}
        >
          {hud.item}
          {hud.pull && <small>{hud.pull}</small>}
        </button>
      )}
      {mine >= 0 && text.action && (
        <button
          type="button"
          className="osh-dash"
          // Not `disabled`: a disabled button swallows the finger lifting, and holding it would never end.
          aria-disabled={phase !== "play" || !hud.ready}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            [dashNow.current, dashHeld.current] = [true, true];
          }}
          onPointerUp={() => (dashHeld.current = false)}
          onPointerCancel={() => (dashHeld.current = false)}
        >
          {text.action}
        </button>
      )}
    </div>
  );
}
