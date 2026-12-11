import type { Input, MatchRules } from "@frenzy/shared";
import type { Text } from "../lib/i18n";

/** A game's 3D scene, as the game screen drives it. */
export interface GameScene<World, Event> {
  resize(width: number, height: number): void;
  /**
   * Draws one frame. `lead` is the time since the last rules tick, used to keep things moving
   * between ticks.
   */
  render(world: World, me: number, dt: number, lead: number): void;
  /** Shows an event: sparks, a wobble, a nudge of the camera. */
  event(event: Event): void;
  /** Where a seat's name tag goes on screen, in CSS pixels, or null when it is not shown. */
  tag(seat: number, width: number, height: number): { x: number; y: number } | null;
  /**
   * Shows where a power being pulled back would fly: (`x`, `y`) is the aim in [-1, 1], both 0
   * while the pull is too short to count. Null when nothing is being pulled.
   */
  aim?(pull: { x: number; y: number } | null): void;
  dispose(): void;
}

/** What the game screen shows from the world, read a few times a second. */
export interface Hud {
  /** Seats that are out of the round. */
  out: boolean[];
  /** Points won so far in the round being played, by seat, in games where they come one at a time. */
  live?: number[];
  /** Whether this phone's action button does anything right now. */
  ready: boolean;
  /** Seconds left, while the clock is in its last ones and being counted down. */
  alarm?: number;
  /** A short line for the middle of the screen, such as "You fell!". */
  note?: string;
  /** A level from 0 to 1 for the meter, in games that have one. */
  meter?: number;
  /** What the meter says beside it, when that changes as the game goes. */
  meterLabel?: string;
  /** The name of the power this phone's side is holding; shows the second button. */
  item?: string;
  /** Set when that power is thrown by pulling its button back and letting go: the words that say so. */
  pull?: string;
  /** How far along a race everyone is, from 0 to 1, in games that are one. */
  race?: { us: number; rival: number; chaser: number };
}

/** Everything the game screen needs to run one game. */
export interface GameKit<World, Event> {
  /** The game's id in the catalogue; the screen is styled by it. */
  id: string;
  rules: MatchRules<World, Event>;
  /** The second button works for as long as it is held, instead of once when it is let go. */
  holdUse?: boolean;
  /** Everyone shares one score. */
  coop: boolean;
  /** Address of the looping music; a game played by ear has none. */
  music?: string;
  createScene(canvas: HTMLCanvasElement, seats: number, calm: boolean): GameScene<World, Event>;
  /**
   * For a game that is not steered with a stick: its own handling of fingers, mouse and keys on
   * the play area. `read` is asked once a tick for what the player did since the last one.
   */
  controls?(area: HTMLElement, scene: GameScene<World, Event>): { read(): Partial<Input>; dispose(): void };
  /** Two reports of the same moment share a key, so it is shown and heard once. */
  eventKey(event: Event): number;
  hear(event: Event): void;
  /** Makes a function called every frame, for sounds that come from the world changing. */
  watch?(): (world: World, me: number, sound: boolean) => void;
  hud(world: World, me: number, t: Text): Hud;
  /** `action` names the main button; a game with none leaves it empty. */
  text(t: Text): { scene: string; action: string; hintTouch: string; hintKeys: string; meter?: string; go?: string };
  /** The name of the place a round is played in, in games where each round is somewhere else. */
  place?(round: number, t: Text): string;
  /** In a co-op game, how a result reads: after a round, from the points it gave; at the end, from the total. */
  verdict?(points: number, final: boolean, t: Text): string;
}
