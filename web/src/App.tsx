import { type BotLevel, GAMES, type Lang, ROOM_MAX, botLevels, fitsGroup } from "@frenzy/shared";
import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { GameCard } from "./components/GameCard";
import { GameSheet } from "./components/GameSheet";
import { Roster } from "./components/Roster";
import { SettingsDialog } from "./components/SettingsDialog";
import { TEXT, type Theme } from "./lib/i18n";
import { useRoom } from "./lib/room";
import { freshCode, roomCode, useStored } from "./lib/storage";

// Three.js and each game load only when a match starts, so the lobby stays light.
const SCREENS: Record<string, ReturnType<typeof lazy<typeof import("./games/oshikura").default>>> = {
  oshikura: lazy(() => import("./games/oshikura")),
  mikoshi: lazy(() => import("./games/mikoshi")),
  spot: lazy(() => import("./games/spot")),
};

const THEME_COLOR = { light: "#fbf5e6", dark: "#0b0914" };

export function App() {
  const [name, setName] = useStored("name", "");
  const [storedLang, setLang] = useStored<Lang>("lang", "id");
  const [theme, setTheme] = useStored<Theme>("theme", "system");
  const [botPick, setBotPick] = useStored<BotLevel[]>("bots", []);
  const [rival, setRival] = useStored<BotLevel>("rival", "normal");
  const [room] = useState(roomCode);
  const { status, view, me, send, room: joined } = useRoom(room, name);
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

  // Until the room answers, the lobby shows this player alone.
  const players = view?.players ?? (name ? [{ id: "", name, host: false, connected: false, votes: [] }] : []);
  const self = players.find((p) => p.id === me);
  const groupSize = Math.max(players.length, 1);
  const online = status === "online";
  const votesFor = (id: string) => players.filter((p) => p.votes.includes(id)).length;
  const voted = (id: string) => !!self?.votes.includes(id);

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

  // Games the group fits come first, then the most voted.
  const rank = (id: string, index: number) => (fitsGroup(GAMES[index], groupSize) ? 0 : ROOM_MAX + 1) - votesFor(id);
  const games = GAMES.map((game, index) => ({ game, index })).sort(
    (a, b) => rank(a.game.id, a.index) - rank(b.game.id, b.index) || a.index - b.index
  );
  const openGame = GAMES.find((g) => g.id === openId) ?? null;
  // The host's last bot setup, as far as it still suits this game and group.
  const bots = openGame ? botLevels(openGame, groupSize, botPick) : [];

  const Screen = SCREENS[view?.game ?? ""];
  if (Screen && joined) {
    return (
      <Suspense fallback={<p className="osh osh-note">{t.game.loading}</p>}>
        <Screen room={joined} me={me} t={t} />
      </Suspense>
    );
  }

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
          <Roster players={players} me={me} status={status} t={t} />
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

        {status === "full" && (
          <p className="notice">
            {t.roomFull(room, ROOM_MAX)}
            <a className="btn" href={`?room=${freshCode()}`}>
              {t.newRoom}
            </a>
          </p>
        )}

        <div id="game-list" className="grid" tabIndex={-1}>
          {games.map(({ game, index }) => (
            <GameCard
              key={game.id}
              game={game}
              index={index}
              lang={lang}
              t={t}
              groupSize={groupSize}
              voted={voted(game.id)}
              votes={votesFor(game.id)}
              canVote={online}
              onOpen={() => setOpenId(game.id)}
              onVote={() => send("vote", game.id)}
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
        voted={!!openGame && voted(openGame.id)}
        votes={openGame ? votesFor(openGame.id) : 0}
        online={online}
        isHost={!!self?.host}
        bots={bots}
        onBots={setBotPick}
        rival={rival}
        onRival={setRival}
        onVote={() => openGame && send("vote", openGame.id)}
        onStart={() => openGame && send("start", { game: openGame.id, bots, rival })}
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
