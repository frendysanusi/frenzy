import { type Game, type Lang, botsNeeded, fitsGroup } from "@frenzy/shared";
import type { CSSProperties } from "react";
import type { Text } from "../lib/i18n";

interface Props {
  game: Game;
  lang: Lang;
  t: Text;
  groupSize: number;
  voted: boolean;
  onOpen: () => void;
  onVote: () => void;
}

export function gameMeta(game: Game, t: Text, groupSize: number) {
  const bots = fitsGroup(game, groupSize) ? botsNeeded(game, groupSize) : 0;
  const base = `${t.players(game.minPlayers, game.maxPlayers)} · ${t.minutes(game.minutes)}`;
  return bots ? `${base} · ${t.withBots(bots)}` : base;
}

export const artStyle = (game: Game) => ({ "--accent": game.accent }) as CSSProperties;

export function GameCard({ game, lang, t, groupSize, voted, onOpen, onVote }: Props) {
  const fits = fitsGroup(game, groupSize);
  const status = fits ? t.status[game.status] : t.needMax(game.maxPlayers);

  return (
    <article className={`card${fits ? "" : " is-muted"}${voted ? " is-voted" : ""}`}>
      <button type="button" className="card-open" onClick={onOpen}>
        <span className="card-art" style={artStyle(game)} aria-hidden="true">
          {game.icon}
        </span>
        <span className="card-body">
          <span className="card-title">{game.name[lang]}</span>
          <span className="meta">{gameMeta(game, t, groupSize)}</span>
          <span className="card-blurb">{game.blurb[lang]}</span>
          <span className={`card-status is-${fits ? game.status : "off"}`}>{status}</span>
        </span>
      </button>
      <button
        type="button"
        className="vote"
        aria-pressed={voted}
        aria-label={voted ? t.unvoteFor(game.name[lang]) : t.voteFor(game.name[lang])}
        onClick={onVote}
      >
        {voted ? "♥" : "♡"}
        <span> {voted ? t.voted : t.vote}</span>
      </button>
    </article>
  );
}
