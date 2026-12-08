import { Server } from "@colyseus/core";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { LobbyRoom } from "./LobbyRoom.ts";

const port = Number(process.env.PORT ?? 2567);
const server = new Server({ transport: new WebSocketTransport(), greet: false });

// Everyone who joins with the same room code lands in the same room.
server.define("lobby", LobbyRoom).filterBy(["code"]);

// LATENCY=150 delays every message by that many milliseconds, to feel the game on a bad connection.
if (process.env.LATENCY) server.simulateLatency(Number(process.env.LATENCY));

await server.listen(port);
console.log(`Frenzy server listening on :${port}`);
