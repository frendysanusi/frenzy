import type { Client, Room } from "@colyseus/core";
import {
  BOT_NAME,
  BUMP_MIN,
  type BotLevel,
  COUNTDOWN_TICKS,
  IDLE,
  type Input,
  type OshikuraInfo,
  type OshikuraSnap,
  PHASES,
  PODIUM_TICKS,
  type Phase,
  ROUNDS,
  ROUND_END_TICKS,
  ROUND_TICKS,
  TICK_RATE,
  type World,
  botInput,
  createWorld,
  packInput,
  packWorld,
  roundOver,
  roundPoints,
  step,
  unpackInput,
} from "@frenzy/shared";

const TICK_MS = 1000 / TICK_RATE;
/** Snapshots go out every other tick: 15 a second. */
const SNAP_EVERY = 2;
/** Inputs wait here until their tick. A short queue keeps a fast or lagging phone from running ahead. */
const QUEUE_MAX = 6;

interface Seat {
  /** The player's session id, or "" for a bot. */
  id: string;
  name: string;
  /** Set for a bot. */
  level?: BotLevel;
  queue: { seq: number; input: Input }[];
  input: Input;
  ack: number;
}

/** One match of Oshikura inside a room: three rounds, then a podium, then `onEnd`. */
export class Oshikura {
  private seats: Seat[];
  private world: World;
  private phase: Phase = "countdown";
  private left = COUNTDOWN_TICKS;
  private round = 0;
  private scores: number[];
  private gained: number[] = [];
  private ticks = 0;
  private last = performance.now();
  private timer: ReturnType<typeof setInterval>;
  /** Seats whose player has left for good. */
  private gone = new Set<number>();
  private room: Room;
  private onEnd: () => void;

  constructor(room: Room, players: { id: string; name: string }[], bots: BotLevel[], onEnd: () => void) {
    this.room = room;
    this.onEnd = onEnd;
    const all: Pick<Seat, "id" | "name" | "level">[] = [
      ...players,
      ...bots.map((level, i) => ({ id: "", name: `${BOT_NAME} ${i + 1}`, level })),
    ];
    this.seats = all.map((p) => ({ ...p, queue: [], input: IDLE, ack: 0 }));
    this.scores = this.seats.map(() => 0);
    this.world = createWorld(this.seats.length, 0);
    this.timer = setInterval(() => this.catchUp(), TICK_MS / 2);
    this.announce();
  }

  stop() {
    clearInterval(this.timer);
  }

  /** Sends the seats, round and scores to one phone, or to everyone. */
  announce(client?: Client) {
    const info: OshikuraInfo = {
      seats: this.seats.map(({ id, name, level }) => ({ id, name, level })),
      round: this.round,
      scores: this.scores,
      gained: this.gained,
    };
    if (client) client.send("game", info);
    else this.room.broadcast("game", info);
  }

  /** Takes `[seq, x, y, dash]` from a phone. */
  input(sessionId: string, message: unknown) {
    const seat = this.seats.find((s) => s.id === sessionId);
    const seq = Array.isArray(message) ? message[0] : null;
    if (!seat || !Number.isInteger(seq) || seq <= (seat.queue.at(-1)?.seq ?? seat.ack)) return;
    if (this.phase !== "play") {
      seat.ack = seq;
      return;
    }
    seat.queue.push({ seq, input: unpackInput(message, 1) });
    if (seat.queue.length > QUEUE_MAX) seat.queue.shift();
  }

  /** A dropped player stops steering and coasts until they are back. */
  idle(sessionId: string) {
    const seat = this.seats.find((s) => s.id === sessionId);
    if (!seat) return;
    seat.queue = [];
    seat.input = IDLE;
  }

  /** A player who has left for good is knocked out, and the seat no longer plays. */
  remove(sessionId: string) {
    const at = this.seats.findIndex((s) => s.id === sessionId);
    if (at < 0) return;
    this.idle(sessionId);
    const body = this.world.bodies[at];
    if (body.alive) Object.assign(body, { alive: false, out: this.world.tick });
    this.gone.add(at);
    if (this.seats.every((seat, i) => !seat.id || this.gone.has(i))) this.finish();
  }

  // Timers drift and stall, so run however many whole ticks are due.
  private catchUp() {
    const now = performance.now();
    let due = Math.min(Math.floor((now - this.last) / TICK_MS), 5);
    this.last += due * TICK_MS;
    if (now - this.last > TICK_MS * 5) this.last = now;
    while (due-- > 0) this.tick();
  }

  private tick() {
    this.left--;
    if (this.phase === "play") {
      const inputs = this.seats.map((seat, i) => {
        if (!seat.id) return (seat.input = botInput(this.world, i, seat.level));
        const next = seat.queue.shift();
        if (next) [seat.input, seat.ack] = [next.input, next.seq];
        return seat.input;
      });
      // Phones show the bumps they predict at once; this makes sure none is missed.
      const bumps = step(this.world, inputs).filter((hit) => hit.power >= BUMP_MIN);
      if (bumps.length) this.room.broadcast("hits", bumps);
      this.left = ROUND_TICKS - this.world.tick;
      if (roundOver(this.world)) this.endRound();
    } else if (this.left <= 0) {
      if (this.phase === "countdown") this.enter("play", ROUND_TICKS);
      else if (this.phase === "podium") return this.finish();
      else if (this.round + 1 < ROUNDS) this.nextRound();
      else this.enter("podium", PODIUM_TICKS);
    }
    if (++this.ticks % SNAP_EVERY === 0) this.broadcast();
  }

  private enter(phase: Phase, ticks: number) {
    this.phase = phase;
    this.left = ticks;
    for (const seat of this.seats) [seat.queue, seat.input] = [[], IDLE];
    this.broadcast();
  }

  private endRound() {
    this.gained = roundPoints(this.world);
    this.scores = this.scores.map((score, i) => score + this.gained[i]);
    this.enter("roundEnd", ROUND_END_TICKS);
    this.announce();
  }

  private nextRound() {
    this.round++;
    this.world = createWorld(this.seats.length, this.round);
    for (const i of this.gone) Object.assign(this.world.bodies[i], { alive: false, out: 0 });
    this.enter("countdown", COUNTDOWN_TICKS);
    this.announce();
  }

  private finish() {
    this.stop();
    this.onEnd();
  }

  private broadcast() {
    const world = packWorld(this.world);
    const inputs = this.seats.flatMap((seat) => packInput(seat.input));
    for (const client of this.room.clients) {
      const snap: OshikuraSnap = {
        phase: PHASES.indexOf(this.phase),
        left: this.left,
        ack: this.seats.find((s) => s.id === client.sessionId)?.ack ?? 0,
        world,
        inputs,
      };
      client.send("snap", snap);
    }
  }
}
