import type { MatchRules } from "@frenzy/shared";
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
  dispose(): void;
}

/** What the game screen shows from the world, read a few times a second. */
export interface Hud {
  /** Seats that are out of the round. */
  out: boolean[];
  /** Whether this phone's action button does anything right now. */
  ready: boolean;
  /** A short line for the middle of the screen, such as "You fell!". */
  note?: string;
  /** A level from 0 to 1 for the meter in the top bar, in games that have one. */
  meter?: number;
  /** A running count for the top bar, such as "12/29". */
  tally?: string;
}

/** Everything the game screen needs to run one game. */
export interface GameKit<World, Event> {
  rules: MatchRules<World, Event>;
  /** Everyone shares one score. */
  coop: boolean;
  /** Address of the looping music. */
  music: string;
  createScene(canvas: HTMLCanvasElement, seats: number, calm: boolean): GameScene<World, Event>;
  /** Two reports of the same moment share a key, so it is shown and heard once. */
  eventKey(event: Event): number;
  hear(event: Event): void;
  /** Makes a function called every frame, for sounds that come from the world changing. */
  watch?(): (world: World, me: number, sound: boolean) => void;
  hud(world: World, me: number, t: Text): Hud;
  text(t: Text): { scene: string; action: string; hintTouch: string; hintKeys: string; meter?: string };
  /** One to three stars for a co-op total. */
  stars?(total: number): number;
}
