import { GAMES, type Lang, ROOM_MAX, fitsGroup } from "@frenzy/shared";
import { useEffect, useState } from "react";
import { GameCard } from "./components/GameCard";
import { GameSheet } from "./components/GameSheet";
import { Segment } from "./components/Segment";
import { SettingsDialog } from "./components/SettingsDialog";
import { TEXT, type Theme } from "./lib/i18n";
import { roomCode, useStored } from "./lib/storage";

const SIZES: [number, string][] = Array.from({ length: ROOM_MAX }, (_, i) => [i + 1, String(i + 1)]);

export function App() {
  const [name, setName] = useStored("name", "");
  const [storedSize, setGroupSize] = useStored("size", 2);
  const groupSize = Math.min(Math.max(storedSize, 1), ROOM_MAX);
  const [storedLang, setLang] = useStored<Lang>("lang", "id");
  const [theme, setTheme] = useStored<Theme>("theme", "system");
  const [votes, setVotes] = useStored<string[]>("votes", []);
  const [room] = useState(roomCode);
  const [openId, setOpenId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(!name);
  const [copyState, setCopyState] = useState<"copy" | "copied" | "copyFail">("copy");

  const lang = storedLang in TEXT ? storedLang : "id";
  const t = TEXT[lang];

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  useEffect(() => {
    if (theme === "system") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
  }, [theme]);

  const toggleVote = (id: string) => setVotes(votes.includes(id) ? votes.filter((v) => v !== id) : [...votes, id]);

  const copyLink = async () => {
    const url = new URL(location.href);
    url.searchParams.set("room", room);
    try {
      await navigator.clipboard.writeText(url.href);
      setCopyState("copied");
    } catch {
      setCopyState("copyFail");
    }
    setTimeout(() => setCopyState("copy"), 1600);
  };

  const rank = (id: string, index: number) =>
    (fitsGroup(GAMES[index], groupSize) ? 0 : 2) + (votes.includes(id) ? 0 : 1);
  const games = GAMES.map((game, index) => ({ game, index })).sort(
    (a, b) => rank(a.game.id, a.index) - rank(b.game.id, b.index) || a.index - b.index
  );
  const openGame = GAMES.find((g) => g.id === openId) ?? null;

  return (
    <>
      <a className="skip" href="#game-list">
        {t.skip}
      </a>

      <header className="top">
        <span className="logo">
          <img src="/logo.svg" alt="" width={32} height={32} />
          Frenzy
        </span>
        <div className="top-actions">
          <button type="button" className="room" title={t.copyTitle} onClick={copyLink}>
            <span className="room-label">{t.room}</span>
            <b>{room}</b>
            <span className="room-copy">{t[copyState]}</span>
          </button>
          <button type="button" className="profile" aria-label={t.settings} onClick={() => setSettingsOpen(true)}>
            {[...(name || "?")][0].toUpperCase()}
          </button>
        </div>
      </header>

      <main className="main">
        <h1 className="title">
          {t.greeting(name)}
          <br />
          {t.title2}
        </h1>

        <div className="control">
          <span className="control-label" id="size-label">
            {t.size}
          </span>
          <Segment labelledBy="size-label" options={SIZES} value={groupSize} onChange={setGroupSize} />
        </div>

        <div id="game-list" className="grid" tabIndex={-1}>
          {games.map(({ game }) => (
            <GameCard
              key={game.id}
              game={game}
              lang={lang}
              t={t}
              groupSize={groupSize}
              voted={votes.includes(game.id)}
              onOpen={() => setOpenId(game.id)}
              onVote={() => toggleVote(game.id)}
            />
          ))}
        </div>
      </main>

      <footer className="footer">© 2026 · {t.madeBy}</footer>

      <GameSheet
        game={openGame}
        lang={lang}
        t={t}
        groupSize={groupSize}
        room={room}
        voted={!!openGame && votes.includes(openGame.id)}
        onVote={() => openGame && toggleVote(openGame.id)}
        onClose={() => setOpenId(null)}
      />

      <SettingsDialog
        open={settingsOpen}
        t={t}
        name={name}
        theme={theme}
        lang={lang}
        onName={setName}
        onTheme={setTheme}
        onLang={setLang}
        onClose={() => setSettingsOpen(false)}
      />
    </>
  );
}
