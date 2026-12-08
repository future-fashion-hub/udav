import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createRequire, registerHooks } from "node:module";
import { setTimeout as delay } from "node:timers/promises";

registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.endsWith(".ts") && /^\.\.?\/[^.]+$/.test(specifier)) {
      return next(`${specifier}.ts`, context);
    }
    return next(specifier, context);
  },
});

const { createRealtimeApi } = await import("../native/realtime-api.ts");
const { RealtimeBattle } = await import("../native/realtime-battle.ts");
const { onlineLitDigit, onlinePlayers, onlineStandings } = await import("../native/online-presentation.ts");
const { createOnlineStrokeDetector, onlineMotion } = await import("../native/use-realtime-battle.ts");
const require = createRequire(new URL("../native/package.json", import.meta.url));
const WebSocket = require("ws");
const apiOrigin = process.env.UDAV_TEST_API;
const webOrigin = process.env.UDAV_TEST_WEB_ORIGIN ?? apiOrigin;
const trace = process.env.UDAV_TEST_TRACE === "1";
assert(apiOrigin, "Set UDAV_TEST_API to the backend selected for the acceptance run.");

const memoryStorage = () => {
  let data = null;
  return { read: async () => data, write: async value => { data = value; } };
};

function testClient(platform = "android") {
  const sessionStorage = memoryStorage();
  const matchStorage = memoryStorage();
  const wires = [];
  const rejected = [];
  const tickets = [];
  let socket;
  let cookie = "";
  let droppedAck;
  let omitAck = false;
  let recoverFinalOverRest = false;
  function makeApi() {
    return createRealtimeApi({
      origin: apiOrigin, platform, uuid: randomUUID, sessionStorage,
      async request(url, options) {
        const headers = new Headers(options.headers);
        if (platform === "web") {
          headers.set("Origin", webOrigin);
          if (cookie) headers.set("Cookie", cookie);
        }
        const response = await fetch(url, { ...options, headers });
        const value = response.headers.get("Set-Cookie");
        if (value && platform === "web") {
          assert(/^udav_refresh=.*HttpOnly/i.test(value) && /; Secure/i.test(value) && /; SameSite=Lax/i.test(value),
            "web refresh cookie has its expected security attributes");
          cookie = value.split(";", 1)[0];
        }
        return response;
      },
      openSocket(url) {
        tickets.push(url);
        const socketForClient = new WebSocket(url, {
          origin: platform === "web" ? webOrigin : new URL(apiOrigin).origin,
        });
        socket = socketForClient;
        const send = socketForClient.send.bind(socketForClient);
        socketForClient.send = wire => {
          wires.push(wire);
          const action = JSON.parse(wire);
          if (trace && action.type === "battle.memory.press") console.log("press", action.seq, action.payload);
          if (omitAck && action.type === "battle.memory.press") {
            omitAck = false;
            droppedAck = action.id;
          }
          send(wire);
        };
        return {
          get readyState() { return socketForClient.readyState; },
          set onopen(listener) { socketForClient.on("open", listener); },
          set onclose(listener) { socketForClient.on("close", listener); },
          set onerror(listener) { socketForClient.on("error", listener); },
          set onmessage(listener) {
            socketForClient.on("message", buffer => {
              const data = buffer.toString();
              const event = JSON.parse(data);
              if (trace) {
                const { type, serverSeq, payload } = event;
                if (type === "battle.state") console.log("state", serverSeq, payload.round, payload.roundPhase, payload.players.map(player => player.entered));
                if (type === "battle.memory.flash") console.log("flash", serverSeq, payload.round, payload.index, payload.value);
                if (type === "battle.ack" || type === "battle.action_rejected") console.log(type, serverSeq, payload.seq, payload.code);
              }
              if (event.type === "battle.action_rejected") rejected.push(event.payload.code);
              if (event.type === "battle.finished" && recoverFinalOverRest) {
                socketForClient.terminate();
                return;
              }
              if (event.type === "battle.ack" && event.payload.actionId === droppedAck) {
                droppedAck = undefined;
                return;
              }
              listener({ data });
            });
          },
          send: wire => socketForClient.send(wire),
          close: () => socketForClient.close(),
        };
      },
    });
  }
  let api = makeApi();
  let match = new RealtimeBattle(api, matchStorage);
  const timer = setInterval(() => match.tick(), 100);
  timer.unref();
  return {
    get api() { return api; },
    get match() { return match; },
    wires, tickets, makeApi, rejected,
    close() { clearInterval(timer); match.leave(); },
    disconnect() { socket.terminate(); },
    async restartFromStorage() {
      match.setForeground(false);
      api = makeApi();
      match = new RealtimeBattle(api, matchStorage);
      assert(await match.restore(), "the persisted match can be reopened");
    },
    dropNextMemoryAck() { omitAck = true; },
    forceRestFinal() { recoverFinalOverRest = true; },
  };
}

async function until(predicate, description, timeout = 12000) {
  const end = performance.now() + timeout;
  while (performance.now() < end) {
    const value = predicate();
    if (value) return value;
    await delay(20);
  }
  throw new Error(`Timed out: ${description}`);
}

const roomView = client => client.match.getView();
const gameState = client => roomView(client).state;
const phase = client => gameState(client)?.roundPhase;
const commandCount = (client, type) => client.wires.filter(wire => JSON.parse(wire).type === type).length;
const self = client => roomView(client).self.userId;
const canPlay = client => roomView(client).connection === "connected";

async function sameResult(host, guests, room, expected) {
  const first = await until(() => roomView(host).result, "host receives final");
  for (const guest of guests) {
    const final = await until(() => roomView(guest).result, "guest receives final");
    assert.equal(first.resultId, final.resultId);
  }
  const reads = await Promise.all([host, ...guests].map(client => client.api.battle(room.battleId)));
  assert(reads.every(battle => battle.result?.resultId === first.resultId));
  assert.equal(first.outcome, expected);
  assert.equal(first.game, room.game);
  for (const player of first.players) {
    assert.equal(player.ratingAfter - player.ratingBefore, player.ratingDelta);
    if (room.mode === "friendly") assert.equal(player.ratingDelta, 0);
  }
  return first;
}

async function play(game, scenario) {
  if (process.env.UDAV_TEST_GAME && process.env.UDAV_TEST_GAME !== game) return;
  const host = testClient();
  const guest = testClient(game === "reaction" ? "web" : "android");
  try {
    await host.match.create(game, 2);
    const room = roomView(host).room;
    assert(room, roomView(host).error);
    assert.match(room.code, /^[A-Z2-7]{6}$/);
    assert.equal(room.rulesVersion, game === "shake" ? 2 : 1);
    await guest.match.join(room.code);
    assert.equal(roomView(guest).room?.game, game, roomView(guest).error);
    await until(() => [host, guest].every(client => canPlay(client) && gameState(client)?.players.filter(player => player.connected).length === 2),
      "both players subscribe");
    if (game === "reaction") {
      const outsider = testClient();
      try {
        await assert.rejects(outsider.api.join(room.code, randomUUID()), { code: "ROOM_FULL", status: 409 });
      } finally { outsider.close(); }
      const refreshed = await guest.makeApi().profile();
      assert.equal(refreshed.userId, self(guest), "web refresh keeps the account");
      const oldTicket = new WebSocket(host.tickets[0]);
      await new Promise((resolve, reject) => {
        oldTicket.once("open", () => { oldTicket.close(); reject(new Error("ticket was accepted a second time")); });
        oldTicket.once("unexpected-response", (_request, response) => {
          response.resume();
          try { assert.equal(response.statusCode, 401); resolve(); } catch (error) { reject(error); }
        });
        oldTicket.once("error", reject);
      });
      host.match.ready();
      await until(() => gameState(host)?.players.find(player => player.userId === self(host))?.ready, "host ready");
      const connections = host.tickets.length;
      host.disconnect();
      await until(() => host.tickets.length > connections && canPlay(host)
        && !gameState(host)?.players.find(player => player.userId === self(host))?.ready, "ready resets after disconnect");
    }
    if (game === "shake") {
      const before = commandCount(host, "battle.ready");
      host.match.setForeground(false);
      host.match.ready(room.battleId);
      assert.equal(commandCount(host, "battle.ready"), before, "ready waits while the app is backgrounded");
      host.match.setForeground(true);
      // A disconnect clears readiness on both sides. Wait for the partner to
      // see the restored readiness before pressing their own button.
      await until(() => gameState(guest)?.players.some(player => player.userId === self(host) && player.ready),
        "partner sees ready after reconnect");
    } else {
      host.match.ready();
    }
    guest.match.ready();
    await until(() => [host, guest].every(client => gameState(client)?.phase === "countdown"), "both clients count down");
    await until(() => [host, guest].every(client => gameState(client)?.phase === "active"), "both clients enter game");
    await scenario(host, guest, room);
    const refreshed = await host.makeApi().profile();
    assert.equal(refreshed.userId, self(host), "Android refresh keeps the account");
    console.log(`${game}: OK`);
  } catch (error) {
    for (const client of [host, guest]) {
      const view = roomView(client);
      console.error({
        game, phase: view.state?.phase, round: view.state?.round, roundPhase: view.state?.roundPhase,
        scores: view.state?.players.map(player => player.score), reason: view.roundResult?.reason,
        error: view.error, rejected: client.rejected,
      });
    }
    throw error;
  } finally {
    host.close();
    guest.close();
  }
}

await play("shake", async (host, guest, room) => {
  const detect = createOnlineStrokeDetector();
  assert.equal(detect(3, 0), undefined);
  assert.equal(detect(-3, 90), -1);
  assert.equal(detect(3, 230), undefined);
  assert.equal(detect(3, 280), 1);
  assert.equal(detect(3, 310), undefined);
  assert.equal(detect(-1, 500), undefined);
  assert.equal(detect(-3, 520), -1);
  let feed = onlineMotion(host.match.stroke);
  let direction = 1;
  feed(-3, null, 0);
  async function stroke() {
    feed(direction * 3, null, 0);
    direction = -direction;
    await delay(205);
  }
  for (let index = 0; index < 5; index++) await stroke();
  await until(() => gameState(guest)?.players.some(player => player.userId === self(host) && player.progress > 15), "two authoritative progress bars");
  const before = host.tickets.length;
  const userId = self(host);
  await host.restartFromStorage();
  await until(() => host.tickets.length > before && canPlay(host) && gameState(host)?.phase === "active", "active reconnection", 8500);
  assert.equal(self(host), userId);
  assert.equal(roomView(host).room.battleId, room.battleId);
  feed = onlineMotion(host.match.stroke);
  feed(-direction * 3, null, 0);
  for (let index = 0; index < 30 && !roomView(host).result; index++) await stroke();
  const result = await sameResult(host, [guest], room, "win");
  assert.equal(result.winnerId, self(host));
  assert.deepEqual(new Set(host.wires.flatMap(wire => JSON.parse(wire).payload?.strokes?.map(stroke => stroke.direction) ?? [])), new Set([1, -1]));
});

await play("reaction", async (host, guest, room) => {
  await until(() => phase(host) === "wait", "reaction wait");
  host.match.press();
  await until(() => roomView(guest).roundResult?.reason === "false_start", "server detects false start");
  await until(() => roomView(host).roundResult?.reason === "timeout", "server times out second round");
  await until(() => phase(guest) === "signal" && gameState(guest).round === 3, "third round signal");
  guest.match.press();
  const result = await sameResult(host, [guest], room, "win");
  assert.equal(result.winnerId, self(guest));
  if (process.env.UDAV_TEST_PROGRESS === "1") {
    assert.equal(room.mode, "ranked");
    const winner = result.players.find(player => player.userId === self(guest));
    assert(winner.ratingDelta > 0);
    const [profile, leaderboard, history, publicProfile] = await Promise.all([
      guest.api.getProfile(), guest.api.leaderboard(), guest.api.history(), host.api.publicProfile(self(guest)),
    ]);
    assert.equal(profile.rating, winner.ratingAfter);
    assert.equal(leaderboard.self.rating, winner.ratingAfter);
    assert.equal(publicProfile.stats.wins, 1);
    assert(history.items.some(item => item.id === room.battleId && item.outcome === "win" && item.ratingDelta === winner.ratingDelta));
    let collection;
    for (let attempt = 0; attempt < 20; attempt++) {
      collection = await guest.api.achievements();
      if (collection.items.some(item => item.state === "unlocked")) break;
      await delay(500);
    }
    assert.equal(collection.items.length, 37);
    const unlocked = collection.items.find(item => item.state === "unlocked");
    assert(unlocked, "a completed match unlocks an achievement");
    const saved = await guest.api.updateShowcase({ achievementIds: [unlocked.achievementId], version: collection.showcase.version });
    assert.deepEqual((await guest.api.achievements()).showcase, saved);
    await assert.rejects(guest.api.updateShowcase(collection.showcase), { status: 409, code: "SHOWCASE_VERSION_CONFLICT" });
    const cleared = await guest.api.updateShowcase({ achievementIds: [], version: saved.version });
    assert.deepEqual(cleared.achievementIds, []);
    console.log("ranked rating, history, unlocked achievement and versioned showcase: OK");
  }
});

await play("memory", async (host, guest, room) => {
  const flashes = new Map();
  const unsubscribe = host.match.subscribe(() => {
    const flash = gameState(host)?.flash;
    if (flash) flashes.set(`${flash.round}/${flash.index}`, flash.value);
  });
  try {
    await until(() => phase(host) === "input", "memory input");
    assert.equal(gameState(host).flash, undefined);
    assert.equal(gameState(host).length, 3);
    host.dropNextMemoryAck();
    for (let index = 0; index < 3; index++) {
      const value = flashes.get(`1/${index}`);
      assert(value >= 1 && value <= 4);
      host.match.press(value);
      await until(() => !roomView(host).inputPending, "memory action cleared");
    }
    await until(() => roomView(host).roundResult?.reason === "completed"
      && roomView(host).roundResult?.winnerId === self(host), "all three memory digits accepted");
    const presses = host.wires.filter(wire => JSON.parse(wire).type === "battle.memory.press");
    assert.equal(presses[0], presses[1], "lost ACK is retried with the exact original frame");
    await until(() => phase(host) === "watch" && gameState(host).round === 2 && gameState(host).flash, "second round flash");
    const ticketCount = guest.tickets.length;
    guest.disconnect();
    await until(() => guest.tickets.length > ticketCount && canPlay(guest) && gameState(guest).round === 2, "resume current memory round");
    await until(() => phase(guest) === "input", "resume memory input");
    const state = gameState(guest);
    assert.equal(onlineLitDigit(state, guest.match.serverNow()), null);
    const previous = commandCount(guest, "battle.memory.press");
    const correct = flashes.get("2/0");
    assert(correct >= 1 && correct <= 4, "observe the first value in round two");
    guest.forceRestFinal();
    guest.match.press(correct === 1 ? 2 : 1);
    assert.equal(commandCount(guest, "battle.memory.press"), previous + 1);
    const result = await sameResult(host, [guest], room, "win");
    assert.equal(result.winnerId, self(host));
    assert.deepEqual(host.rejected, []);
  } finally { unsubscribe(); }
});

if (!process.env.UDAV_TEST_GAME || process.env.UDAV_TEST_GAME === "group") {
  const host = testClient();
  const guest = testClient("web");
  const returning = testClient();
  const exiting = testClient();
  const outsider = testClient();
  const members = [host, guest, returning, exiting];
  try {
    await host.match.create("shake", 4);
    const room = roomView(host).room;
    assert(room, roomView(host).error);
    assert.equal(room.capacity, 4);
    assert.equal(room.rulesVersion, 3);
    if (process.env.UDAV_TEST_BASELINE_CAPACITIES === "1") {
      for (const game of ["reaction", "memory"]) {
        await assert.rejects(outsider.api.create(game, 4, randomUUID()), { code: "INVALID_ROOM_CAPACITY", status: 400 });
      }
    }
    await until(() => canPlay(host), "host connects with three vacant seats");
    host.match.ready();
    await until(() => gameState(host)?.players[0]?.ready, "host can ready before the room fills");
    assert.equal(gameState(host).phase, "waiting");

    for (const member of members.slice(1)) await member.match.join(room.code);
    await assert.rejects(outsider.api.join(room.code, randomUUID()), { code: "ROOM_FULL", status: 409 });
    await until(() => members.every(client => gameState(client)?.players.filter(player => player.connected).length === 4),
      "all four peers see the full roster");
    assert.deepEqual(gameState(host).players.map(player => player.userId), members.map(self));
    for (const member of members.slice(1, -1)) member.match.ready();
    await until(() => gameState(host)?.players.filter(player => player.ready).length === 3, "three players ready");
    assert.equal(gameState(host).phase, "waiting");
    exiting.match.ready();
    await until(() => members.every(client => gameState(client)?.phase === "active"), "game starts after all four ready");

    const returningId = self(returning);
    const tickets = returning.tickets.length;
    await returning.restartFromStorage();
    await until(() => returning.tickets.length > tickets && canPlay(returning) && gameState(returning)?.phase === "active",
      "resume four-player battle after reconnect");
    assert.equal(self(returning), returningId);
    assert.equal(gameState(returning).capacity, 4);
    const exitId = self(exiting);
    exiting.close();
    await until(() => gameState(guest)?.players.some(player => player.userId === exitId && player.eliminated),
      "leaving eliminates a single player");
    assert.equal(gameState(guest).phase, "active");

    host.match.stroke(1);
    await delay(215);
    host.match.stroke(1);
    await delay(215);
    assert.equal(commandCount(host, "battle.strokes"), 1, "v3 filters repeated directions locally");
    for (let index = 0; index < 27 && !roomView(host).result; index++) {
      host.match.stroke(index % 2 ? 1 : -1);
      await delay(205);
    }
    const result = await sameResult(host, [guest, returning], room, "win");
    assert.equal(result.winnerId, self(host));
    assert.deepEqual(new Set(result.players.map(player => player.userId)), new Set([...members.slice(0, -1).map(self), exitId]));
    const standings = onlineStandings(result, onlinePlayers(room, gameState(host).players, roomView(host).self, result));
    assert.equal(standings.length, 4);
    assert.equal(standings[0].player.local, true);
    assert.equal(standings[0].metric, "100%");
    assert.equal(standings.at(-1).player.userId, exitId);
    console.log("shake capacity 4, restore, elimination, standings: OK");
  } finally { for (const client of [...members, outsider]) client.close(); }
}

if (process.env.UDAV_TEST_GAME === "android-group") {
  const owner = testClient();
  try {
    for (const game of ["shake", "reaction", "memory"]) {
      for (const size of [2, 3, 4]) {
        const room = await owner.api.create(game, size, randomUUID());
        assert.equal(room.capacity, size);
        assert.equal(room.game, game);
      }
    }
  } finally { owner.close(); }

  for (const [game, size] of [["reaction", 3], ["memory", 4]]) {
    const players = Array.from({ length: size }, () => testClient());
    const [host, ...others] = players;
    try {
      await host.match.create(game, size);
      const room = roomView(host).room;
      assert(room, roomView(host).error);
      for (const player of others) {
        await player.match.join(room.code);
        assert.equal(roomView(player).room?.game, game);
        assert.equal(roomView(player).room?.capacity, size);
      }
      await until(() => players.every(player => canPlay(player) && gameState(player)?.players.length === size), "all players in the lobby");
      for (const player of players.slice(0, -1)) player.match.ready();
      await until(() => gameState(host)?.players.filter(player => player.ready).length === size - 1, "waiting for last player");
      assert.equal(gameState(host).phase, "waiting");
      players.at(-1).match.ready();
      await until(() => players.every(player => gameState(player)?.phase === "active"), "group starts");
      const offline = others[0];
      const id = self(offline);
      offline.match.setForeground(false);
      offline.match.requestLeave();
      assert.equal(roomView(offline).leaving, true);
      offline.match.setForeground(true);
      if (others.length > 1) {
        await until(() => gameState(host)?.players.some(player => player.userId === id && player.eliminated), "offline leave reaches server");
        for (const player of others.slice(1)) player.match.requestLeave();
      }
      const result = await until(() => roomView(host).result, "server final after group exits");
      assert.equal(result.winnerId, self(host));
      assert.equal((await host.api.battle(room.battleId)).result.resultId, result.resultId);
      console.log(`${game} capacity ${size}, readiness, offline leave and server final: OK`);
    } finally { players.forEach(player => player.close()); }
  }
}

if (apiOrigin.startsWith("https:") && (!process.env.UDAV_TEST_GAME || process.env.UDAV_TEST_GAME === "demo")) {
  process.env.EXPO_PUBLIC_API_URL = apiOrigin;
  const { api, readEvent } = await import("../native/mvp-api.ts");
  const [host, guest] = await Promise.all([api.guest(randomUUID()), api.guest(randomUUID())]);
  const room = await api.room(host);
  assert.equal((await api.room(guest, room.code)).id, room.id);
  const tickets = await Promise.all([api.ticket(host, room.id), api.ticket(guest, room.id)]);
  const sockets = tickets.map(({ ticket }) => api.socket(ticket));
  const latest = [];
  const starts = [];
  const send = (socket, type, extras = {}) => socket.send(JSON.stringify({ v: 1, type, battleId: room.id, ...extras }));
  for (const [index, socket] of sockets.entries()) {
    socket.onmessage = message => {
      const event = readEvent(message.data, room.id);
      if (!event) return;
      latest[index] = event;
      if (event.type === "battle.state" && event.payload.startsAt) {
        starts[index] = performance.now() + Date.parse(event.payload.startsAt) - Date.parse(event.serverTime);
      }
    };
  }
  try {
    await until(() => sockets.every((_, index) => latest[index]?.payload.players?.length === 2), "legacy subscription");
    for (const socket of sockets) send(socket, "battle.ready");
    await until(() => sockets.every((_, index) => latest[index]?.payload.phase === "active"), "legacy countdown");
    for (let n = 1; n <= 27 && latest[0]?.type !== "battle.finished"; n++) {
      send(sockets[0], "battle.strokes", {
        id: randomUUID(), seq: n,
        payload: { strokes: [{ n, elapsedMs: Math.max(0, Math.round(performance.now() - starts[0])), direction: n % 2 ? 1 : -1 }] },
      });
      await delay(205);
    }
    await until(() => sockets.every((_, index) => latest[index]?.type === "battle.finished"), "legacy final");
    assert(sockets.every((_, index) => latest[index].payload.winnerId === host.userId));
    console.log("legacy /v1/demo: OK");
  } finally {
    for (const socket of sockets) socket.close();
  }
}
