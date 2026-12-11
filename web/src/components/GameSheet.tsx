import { BOT_LEVELS, BOT_NAME, type BotLevel, type Game, type Lang, botChoices, canStart, fitsGroup } from "@frenzy/shared";
import { useRef } from "react";
import type { Text } from "../lib/i18n";
import { Chips, GameArt, VoteLabel, gameChips, gameColors } from "./GameCard";
import { Modal } from "./Modal";
import { Segment } from "./Segment";

interface Props {
  game: Game | null;
  lang: Lang;
  t: Text;
  groupSize: number;
  voted: boolean;
  votes: number;
  online: boolean;
  isHost: boolean;
  /** A level for each bot the host has chosen. */
  bots: BotLevel[];
  onBots: (bots: BotLevel[]) => void;
  /** The level of the game's own opponent, where it has one. */
  rival: BotLevel;
  onRival: (rival: BotLevel) => void;
  onVote: () => void;
  /** Asks the room to start; the host's request is the only one it accepts. */
  onStart: () => void;
  onClose: () => void;
}

export function GameSheet({ game, lang, t, groupSize, voted, votes, online, isHost, bots, onBots, rival, onRival, onVote, onStart, onClose }: Props) {
  // The sheet keeps showing the last game while it animates out.
  const last = useRef(game);
  if (game) last.current = game;
  const shown = game ?? last.current;

  const fits = !!shown && fitsGroup(shown, groupSize);
  const playable = !!shown && canStart(shown, groupSize);

  const counts = shown ? botChoices(shown, groupSize) : [];
  const at = counts.indexOf(bots.length);
  const resize = (count: number) => onBots([...bots, ...Array<BotLevel>(count).fill("normal")].slice(0, count));
  const levels = BOT_LEVELS.map((level): [BotLevel, string] => [level, t.botLevel[level]]);

  return (
    <Modal open={!!game} onClose={onClose} labelledBy="sheet-title">
      {shown && (
        <div className="sheet-game" style={gameColors(shown)}>
          <div className="sheet-top">
            <GameArt game={shown} />
          </div>
          <div className="sheet-body">
            <h2 id="sheet-title">{shown.name[lang]}</h2>
            <Chips items={gameChips(shown, t, groupSize, playable && isHost ? bots.length : undefined)} />
            <p>{shown.blurb[lang]}</p>
            {shown.steps && (
              <ol className="steps">
                {shown.steps[lang].map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            )}
            {playable && isHost && counts.length > 0 && !shown.noBots && (
              <div className="bots">
                {shown.rival && (
                  <div className="bot">
                    <span id="rival-level">{t.rival}</span>
                    <Segment labelledBy="rival-level" options={levels} value={rival} onChange={onRival} />
                  </div>
                )}
                <div className="bots-head">
                  <span className="control-label">{t.bots(bots.length)}</span>
                  <button type="button" aria-label={t.fewerBots} disabled={at <= 0} onClick={() => resize(counts[at - 1])}>
                    −
                  </button>
                  <button type="button" aria-label={t.moreBots} disabled={at >= counts.length - 1} onClick={() => resize(counts[at + 1])}>
                    +
                  </button>
                </div>
                {bots.map((level, i) => (
                  <div className="bot" key={i}>
                    <span id={`bot-${i}`}>
                      {BOT_NAME} {i + 1}
                    </span>
                    <Segment
                      labelledBy={`bot-${i}`}
                      options={levels}
                      value={level}
                      onChange={(next) => onBots(bots.map((old, j) => (j === i ? next : old)))}
                    />
                  </div>
                ))}
              </div>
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
