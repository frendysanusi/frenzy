import { ROOM_MAX, type RoomPlayer } from "@frenzy/shared";
import type { Text } from "../lib/i18n";
import type { RoomStatus } from "../lib/room";

interface Props {
  players: RoomPlayer[];
  me: string;
  status: RoomStatus;
  t: Text;
}

export function Roster({ players, me, status, t }: Props) {
  const empty = Math.max(ROOM_MAX - players.length, 0);

  return (
    <div className="control roster">
      <span className="control-label" id="roster-label">
        {t.inRoom(players.length, ROOM_MAX)}
        <span className={`conn is-${status}`} role="status">
          {t.conn[status]}
        </span>
      </span>
      <ul className="seats" aria-labelledby="roster-label">
        {players.map((p) => (
          <li key={p.id} className={`seat${p.connected ? "" : " is-away"}${p.id === me ? " is-me" : ""}`}>
            <span className="seat-face" aria-hidden="true">
              {[...p.name][0]?.toUpperCase()}
              {p.host && <span className="seat-host">★</span>}
            </span>
            <span className="seat-name">{p.name}</span>
            <span className="sr">
              {[p.id === me && t.you, p.host && t.host, !p.connected && t.away].filter(Boolean).join(", ")}
            </span>
          </li>
        ))}
        {Array.from({ length: empty }, (_, i) => (
          <li key={i} className="seat is-empty" aria-hidden="true">
            <span className="seat-face">+</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
