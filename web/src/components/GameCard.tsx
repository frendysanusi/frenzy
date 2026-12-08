import { type Game, type Lang, botsNeeded, fitsGroup } from "@frenzy/shared";
import type { CSSProperties } from "react";
import type { Text } from "../lib/i18n";

interface Props {
  game: Game;
  /** Position in the catalogue, which stays put when the list is re-sorted. */
  index: number;
  lang: Lang;
  t: Text;
  groupSize: number;
  voted: boolean;
  /** How many players in the room want this game. */
  votes: number;
  canVote: boolean;
  onOpen: () => void;
  onVote: () => void;
}

/** `chosen` is the host's own bot count, where they have picked one; otherwise the fewest the game needs is shown. */
export function gameChips(game: Game, t: Text, groupSize: number, chosen?: number) {
  const bots = chosen ?? (fitsGroup(game, groupSize) ? botsNeeded(game, groupSize) : 0);
  const chips = [t.players(game.minPlayers, game.maxPlayers), t.minutes(game.minutes)];
  return bots ? [...chips, t.withBots(bots)] : chips;
}

export const gameColors = (game: Game) => ({ "--accent": game.accent, "--accent-2": game.accent2 }) as CSSProperties;

export function GameArt({ game }: { game: Game }) {
  return (
    <span className={`art shape-${game.shape}`} aria-hidden="true">
      {game.art ? <img className="art-obj" src={game.art} alt="" /> : <span className="art-obj">{game.icon}</span>}
    </span>
  );
}

export function Chips({ items }: { items: string[] }) {
  return (
    <span className="chips">
      {items.map((item) => (
        <span key={item} className="chip">
          {item}
        </span>
      ))}
    </span>
  );
}

function Sticker({ lines, kind }: { lines: string[]; kind: string }) {
  return (
    <svg className={`sticker is-${kind}`} viewBox="-46 -46 92 92" aria-hidden="true">
      <circle r="30" strokeWidth="11" strokeDasharray="0.1 15.6" strokeLinecap="round" />
      <text y="-2">{lines[0]}</text>
      <text y="11">{lines[1]}</text>
    </svg>
  );
}

export function VoteLabel({ voted, votes, t }: { voted: boolean; votes: number; t: Text }) {
  return (
    <>
      <span className="heart">{voted ? "♥" : "♡"}</span>
      {votes > 0 && <b className="vote-n">{votes}</b>}
      {voted ? t.voted : t.vote}
    </>
  );
}

export function GameCard({ game, index, lang, t, groupSize, voted, votes, canVote, onOpen, onVote }: Props) {
  const fits = fitsGroup(game, groupSize);
  const status = fits ? t.status[game.status] : t.needMax(game.maxPlayers);
  const style = {
    ...gameColors(game),
    "--i": index,
    "--tilt": index % 2 ? "1deg" : "-1.2deg",
    viewTransitionName: `card-${game.id}`,
  } as CSSProperties;

  return (
    <article className={`card${fits ? "" : " is-muted"}${voted ? " is-voted" : ""}`} style={style}>
      <button type="button" className="card-open" onClick={onOpen}>
        <span className="card-ix" aria-hidden="true">
          {String(index + 1).padStart(2, "0")}
        </span>
        <GameArt game={game} />
        <span className="card-body">
          <span className="card-title">{game.name[lang]}</span>
          <Chips items={gameChips(game, t, groupSize)} />
          <span className="card-blurb">{game.blurb[lang]}</span>
          <span className="sr">{status}</span>
        </span>
      </button>
      <Sticker
        lines={fits ? t.badge[game.status] : t.badgeMax(game.maxPlayers)}
        kind={fits ? game.status : "off"}
      />
      <button
        type="button"
        className="btn vote"
        aria-pressed={voted}
        aria-label={`${voted ? t.unvoteFor(game.name[lang]) : t.voteFor(game.name[lang])} (${votes})`}
        disabled={!canVote}
        onClick={onVote}
      >
        <VoteLabel voted={voted} votes={votes} t={t} />
      </button>
    </article>
  );
}
