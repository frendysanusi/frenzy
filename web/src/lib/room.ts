import { ROOM_FULL, type RoomMessage, type RoomView } from "@frenzy/shared";
import type { Room } from "@colyseus/sdk";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { read, write } from "./storage";

export type RoomStatus = "connecting" | "online" | "reconnecting" | "offline" | "full";

const SERVER_URL: string =
  import.meta.env.VITE_SERVER_URL ?? `${location.protocol === "https:" ? "wss" : "ws"}://${location.hostname}:2567`;
const RETRY_MS = 3000;

// The server's schema objects are turned into plain data for React.
const toView = (state: any): RoomView => ({
  players: [...state.players.entries()].map(([id, p]: [string, any]) => ({
    id,
    name: p.name,
    host: p.host,
    connected: p.connected,
    votes: [...p.votes],
  })),
  game: state.game ?? "",
  bots: state.bots ?? 0,
});

const cardOrderKey = (view: RoomView | null) => JSON.stringify(view?.players.map((p) => p.votes));

/** Joins the room for `code` once there is a name, and keeps trying while the server is away. */
export function useRoom(code: string, name: string) {
  const [status, setStatus] = useState<RoomStatus>("connecting");
  const [view, setView] = useState<RoomView | null>(null);
  const [me, setMe] = useState("");
  const [joined, setJoined] = useState<Room | null>(null);
  const room = useRef<Room | null>(null);
  const latest = useRef({ name, view });
  latest.current = { name, view };
  const hasName = !!name;

  useEffect(() => {
    if (!hasName) return;
    let stopped = false;
    let retry = 0;

    const show = (next: RoomView) => {
      // Cards slide to their new places when votes change, unless a dialog covers them.
      const slide =
        cardOrderKey(next) !== cardOrderKey(latest.current.view) &&
        "startViewTransition" in document &&
        !document.querySelector("dialog[open]") &&
        !matchMedia("(prefers-reduced-motion: reduce)").matches;
      // `ready` rejects when a newer update replaces this slide, which is fine.
      if (slide) document.startViewTransition(() => flushSync(() => setView(next))).ready.catch(() => {});
      else setView(next);
    };
    // Losing a room we were in is a reconnect; failing to reach the server at all is an outage.
    const away = (lost: boolean) => {
      room.current = null;
      setJoined(null);
      if (stopped) return;
      setStatus(lost ? "reconnecting" : "offline");
      if (!lost) setView(null);
      retry = window.setTimeout(connect, lost ? 500 : RETRY_MS);
    };

    const connect = async () => {
      try {
        const { Client } = await import("@colyseus/sdk");
        if (stopped) return;
        const client = new Client(SERVER_URL);
        const seat = read<{ code: string; token: string } | null>("seat", null);
        // A reloaded tab takes its held seat back; anything else joins fresh.
        const joined: Room =
          (seat?.code === code && (await client.reconnect(seat.token).catch(() => null))) ||
          (await client.joinOrCreate("lobby", { code, name: latest.current.name }));
        if (stopped) return void joined.leave();

        room.current = joined;
        setJoined(joined);
        write("seat", { code, token: joined.reconnectionToken });
        setMe(joined.sessionId);
        setStatus("online");
        joined.send("name", latest.current.name);
        joined.onStateChange((state) => show(toView(state)));
        // Game messages are read by the game screen; this keeps the SDK quiet until it has loaded.
        joined.onMessage("*", () => {});
        joined.onDrop(() => setStatus("reconnecting"));
        joined.onReconnect(() => setStatus("online"));
        joined.onLeave(() => away(true));
      } catch (e) {
        if ((e as { code?: number }).code === ROOM_FULL) setStatus("full");
        else away(false);
      }
    };

    setStatus("connecting");
    connect();
    return () => {
      stopped = true;
      clearTimeout(retry);
      room.current?.leave();
      room.current = null;
    };
  }, [code, hasName]);

  useEffect(() => {
    if (name) room.current?.send("name", name);
  }, [name]);

  const send = (type: RoomMessage, value: unknown) => room.current?.send(type, value);
  return { status, view, me, send, room: joined };
}
