import type { Client, Room } from "@colyseus/core";
import {
  BOT_NAME,
  type BotLevel,
  COUNTDOWN_TICKS,
  IDLE,
  type Input,
  type MatchInfo,
  type MatchRules,
  type MatchSnap,
  PHASES,
  PODIUM_TICKS,
  type Phase,
  ROUNDS,
  ROUND_END_TICKS,
  TICK_RATE,
  packInput,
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

/** One match of a game inside a room: the rounds of its rules, then a podium, then `onEnd`. */
export class Match<World, Event> {
  private seats: Seat[];
  private rules: MatchRules<World, Event>;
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
  private rival: BotLevel;
  private onEnd: () => void;

  constructor(
    room: Room,
    rules: MatchRules<World, Event>,
    players: { id: string; name: string }[],
    bots: BotLevel[],
    rival: BotLevel,
    onEnd: () => void
  ) {
    this.room = room;
    this.rival = rival;
    this.rules = rules;
    this.onEnd = onEnd;
    const all: Pick<Seat, "id" | "name" | "level">[] = [
      ...players,
      ...bots.map((level, i) => ({ id: "", name: `${BOT_NAME} ${i + 1}`, level })),
    ];
    this.seats = all.map((p) => ({ ...p, queue: [], input: IDLE, ack: 0 }));
    this.scores = this.seats.map(() => 0);
    this.world = rules.create(this.seats.length, 0, rival);
    this.timer = setInterval(() => this.catchUp(), TICK_MS / 2);
    this.announce();
  }

  stop() {
    clearInterval(this.timer);
  }

  /** Sends the seats, round and scores to one phone, or to everyone. */
  announce(client?: Client) {
    const info: MatchInfo = {
      seats: this.seats.map(({ id, name, level }) => ({ id, name, level })),
      round: this.round,
      scores: this.scores,
      gained: this.gained,
    };
    if (client) client.send("game", info);
    else this.room.broadcast("game", info);
  }

  /** Takes `[seq, x, y, dash, use, ax, ay, pick]` from a phone. */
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

  /** A player who has left for good is taken out of play. */
  remove(sessionId: string) {
    const at = this.seats.findIndex((s) => s.id === sessionId);
    if (at < 0) return;
    this.idle(sessionId);
    this.rules.drop(this.world, at);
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
        if (!seat.id) return (seat.input = this.rules.bot(this.world, i, seat.level ?? "normal"));
        const next = seat.queue.shift();
        if (next) [seat.input, seat.ack] = [next.input, next.seq];
        return seat.input;
      });
      // Phones show the events they predict at once; this makes sure none is missed.
      const events = this.rules.step(this.world, inputs);
      if (events.length) this.room.broadcast("events", events);
      this.left = this.rules.roundTicks - this.rules.tick(this.world);
      if (this.rules.over(this.world)) this.endRound();
    } else if (this.left <= 0) {
      if (this.phase === "countdown") this.enter("play", this.rules.roundTicks);
      else if (this.phase === "podium") return this.finish();
      else if (this.round + 1 < (this.rules.rounds ?? ROUNDS)) this.nextRound();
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
    this.gained = this.rules.points(this.world);
    this.scores = this.scores.map((score, i) => score + this.gained[i]);
    this.enter("roundEnd", this.rules.endTicks?.(this.world) ?? ROUND_END_TICKS);
    this.announce();
  }

  private nextRound() {
    this.round++;
    this.world = this.rules.create(this.seats.length, this.round, this.rival);
    for (const i of this.gone) this.rules.drop(this.world, i);
    this.enter("countdown", COUNTDOWN_TICKS);
    this.announce();
  }

  private finish() {
    this.stop();
    this.onEnd();
  }

  private broadcast() {
    const world = this.rules.pack(this.world);
    const inputs = this.seats.flatMap((seat) => packInput(seat.input));
    for (const client of this.room.clients) {
      const snap: MatchSnap = {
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
