import { type Game, type Lang, canStart, fitsGroup } from "@frenzy/shared";
import { useRef } from "react";
import type { Text } from "../lib/i18n";
import { Chips, GameArt, VoteLabel, gameChips, gameColors } from "./GameCard";
import { Modal } from "./Modal";

interface Props {
  game: Game | null;
  lang: Lang;
  t: Text;
  groupSize: number;
  voted: boolean;
  votes: number;
  online: boolean;
  isHost: boolean;
  onVote: () => void;
  /** Asks the room to start; the host's request is the only one it accepts. */
  onStart: () => void;
  onClose: () => void;
}

export function GameSheet({ game, lang, t, groupSize, voted, votes, online, isHost, onVote, onStart, onClose }: Props) {
  // The sheet keeps showing the last game while it animates out.
  const last = useRef(game);
  if (game) last.current = game;
  const shown = game ?? last.current;

  const fits = !!shown && fitsGroup(shown, groupSize);
  const playable = !!shown && canStart(shown, groupSize);

  return (
    <Modal open={!!game} onClose={onClose} labelledBy="sheet-title">
      {shown && (
        <div className="sheet-game" style={gameColors(shown)}>
          <div className="sheet-top">
            <GameArt game={shown} />
          </div>
          <div className="sheet-body">
            <h2 id="sheet-title">{shown.name[lang]}</h2>
            <Chips items={gameChips(shown, t, groupSize)} />
            <p>{shown.blurb[lang]}</p>
            {shown.steps && (
              <ol className="steps">
                {shown.steps[lang].map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            )}
            <div className="sheet-actions">
              <button type="button" className="btn vote" aria-pressed={voted} disabled={!online} onClick={onVote}>
                <VoteLabel voted={voted} votes={votes} t={t} />
              </button>
              <button type="button" className="btn primary" disabled={!playable || !isHost || !online} onClick={onStart}>
                {playable ? (isHost ? t.start : t.waitHost) : fits ? t.status[shown.status] : t.notFor(groupSize)}
              </button>
            </div>
          </div>
          <button type="button" className="sheet-close" aria-label={t.close} onClick={onClose}>
            ✕
          </button>
        </div>
      )}
    </Modal>
  );
}
