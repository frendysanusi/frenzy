import {
  type Hit,
  type Input,
  type OshikuraSnap,
  PHASES,
  type Phase,
  type World,
  packInput,
  step,
  unpackInput,
  unpackWorld,
} from "@frenzy/shared";

/** How many unanswered inputs to keep; beyond this the connection has stalled. */
const PENDING_MAX = 45;

/**
 * This phone's guess at the present. The server's snapshots are slightly old, so each one is
 * taken as the truth and the inputs it has not applied yet are replayed on top.
 */
export class Prediction {
  world: World | null = null;
  phase: Phase = "countdown";
  /** Ticks until the phase ends. */
  left = 0;
  private me: number;
  private inputs: Input[] = [];
  private pending: { seq: number; input: Input }[] = [];
  private seq = 0;

  /** `me` is this phone's seat, or -1 when it is only watching. */
  constructor(me: number) {
    this.me = me;
  }

  onSnap(snap: OshikuraSnap) {
    const world = unpackWorld(snap.world);
    this.world = world;
    this.phase = PHASES[snap.phase];
    this.left = snap.left;
    this.inputs = world.bodies.map((_, i) => unpackInput(snap.inputs, i * 3));
    this.pending = this.pending.filter((p) => p.seq > snap.ack);
    if (this.phase !== "play") return;
    for (const { input } of this.pending) {
      this.inputs[this.me] = input;
      step(world, this.inputs);
    }
  }

  /** Applies this tick's input at once. Returns what to send, and the bumps to show. */
  tick(input: Input): { message: number[]; hits: Hit[] } | null {
    if (!this.world || this.phase !== "play") return null;
    this.left--;
    if (this.me < 0) return { message: [], hits: step(this.world, this.inputs) };

    // Step with the rounded values the server will see, so both sides agree.
    const packed = packInput(input);
    const sent = unpackInput(packed);
    this.pending.push({ seq: ++this.seq, input: sent });
    if (this.pending.length > PENDING_MAX) this.pending.shift();
    this.inputs[this.me] = sent;
    return { message: [this.seq, ...packed], hits: step(this.world, this.inputs) };
  }
}
