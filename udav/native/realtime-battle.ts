import type { Game } from "./mini-battle";
import { onlineError, RealtimeApiError, type Battle, type Flash, type Identity, type RealtimeApi, type Result, type Room, type Snapshot, type Storage } from "./realtime-api";

type Stroke = { n: number; elapsedMs: number; direction: 1 | -1 };
type RoundResult = { round: number; winnerId: string | null; reason: string; scores: Record<string, number> };
type MatchRecord = {
  room: Room; userId: string; seq: number;
  stroke?: Stroke;
  leaving?: boolean;
  leaveCommand?: { id: string; seq: number };
};
type Connection = "connecting" | "connected" | "reconnecting" | "offline";
type Command = "battle.ready" | "battle.strokes" | "battle.reaction.tap" | "battle.memory.press" | "battle.leave";
type Pending = {
  id: string; wire: string; type: Command; context: string;
  until: number; retryAt: number; tries: number; acknowledged: boolean;
  memoryIndex?: number;
};
type View = {
  room?: Room; self?: Identity; state?: Snapshot; result?: Result; roundResult?: RoundResult;
  connection: Connection; busy: boolean; inputPending: boolean; readyPending: boolean; error: string;
  leaving?: boolean;
};

const emptyView: View = { connection: "offline", busy: false, inputPending: false, readyPending: false, error: "" };
const terminalRoomErrors = ["ROOM_NOT_FOUND", "SESSION_CHANGED"];
const actionContext = (state: Snapshot | undefined) => state
  ? `${state.phase}/${state.round ?? ""}/${state.roundPhase ?? ""}` : "";

export class RealtimeBattle {
  private listeners = new Set<() => void>();
  private view: View = emptyView;
  private saved?: MatchRecord;
  private actualWrite = Promise.resolve();
  private foreground = true;
  private epoch = 0;
  private socket?: WebSocket;
  private reconnect?: ReturnType<typeof setTimeout>;
  private deadline?: ReturnType<typeof setTimeout>;
  private retries = 0;
  private lastServerSeq = -1;
  private clock?: { server: number; received: number };
  private start = 0;
  private pending = new Map<string, Pending>();
  private readyRoomId?: string;
  private strokes: Stroke[] = [];
  private entry?: { value: string; key: string };
  private entryVersion = 0;
  private leaveWritePending = false;
  private leaveRetryAt = 0;
  private leaveAcknowledged = false;

  constructor(private api: RealtimeApi, private storage: Storage) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  getView = () => this.view;

  private publish(fields: Partial<View>) {
    this.view = { ...this.view, ...fields };
    this.listeners.forEach(listener => listener());
  }

  private persist() {
    const body = this.saved ? JSON.stringify(this.saved) : null;
    this.actualWrite = this.actualWrite.catch(() => {}).then(() => this.storage.write(body));
    void this.actualWrite.catch(() => this.publish({ error: "Не удалось сохранить данные для восстановления партии." }));
    return this.actualWrite;
  }

  async restore() {
    const epoch = this.epoch;
    if (this.view.room) return true;
    try {
      const raw = await this.storage.read();
      if (!raw || epoch !== this.epoch || this.view.room) return false;
      const saved = JSON.parse(raw) as MatchRecord;
      if (!saved.room?.battleId || !saved.userId || !Number.isSafeInteger(saved.seq)) return false;
      this.saved = saved;
      this.publish({ room: saved.room, leaving: saved.leaving, connection: "connecting" });
      this.reconnectNow();
      return true;
    } catch (error) {
      this.publish({ error: onlineError(error) });
      return false;
    }
  }

  create = (game: Game, capacity: number) => this.enter({ game, capacity });

  join = (code: string) => this.enter({ code: code.trim().toUpperCase() });

  private async enter(request: { game: Game; capacity: number } | { code: string }) {
    if (this.view.busy || this.view.room) return;
    if ("code" in request && !/^[A-Z2-7]{6}$/.test(request.code)) {
      this.publish({ error: onlineError(new RealtimeApiError(400, "INVALID_ROOM_CODE")) });
      return;
    }
    const attempt = ++this.entryVersion;
    this.publish({ busy: true, error: "" });
    const value = "code" in request ? `join/${request.code}` : `create/${request.game}/${request.capacity}`;
    if (this.entry?.value !== value) this.entry = { value, key: this.api.uuid() };
    const { key } = this.entry;
    try {
      const room = "code" in request ? await this.api.join(request.code, key)
        : await this.api.create(request.game, request.capacity, key);
      const self = this.api.identity();
      if (attempt !== this.entryVersion || !self) return;
      this.entry = undefined;
      if (Date.parse(room.expiresAt) <= Date.now()) throw new RealtimeApiError(404, "ROOM_NOT_FOUND");
      this.saved = { room, userId: self.userId, seq: 0 };
      this.persist();
      this.publish({ room, self, connection: "connecting" });
      this.reconnectNow();
    } catch (error) {
      if (attempt !== this.entryVersion) return;
      if (error instanceof RealtimeApiError && error.status >= 400 && error.status < 500) this.entry = undefined;
      this.publish({ error: onlineError(error) });
    } finally {
      if (attempt === this.entryVersion) this.publish({ busy: false });
    }
  }

  setError = (error: string) => this.publish({ error });

  setForeground(foreground: boolean) {
    if (this.foreground === foreground) return;
    this.foreground = foreground;
    if (foreground) this.reconnectNow();
    else {
      this.disconnect();
      if (this.view.room && !this.view.result) this.publish({ connection: "reconnecting" });
    }
  }

  reconnectNow = () => {
    if (!this.view.room || this.view.result || !this.foreground) return;
    this.retries = 0;
    this.disconnect();
    this.publish({ error: "", connection: this.view.state ? "reconnecting" : "connecting" });
    void this.connect();
  };

  private disconnect() {
    this.epoch++;
    clearTimeout(this.reconnect);
    clearTimeout(this.deadline);
    const socket = this.socket;
    this.socket = undefined;
    this.leaveRetryAt = 0;
    socket?.close();
    this.strokes = [];
  }

  private async connect() {
    const room = this.view.room;
    if (!room || this.view.result || !this.foreground) return;
    const epoch = ++this.epoch;
    let socket: WebSocket | undefined;
    const disconnected = () => {
      if (epoch !== this.epoch || this.view.result) return;
      this.disconnect();
      this.publish({ connection: "reconnecting" });
      this.reconnect = setTimeout(() => void this.connect(), Math.min(250 * 2 ** this.retries++, 2500));
      void this.readResult(room, this.epoch);
    };
    try {
      const { ticket } = await this.api.ticket();
      if (epoch !== this.epoch) return;
      const self = this.api.identity();
      if (self?.userId !== this.saved?.userId) throw new RealtimeApiError(401, "SESSION_CHANGED");
      this.publish({ self });
      this.lastServerSeq = -1;
      socket = this.api.connect(ticket);
      this.socket = socket;
      const current = socket;
      this.deadline = setTimeout(disconnected, 3000);
      current.onopen = () => {
        if (epoch !== this.epoch) return;
        this.requestSnapshot();
      };
      current.onmessage = event => {
        if (epoch === this.epoch) this.receive(event.data, room.battleId, disconnected);
      };
      current.onclose = disconnected;
      current.onerror = disconnected;
    } catch (error) {
      if (epoch !== this.epoch) return;
      if (error instanceof RealtimeApiError && ["SESSION_EXPIRED", "GUEST_REQUIRED"].includes(error.code)) {
        this.disconnect();
        if (error.code === "GUEST_REQUIRED") this.reset();
        this.publish({ connection: "offline", error: onlineError(error) });
        return;
      }
      if (error instanceof RealtimeApiError && terminalRoomErrors.includes(error.code)) {
        this.reset();
        this.publish({ error: onlineError(error) });
        return;
      }
      this.publish({ error: onlineError(error) });
      disconnected();
    }
  }

  private requestSnapshot() {
    const { room } = this.view;
    const socket = this.socket;
    if (!room || socket?.readyState !== 1) return;
    try { socket.send(JSON.stringify({ v: 1, type: "battle.resume", battleId: room.battleId })); }
    catch { socket.close(); }
  }

  private async readResult(room: Room, epoch: number) {
    try {
      const battle: Battle = await this.api.battle(room.battleId);
      if (this.view.room?.battleId !== room.battleId || this.view.result) return;
      if (battle.result) {
        this.finish(battle.result, battle.state);
      } else if (epoch === this.epoch && this.saved?.leaving && battle.state.players.some(player => player.userId === this.saved?.userId && player.eliminated)) {
        this.reset();
      }
    } catch (error) {
      if (epoch !== this.epoch || !(error instanceof RealtimeApiError) || !terminalRoomErrors.includes(error.code)) return;
      this.reset();
      this.publish({ error: onlineError(error) });
    }
  }

  private receive(raw: unknown, battleId: string, disconnected: () => void) {
    if (typeof raw !== "string") return;
    let event;
    try { event = JSON.parse(raw); } catch { return; }
    if (event?.v !== 1 || typeof event.payload !== "object" || !event.payload) return;
    const { type, payload, serverSeq, serverTime } = event;
    if (type === "realtime.error") {
      if (payload.targetBattleId && payload.targetBattleId !== battleId) return;
      const error = new RealtimeApiError(0, payload.code);
      if (terminalRoomErrors.includes(payload.code)) {
        this.reset();
        this.publish({ error: onlineError(error) });
      } else {
        this.publish({ error: onlineError(error) });
        disconnected();
      }
      return;
    }
    if (event.battleId !== battleId || !Number.isSafeInteger(serverSeq)) return;
    if (type === "battle.ack" || type === "battle.action_rejected") {
      if (this.saved?.leaveCommand?.id === payload.actionId) {
        if (type === "battle.ack" || payload.code === "BATTLE_FINISHED") this.leaveAcknowledged = true;
        this.requestSnapshot();
        if (this.view.room) void this.readResult(this.view.room, this.epoch);
        return;
      }
      const pending = this.pending.get(payload.actionId);
      if (!pending) return;
      if (type === "battle.ack") {
        pending.acknowledged = true;
        // A successful digit may arrive between the server's periodic state broadcasts.
        if (pending.type === "battle.memory.press") this.requestSnapshot();
        this.tick();
      } else {
        this.pending.delete(payload.actionId);
        this.updatePending();
        if (pending.type !== "battle.strokes" && pending.context === actionContext(this.view.state)) {
          this.publish({ error: onlineError(new RealtimeApiError(0, payload.code)) });
        }
      }
      return;
    }
    const server = Date.parse(serverTime);
    if (serverSeq <= this.lastServerSeq || !Number.isFinite(server)) return;
    this.lastServerSeq = serverSeq;
    this.clock = { server, received: performance.now() };
    if (type === "battle.finished") {
      this.finish(payload as Result);
      return;
    }
    if (type === "battle.state" && Array.isArray(payload.players)) {
      const state = payload as Snapshot;
      if (this.saved?.leaving && state.phase !== "finished" && state.players.some(player => player.userId === this.saved?.userId && player.eliminated)) {
        this.reset();
        return;
      }
      const start = state.startsAt ? this.clock.received + Date.parse(state.startsAt) - server : 0;
      // Delayed snapshots may move the estimate backwards in game time. Keep
      // the earliest local estimate for this start so consecutive strokes stay ordered.
      this.start = this.start && start && state.startsAt === this.view.state?.startsAt
        ? Math.min(this.start, start) : start;
      if (this.saved && this.saved.seq < state.lastAcceptedClientSeq) {
        this.saved.seq = state.lastAcceptedClientSeq;
        this.persist();
      }
      clearTimeout(this.deadline);
      this.retries = 0;
      const roundResult = this.view.roundResult?.round === state.round ? this.view.roundResult : undefined;
      this.publish({ state, roundResult, connection: "connected", error: this.view.connection === "connected" ? this.view.error : "" });
      if (this.saved?.leaving && state.phase === "finished" && this.view.room) void this.readResult(this.view.room, this.epoch);
      this.tick();
      this.sendRequestedReady();
      return;
    }
    const state = this.view.state;
    if (!state || state.phase !== "active") return;
    if (type === "battle.reaction.signal" && payload.round >= (state.round ?? 0)) {
      this.publish({ state: { ...state, round: payload.round, roundPhase: "signal", phaseEndsAt: payload.deadlineAt } });
    } else if (type === "battle.memory.flash" && payload.round >= (state.round ?? 0)) {
      this.publish({ state: { ...state, round: payload.round, roundPhase: "watch", flash: payload as Flash } });
    } else if (type === "battle.round.finished" && payload.round >= (state.round ?? 0)) {
      const roundResult = payload as RoundResult;
      this.publish({
        state: { ...state, round: roundResult.round, roundPhase: "resolved", flash: undefined,
          players: state.players.map(player => ({ ...player, score: roundResult.scores[player.userId] ?? player.score })) },
        roundResult,
      });
    }
  }

  private finish(result: Result, state = this.view.state) {
    if (!result.resultId || this.view.result) return;
    this.disconnect();
    this.pending.clear();
    this.saved = undefined;
    this.persist();
    this.publish({ result, state, leaving: false, error: "", readyPending: false, inputPending: false });
  }

  private updatePending() {
    const active = Array.from(this.pending.values());
    const readyPending = active.some(action => action.type === "battle.ready");
    const inputPending = active.some(action => action.type === "battle.reaction.tap" || action.type === "battle.memory.press");
    if (readyPending !== this.view.readyPending || inputPending !== this.view.inputPending) this.publish({ readyPending, inputPending });
  }

  private send(type: Command, payload?: object, ttl = 5000, memoryIndex?: number) {
    if (!this.saved || this.saved.leaving || this.view.connection !== "connected" || this.socket?.readyState !== 1 || this.view.result) return false;
    const id = this.api.uuid();
    const seq = ++this.saved.seq;
    this.persist();
    const wire = JSON.stringify({ v: 1, type, battleId: this.saved.room.battleId, id, seq, payload });
    const now = performance.now();
    if (type !== "battle.leave") {
      this.pending.set(id, {
        id, wire, type, context: actionContext(this.view.state), until: now + ttl, retryAt: now + 500,
        tries: 1, acknowledged: false, memoryIndex,
      });
      this.updatePending();
    }
    try { this.socket.send(wire); } catch { this.socket.close(); }
    return true;
  }

  tick = () => {
    if (this.saved?.leaving) { this.sendLeave(); return; }
    const now = performance.now();
    const currentPlayer = this.view.state?.players.find(player => player.userId === this.view.self?.userId);
    const context = actionContext(this.view.state);
    for (const action of this.pending.values()) {
      const reflected = action.acknowledged && (
        action.type === "battle.strokes"
        || (action.type === "battle.memory.press" && (currentPlayer?.entered ?? 0) > (action.memoryIndex ?? 0))
      );
      if (action.until <= now || action.context !== context || reflected
        || (action.type === "battle.ready" && currentPlayer?.ready)) {
        this.pending.delete(action.id);
      } else if (this.view.connection === "connected" && this.socket?.readyState === 1
        && !action.acknowledged && action.retryAt <= now && action.tries < 3) {
        action.retryAt = now + 550;
        action.tries++;
        try { this.socket.send(action.wire); } catch { this.socket.close(); }
      }
    }
    this.updatePending();
    if (this.strokes.length && this.view.connection === "connected") {
      const elapsed = this.elapsedMs();
      const strokes = this.strokes.filter(stroke => elapsed - stroke.elapsedMs < 800);
      this.strokes = [];
      const [first, second] = strokes;
      if (first) {
        if (second && second.elapsedMs - first.elapsedMs > 200) {
          this.send("battle.strokes", { strokes: [first] }, Math.min(800, 900 - (elapsed - first.elapsedMs)));
          this.send("battle.strokes", { strokes: [second] }, Math.min(800, 900 - (elapsed - second.elapsedMs)));
        } else {
          this.send("battle.strokes", { strokes }, Math.min(800, 900 - (elapsed - first.elapsedMs)));
        }
      }
    }
  };

  private selfReady() {
    return this.view.state?.players.find(player => player.userId === this.view.self?.userId)?.ready;
  }

  ready = (roomId = this.view.room?.battleId) => {
    if (!roomId || roomId !== this.view.room?.battleId || this.view.state?.phase !== "waiting"
      || this.view.readyPending || this.selfReady()) return;
    this.publish({ error: "" });
    this.readyRoomId = roomId;
    this.sendRequestedReady();
  };

  private sendRequestedReady() {
    const { room, state } = this.view;
    if (!this.readyRoomId || this.readyRoomId !== room?.battleId) return;
    if (state?.phase !== "waiting" || this.selfReady()) {
      this.readyRoomId = undefined;
      return;
    }
    if (this.send("battle.ready")) this.readyRoomId = undefined;
  }

  private currentPlayer() {
    return this.view.state?.players.find(player => player.userId === this.view.self?.userId);
  }

  press = (value?: number) => {
    const { state, inputPending } = this.view;
    const player = this.currentPlayer();
    if (state?.phase !== "active" || !state.round || inputPending || player?.eliminated || player?.roundEligible === false) return;
    const ttl = state.phaseEndsAt && state.roundPhase !== "wait"
      ? Math.min(5000, Date.parse(state.phaseEndsAt) - this.serverNow()) : 5000;
    if (ttl <= 0) return;
    if (state.game === "reaction" && (state.roundPhase === "wait" || state.roundPhase === "signal")) {
      this.send("battle.reaction.tap", { round: state.round }, ttl);
    } else if (state.game === "memory" && state.roundPhase === "input" && value !== undefined) {
      const index = player?.entered ?? 0;
      this.send("battle.memory.press", { round: state.round, index, value }, ttl, index);
    }
  };

  stroke = (direction: 1 | -1) => {
    if (!this.saved || this.saved.leaving || this.view.state?.game !== "shake" || this.view.state.phase !== "active"
      || this.view.result || this.view.connection !== "connected" || this.currentPlayer()?.eliminated
      || !this.start || this.strokes.length >= 2) return;
    const elapsedMs = this.elapsedMs();
    const last = this.saved.stroke;
    if (last && (elapsedMs - last.elapsedMs < 180 || (this.view.state.rulesVersion >= 2 && last.direction === direction))) return;
    const n = (last?.n ?? Math.max(0, this.saved.seq - 1) * 2) + 1;
    const stroke = { n, elapsedMs, direction };
    this.saved.stroke = stroke;
    this.strokes.push(stroke);
  };

  private elapsedMs() { return Math.max(0, Math.round(performance.now() - this.start)); }

  serverNow = () => this.clock ? this.clock.server + performance.now() - this.clock.received : Date.now();

  leave = () => {
    this.send("battle.leave");
    this.reset();
  };

  requestLeave = () => {
    if (!this.saved || this.view.result) { this.reset(); return; }
    if (this.saved.leaving) return;
    this.saved.leaving = true;
    this.pending.clear();
    this.readyRoomId = undefined;
    this.strokes = [];
    this.publish({ leaving: true, inputPending: false, readyPending: false, error: "" });
    this.saveLeave();
    if (this.view.connection === "offline") this.reconnectNow();
  };

  private saveLeave() {
    const record = this.saved;
    this.leaveWritePending = true;
    void this.persist().then(() => {
      if (record !== this.saved) return;
      this.leaveWritePending = false;
      this.sendLeave();
    }).catch(() => {
      if (record !== this.saved) return;
      this.leaveWritePending = false;
      this.leaveRetryAt = performance.now() + 1000;
      if (record) record.leaveCommand = undefined;
    });
  }

  private sendLeave() {
    const saved = this.saved;
    const socket = this.socket;
    if (!saved?.leaving || this.leaveWritePending || this.leaveAcknowledged || performance.now() < this.leaveRetryAt
      || this.view.connection !== "connected" || socket?.readyState !== 1) return;
    if (!saved.leaveCommand) {
      saved.leaveCommand = { id: this.api.uuid(), seq: ++saved.seq };
      this.saveLeave();
      return;
    }
    this.leaveRetryAt = performance.now() + 600;
    try { socket.send(JSON.stringify({ v: 1, type: "battle.leave", battleId: saved.room.battleId, ...saved.leaveCommand })); }
    catch { socket.close(); }
  }

  forget = async () => { this.reset(); await this.actualWrite; };

  private reset() {
    this.disconnect();
    this.entryVersion++;
    this.saved = undefined;
    this.clock = undefined;
    this.start = 0;
    this.pending.clear();
    this.readyRoomId = undefined;
    this.entry = undefined;
    this.leaveWritePending = false;
    this.leaveRetryAt = 0;
    this.leaveAcknowledged = false;
    this.persist();
    this.view = emptyView;
    this.publish({});
  }
}
