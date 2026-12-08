import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { registerHooks } from "node:module";
import { setTimeout as delay } from "node:timers/promises";
import { test } from "node:test";

registerHooks({ resolve(specifier, context, next) {
  return context.parentURL?.endsWith(".ts") && /^\.\/[^.]+$/.test(specifier) ? next(`${specifier}.ts`, context) : next(specifier, context);
} });
const { createRealtimeApi } = await import("../native/realtime-api.ts");
const { RealtimeBattle } = await import("../native/realtime-battle.ts");

function storage(value = null) {
  return { read: async () => value, write: async next => { value = next; } };
}

test("Android retries a network failure without changing guests and replaces expired guests only on confirmation", async () => {
  const calls = [];
  let refresh = "offline";
  const store = storage(JSON.stringify({ refreshToken: "previous-refresh" }));
  const session = userId => Response.json({ userId, name: userId, rating: 1000, accessToken: userId,
    accessExpiresAt: new Date(Date.now() + 120000).toISOString(), refreshToken: `refresh-${userId}` });
  let client = createRealtimeApi({ origin: "https://test.invalid", platform: "android", uuid: randomUUID, sessionStorage: store,
    async request(url, options) {
      calls.push([new URL(url).pathname, options.headers["Idempotency-Key"]]);
      if (url.endsWith("/refresh")) {
        if (refresh === "offline") throw new Error("network unavailable");
        if (refresh === "valid") return session("previous");
        return Response.json({ error: { code: "INVALID_REFRESH_TOKEN" } }, { status: 401 });
      }
      if (url.endsWith("/guest")) return session("new");
      return Response.json({ id: options.headers.Authorization.slice(7), name: "Guest", rating: 1000 });
    } });
  await assert.rejects(client.profile(), /network unavailable/);
  refresh = "valid";
  assert.equal((await client.profile()).userId, "previous");
  assert.equal(calls[0][1], calls[1][1]);
  client = createRealtimeApi({ origin: "https://test.invalid", platform: "android", uuid: randomUUID, sessionStorage: store,
    async request(url) {
      calls.push([new URL(url).pathname]);
      if (url.endsWith("/refresh")) return Response.json({ error: { code: "INVALID_REFRESH_TOKEN" } }, { status: 401 });
      return session("new");
    } });
  await assert.rejects(client.profile(), { code: "SESSION_EXPIRED" });
  await assert.rejects(client.startGuest(), { code: "SESSION_EXPIRED" });
  assert.equal(calls.some(([path]) => path.endsWith("/guest")), false);
  assert.equal(client.sessionExpired(), true);
  await client.replaceGuest();
  assert.equal(client.identity().userId, "new");
  assert.equal(client.sessionExpired(), false);
});

test("an offline leave survives restarts and reuses the persisted command until the server result", async () => {
  const room = { battleId: "battle", game: "reaction", capacity: 2, mode: "ranked" };
  const identity = { userId: "player", name: "Player", rating: 1000 };
  const store = storage(JSON.stringify({ room, userId: identity.userId, seq: 4 }));
  let socket;
  const commands = [];
  const api = { uuid: randomUUID, identity: () => identity, ticket: async () => ({ ticket: "fixture" }), connect() {
    socket = { readyState: 1, close() {}, send(wire) { commands.push(JSON.parse(wire)); } };
    return socket;
  } };
  const send = (type, payload) => socket.onmessage({ data: JSON.stringify({ v: 1, type, payload, battleId: room.battleId,
    serverSeq: commands.length + 1, serverTime: new Date().toISOString() }) });
  const snapshot = { phase: "active", game: "reaction", lastAcceptedClientSeq: 4, players: [{ userId: identity.userId }] };
  const match = new RealtimeBattle(api, store);
  match.setForeground(false);
  await match.restore();
  match.requestLeave();
  await delay(0);
  assert.equal(JSON.parse(await store.read()).leaving, true);
  const restored = new RealtimeBattle(api, store);
  await restored.restore();
  await delay(0);
  socket.onopen();
  send("battle.state", snapshot);
  await delay(0);
  const leave = commands.find(command => command.type === "battle.leave");
  assert.equal(leave.seq, 5);
  restored.setForeground(false);
  const reopened = new RealtimeBattle(api, store);
  await reopened.restore();
  await delay(0);
  socket.onopen();
  send("battle.state", snapshot);
  assert.deepEqual(commands.at(-1), leave);
  send("battle.finished", { resultId: "final", outcome: "win", winnerId: "rival", players: [] });
  await delay(0);
  assert.equal(reopened.getView().result.resultId, "final");
  assert.equal(await store.read(), null);
});
