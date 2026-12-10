import { type Client, Room, ServerError } from "@colyseus/core";
import { type SchemaType, schema, t } from "@colyseus/schema";
import { BOT_LEVELS, GAMES, MATCH_RULES, ROOM_FULL, ROOM_MAX, SEAT_HOLD, type StartRequest, botLevels, canStart, cleanName } from "@frenzy/shared";
import { Match } from "./Match.ts";

const Player = schema(
  {
    name: t.string(),
    host: t.boolean(),
    connected: t.boolean(),
    votes: t.array("string"),
  },
  "Player"
);

const LobbyState = schema(
  {
    players: t.map(Player),
    game: t.string().default(""),
    bots: t.uint8().default(0),
  },
  "LobbyState"
);

/** One room per room code. It holds who is here, their votes and the game in progress. */
export class LobbyRoom extends Room<{ state: SchemaType<typeof LobbyState> }> {
  state = new LobbyState();
  /** The match in progress, if any. */
  private match?: Match<unknown, unknown>;

  onCreate() {
    // A phone sends about 30 inputs a second while playing.
    this.maxMessagesPerSecond = 90;

    this.onMessage("vote", (client, gameId: unknown) => {
      const votes = this.state.players.get(client.sessionId)?.votes;
      if (!votes || !GAMES.some((g) => g.id === gameId)) return;
      const at = votes.indexOf(gameId as string);
      if (at < 0) votes.push(gameId as string);
      else votes.splice(at, 1);
    });

    this.onMessage("name", (client, name: unknown) => {
      const player = this.state.players.get(client.sessionId);
      if (player && cleanName(name)) player.name = cleanName(name);
    });

    this.onMessage("start", (client, request: Partial<StartRequest> | null) => {
      const game = GAMES.find((g) => g.id === request?.game);
      const seats = this.state.players.size;
      const playable = game && MATCH_RULES[game.id] && canStart(game, seats);
      if (this.state.game || !this.state.players.get(client.sessionId)?.host || !game || !playable) return;
      const bots = botLevels(game, seats, request?.bots);
      this.state.game = game.id;
      this.state.bots = bots.length;
      const players = [...this.state.players.entries()].map(([id, p]) => ({ id, name: p.name }));
      const rival = BOT_LEVELS.find((level) => level === request?.rival) ?? "normal";
      this.match = new Match(this, MATCH_RULES[game.id], players, bots, rival, () => {
        this.match = undefined;
        this.state.game = "";
        this.state.bots = 0;
      });
    });

    this.onMessage("in", (client, message: unknown) => this.match?.input(client.sessionId, message));
    this.onMessage("sync", (client) => this.match?.announce(client));
    this.onMessage("ping", (client, sent: unknown) => client.send("pong", sent));
  }

  onDispose() {
    this.match?.stop();
  }

  onJoin(client: Client, options?: { name?: unknown }) {
    // Not `maxClients`: a full room would make the next joiner open a second room with the same code.
    if (this.state.players.size >= ROOM_MAX) throw new ServerError(ROOM_FULL, "room is full");
    const name = cleanName(options?.name);
    if (!name) throw new ServerError(400, "name is required");
    const player = new Player();
    player.name = name;
    player.host = this.state.players.size === 0;
    player.connected = true;
    this.state.players.set(client.sessionId, player);
  }

  onDrop(client: Client) {
    // A client whose join was refused also lands here; it has no seat to hold.
    const player = this.state.players.get(client.sessionId);
    if (!player) return;
    player.connected = false;
    this.match?.idle(client.sessionId);
    this.allowReconnection(client, SEAT_HOLD);
  }

  onReconnect(client: Client) {
    const player = this.state.players.get(client.sessionId);
    if (player) player.connected = true;
  }

  onLeave(client: Client) {
    const wasHost = this.state.players.get(client.sessionId)?.host;
    this.state.players.delete(client.sessionId);
    this.match?.remove(client.sessionId);
    if (!wasHost) return;
    const players = [...this.state.players.values()];
    const next = players.find((p) => p.connected) ?? players[0];
    if (next) next.host = true;
  }
}
