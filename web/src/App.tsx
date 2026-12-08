import { GAMES, type Lang, ROOM_MAX, fitsGroup } from "@frenzy/shared";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { GameCard } from "./components/GameCard";
import { GameSheet } from "./components/GameSheet";
import { Segment } from "./components/Segment";
import { SettingsDialog } from "./components/SettingsDialog";
import { TEXT, type Theme } from "./lib/i18n";
import { roomCode, useStored } from "./lib/storage";

const THEME_COLOR = { light: "#fbf5e6", dark: "#0b0914" };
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
  const [shareState, setShareState] = useState<"share" | "copied" | "copyFail">("share");
  const shareReset = useRef(0);

  const lang = storedLang in TEXT ? storedLang : "id";
  const t = TEXT[lang];

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  useEffect(() => {
    if (theme === "system") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;

    const dark = matchMedia("(prefers-color-scheme: dark)");
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const apply = () => {
      const isDark = theme === "dark" || (theme === "system" && dark.matches);
      if (meta) meta.content = THEME_COLOR[isDark ? "dark" : "light"];
    };
    apply();
    dark.addEventListener("change", apply);
    return () => dark.removeEventListener("change", apply);
  }, [theme]);

  /** `animate` slides the cards to their new places; off when the sheet covers them. */
  const toggleVote = (id: string, animate = true) => {
    const next = votes.includes(id) ? votes.filter((v) => v !== id) : [...votes, id];
    const still = !animate || matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (still || !("startViewTransition" in document)) setVotes(next);
    else document.startViewTransition(() => flushSync(() => setVotes(next)));
  };

  const inviteUrl = () => {
    const url = new URL(location.href);
    url.searchParams.set("room", room);
    return url.href;
  };
  const flash = (state: "copied" | "copyFail") => {
    setShareState(state);
    clearTimeout(shareReset.current);
    shareReset.current = window.setTimeout(() => setShareState("share"), 1600);
  };
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl());
      flash("copied");
    } catch {
      flash("copyFail");
    }
  };
  const shareLink = async () => {
    if (!("share" in navigator)) return copyLink();
    try {
      await navigator.share({ title: "Frenzy", text: t.shareText, url: inviteUrl() });
    } catch (e) {
      if ((e as Error).name !== "AbortError") await copyLink();
    }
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
          <button type="button" className="room" aria-label={`${t.copyTitle}: ${room}`} onClick={copyLink}>
            <span className="room-label">{t.room}</span>
            <b>{room}</b>
          </button>
          <button type="button" className="profile" aria-label={t.settings} onClick={() => setSettingsOpen(true)}>
            {[...(name || "?")][0].toUpperCase()}
          </button>
        </div>
      </header>

      <main className="main">
        <div className="hero">
          <h1 className="title">
            <span className="hello">{t.greeting(name)}</span> {t.titleLead} <em>{t.titleAccent}</em>
          </h1>
          <span className="confetti" aria-hidden="true">
            <svg className="cf-star" viewBox="0 0 22 22">
              <path d="M11 1l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" />
            </svg>
            <svg className="cf-dot" viewBox="0 0 18 18">
              <circle cx="9" cy="9" r="9" />
            </svg>
            <svg className="cf-tri" viewBox="0 0 26 24">
              <path d="M13 1l12 22H1z" />
            </svg>
            <svg className="cf-wave" viewBox="0 0 44 14">
              <path d="M2 7q5-10 10 0t10 0 10 0 10 0" />
            </svg>
          </span>
        </div>

        <div className="bar">
          <div className="control">
            <span className="control-label" id="size-label">
              {t.size}
            </span>
            <Segment labelledBy="size-label" options={SIZES} value={groupSize} onChange={setGroupSize} />
          </div>
          <div className="control invite">
            <span className="control-label">{t.invite}</span>
            <button type="button" className="btn primary nub" onClick={shareLink}>
              {t[shareState]}
              <span className="nub-dot" aria-hidden="true">
                ↗
              </span>
            </button>
            <span className="sr" role="status">
              {shareState === "share" ? "" : t[shareState]}
            </span>
          </div>
        </div>

        <div id="game-list" className="grid" tabIndex={-1}>
          {games.map(({ game, index }) => (
            <GameCard
              key={game.id}
              game={game}
              index={index}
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
        onVote={() => openGame && toggleVote(openGame.id, false)}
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
