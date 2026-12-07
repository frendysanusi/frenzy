import { type Game, type Lang, fitsGroup } from "@frenzy/shared";
import type { Text } from "../lib/i18n";
import { artStyle, gameMeta } from "./GameCard";
import { Modal } from "./Modal";

interface Props {
  game: Game | null;
  lang: Lang;
  t: Text;
  groupSize: number;
  room: string;
  voted: boolean;
  onVote: () => void;
  onClose: () => void;
}

export function GameSheet({ game, lang, t, groupSize, room, voted, onVote, onClose }: Props) {
  const fits = !!game && fitsGroup(game, groupSize);
  const playable = fits && game.status === "ready" && !!game.url;

  return (
    <Modal open={!!game} onClose={onClose} labelledBy="sheet-title">
      {game && (
        <>
          <div className="sheet-art" style={artStyle(game)} aria-hidden="true">
            {game.icon}
          </div>
          <div className="sheet-body">
            <h2 id="sheet-title">{game.name[lang]}</h2>
            <p className="meta">{gameMeta(game, t, groupSize)}</p>
            <p>{game.blurb[lang]}</p>
            {game.steps && (
              <ol>
                {game.steps[lang].map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            )}
            <div className="sheet-actions">
              <button type="button" className="btn" onClick={onVote}>
                {voted ? "♥ " + t.voted : "♡ " + t.vote}
              </button>
              <button
                type="button"
                className="btn primary"
                disabled={!playable}
                onClick={() => (location.href = `${game.url}?room=${room}`)}
              >
                {playable ? t.start : fits ? t.status[game.status] : t.notFor(groupSize)}
              </button>
            </div>
            <button type="button" className="sheet-close" aria-label={t.close} onClick={onClose}>
              ✕
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}
