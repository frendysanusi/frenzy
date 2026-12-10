import { INPUT_SIZE, type Input, type MatchRules, type MatchSnap, PHASES, type Phase, packInput, unpackInput } from "@frenzy/shared";

/** How many unanswered inputs to keep; beyond this the connection has stalled. */
const PENDING_MAX = 45;

/**
 * This phone's guess at the present. The server's snapshots are slightly old, so each one is
 * taken as the truth and the inputs it has not applied yet are replayed on top.
 */
export class Prediction<World, Event> {
  world: World | null = null;
  phase: Phase = "countdown";
  /** Ticks until the phase ends. */
  left = 0;
  private me: number;
  private rules: MatchRules<World, Event>;
  private inputs: Input[] = [];
  private pending: { seq: number; input: Input }[] = [];
  private seq = 0;

  /** `me` is this phone's seat, or -1 when it is only watching. */
  constructor(me: number, rules: MatchRules<World, Event>) {
    this.me = me;
    this.rules = rules;
  }

  onSnap(snap: MatchSnap) {
    const world = this.rules.unpack(snap.world);
    this.world = world;
    this.phase = PHASES[snap.phase];
    this.left = snap.left;
    this.inputs = Array.from({ length: snap.inputs.length / INPUT_SIZE }, (_, i) => unpackInput(snap.inputs, i * INPUT_SIZE));
    this.pending = this.pending.filter((p) => p.seq > snap.ack);
    if (this.phase !== "play") return;
    for (const { input } of this.pending) {
      this.inputs[this.me] = input;
      this.rules.step(world, this.inputs);
    }
  }

  /** Applies this tick's input at once. Returns what to send, and the events to show. */
  tick(input: Input): { message: number[]; events: Event[] } | null {
    if (!this.world || this.phase !== "play") return null;
    this.left--;
    if (this.me < 0) return { message: [], events: this.rules.step(this.world, this.inputs) };

    // Step with the rounded values the server will see, so both sides agree.
    const packed = packInput(input);
    const sent = unpackInput(packed);
    this.pending.push({ seq: ++this.seq, input: sent });
    if (this.pending.length > PENDING_MAX) this.pending.shift();
    this.inputs[this.me] = sent;
    return { message: [this.seq, ...packed], events: this.rules.step(this.world, this.inputs) };
  }
}
