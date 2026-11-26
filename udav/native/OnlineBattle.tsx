import { useEffect, useRef, useState } from "react";
import { AppState, Modal, Share, Text, TextInput, View } from "react-native";
import { DeviceMotion } from "expo-sensors";
import * as Clipboard from "expo-clipboard";
import { BattleScreen } from "./BattleScreen";
import { createStrokeDetector } from "./battle-motion";
import { api, apiBase, ApiError, readEvent, requestId, type Finish, type Guest, type Room, type Snapshot, type Stroke } from "./mvp-api";
import { ComicButton, Header, SheetBody, v } from "./Visual";

let currentGuest: Guest | undefined;
let guestRequestKey = requestId();
let registration: Promise<Guest> | undefined;

async function loadGuest() {
  if (currentGuest) {
    if (Date.parse(currentGuest.accessExpiresAt) <= Date.now()) throw new ApiError(401, "INVALID_ACCESS_TOKEN");
    return currentGuest;
  }
  registration ??= api.guest(guestRequestKey).then(guest => {
    currentGuest = guest;
    return guest;
  }).finally(() => { registration = undefined; });
  return registration;
}

export function preloadOnlineGuest() {
  if (apiBase) void loadGuest().catch(() => { /* The room sheet offers a retry. */ });
}

const errors: Record<string, string> = {
  API_NOT_CONFIGURED: "Не настроен адрес сервера.",
  ROOM_FULL: "В комнате уже два игрока. Введи другой код.",
  ROOM_NOT_FOUND: "Комната не найдена или срок кода истёк.",
  INVALID_ROOM_CODE: "Введи шесть символов: A–Z или 2–7.",
};

export function OnlineBattle({ onClose, width, height, top, bottom }: {
  onClose: () => void; width: number; height: number; top: number; bottom: number;
}) {
  const [guest, setGuest] = useState<Guest | undefined>(currentGuest);
  const [room, setRoom] = useState<Room>();
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [finish, setFinish] = useState<Finish>();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [readyPending, setReadyPending] = useState(false);
  const [connected, setConnected] = useState(false);
  const [remaining, setRemaining] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const [needsGuest, setNeedsGuest] = useState(false);
  const [matchInterrupted, setMatchInterrupted] = useState(false);
  const ws = useRef<WebSocket | null>(null);
  const activeMatch = useRef(false);
  const timing = useRef({ start: 0 });
  const foreground = useRef(AppState.currentState === "active");
  const pending = useRef(false);
  const phase = snapshot?.payload.phase;
  const active = phase === "active" && connected && !finish;

  async function run(action: () => Promise<void>) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try { await action(); }
    catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setGuest(undefined);
        setRoom(undefined);
        setSnapshot(undefined);
        currentGuest = undefined;
        guestRequestKey = requestId();
        setNeedsGuest(true);
        setError("Сессия истекла. Войди как гость ещё раз.");
      } else {
        setError(err instanceof ApiError ? errors[err.code] ?? "Сервер не смог выполнить запрос." : "Не удалось связаться с сервером. Попробуй ещё раз.");
      }
    } finally { pending.current = false; setBusy(false); }
  }

  async function getGuest() {
    const session = await loadGuest();
    setGuest(session);
    return session;
  }

  function enter(join: boolean) {
    if (join && !/^[A-Z2-7]{6}$/.test(code)) {
      setError(errors.INVALID_ROOM_CODE);
      return;
    }
    void run(async () => {
      const session = await getGuest();
      setRoom(await api.room(session, join ? code : undefined));
    });
  }

  useEffect(() => {
    const subscription = AppState.addEventListener("change", state => {
      foreground.current = state === "active";
      if (!foreground.current) ws.current?.close();
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!room || !guest) return;
    let disposed = false;
    let socket: WebSocket | undefined;
    let lastSeq = -1;
    let finished = false;
    const endConnection = () => {
      if (disposed || finished) return;
      setConnected(false);
      setSnapshot(undefined);
      setReadyPending(false);
      setMatchInterrupted(activeMatch.current);
      setError(activeMatch.current ? "Связь прервалась. Начни новый батл." : "Связь прервалась. Подключись заново.");
    };
    const deadline = setTimeout(() => {
      socket?.close();
      disposed = true;
      setError("Сервер не ответил. Попробуй подключиться заново.");
    }, 15000);
    void api.ticket(guest, room.id).then(({ ticket }) => {
      if (disposed || !foreground.current) {
        if (!disposed) { clearTimeout(deadline); endConnection(); }
        return;
      }
      socket = api.socket(ticket);
      ws.current = socket;
      socket.onmessage = message => {
        if (disposed || finished || !foreground.current) return;
        const event = readEvent(message.data, room.id);
        if (!event || event.serverSeq <= lastSeq) return;
        lastSeq = event.serverSeq;
        clearTimeout(deadline);
        setConnected(true);
        if (event.type === "battle.finished") {
          finished = true;
          setFinish(event);
          socket?.close();
          return;
        }
        if (event.payload.startsAt) {
          const received = performance.now();
          timing.current = { start: received + Date.parse(event.payload.startsAt) - Date.parse(event.serverTime) };
        }
        if (event.payload.phase === "waiting") timing.current = { start: 0 };
        if (event.payload.phase === "active") activeMatch.current = true;
        setReadyPending(false);
        setSnapshot(event);
      };
      socket.onerror = () => socket?.close();
      socket.onclose = () => { clearTimeout(deadline); endConnection(); };
    }).catch(err => {
      if (disposed) return;
      clearTimeout(deadline);
      if (err instanceof ApiError && err.status === 401) {
        currentGuest = undefined;
        guestRequestKey = requestId();
        setRoom(undefined);
        setGuest(undefined);
        setNeedsGuest(true);
        setError("Сессия истекла. Войди как гость ещё раз.");
      } else {
        setError(err instanceof ApiError && errors[err.code] || "Не удалось подключиться к комнате.");
      }
    });
    return () => {
      disposed = true;
      clearTimeout(deadline);
      ws.current = null;
      socket?.close();
    };
  }, [room, guest, attempt]);

  useEffect(() => {
    if (phase !== "countdown") return;
    const tick = () => setRemaining(Math.max(0, Math.ceil((timing.current.start - performance.now()) / 1000)));
    tick();
    const timer = setInterval(tick, 50);
    return () => clearInterval(timer);
  }, [phase]);

  useEffect(() => {
    if (!active || !room) return;
    const detect = createStrokeDetector();
    let sequence = 0;
    let number = 0;
    let gravity: number | undefined;
    let queue: Stroke[] = [];
    DeviceMotion.setUpdateInterval(50);
    const sensor = DeviceMotion.addListener(sample => {
      if (!foreground.current || ws.current?.readyState !== WebSocket.OPEN) return;
      let vertical = sample.acceleration?.y;
      if (vertical == null) {
        const raw = sample.accelerationIncludingGravity?.y;
        if (typeof raw !== "number" || !Number.isFinite(raw)) return;
        gravity = gravity === undefined ? raw : gravity * .9 + raw * .1;
        vertical = raw - gravity;
      }
      const rotation = sample.rotationRate;
      if (rotation && Math.max(Math.abs(rotation.alpha), Math.abs(rotation.beta), Math.abs(rotation.gamma)) > 300) return;
      const now = performance.now();
      if (timing.current.start && detect(vertical, now)) {
        queue.push({ n: ++number, elapsedMs: Math.max(0, Math.round(now - timing.current.start)), direction: vertical > 0 ? 1 : -1 });
      }
    });
    const flush = setInterval(() => {
      const socket = ws.current;
      if (!queue.length || !foreground.current || socket?.readyState !== WebSocket.OPEN) return;
      socket.send(JSON.stringify({
        v: 1, type: "battle.strokes", battleId: room.id, id: requestId(), seq: ++sequence,
        payload: { strokes: queue },
      }));
      queue = [];
    }, 100);
    return () => { sensor.remove(); clearInterval(flush); };
  }, [active, room]);

  function ready() {
    void run(async () => {
      const socket = ws.current;
      if (!await DeviceMotion.isAvailableAsync() || !(await DeviceMotion.requestPermissionsAsync()).granted) {
        setError("Для батла нужен доступ к датчику движения.");
        return;
      }
      if (!foreground.current || !room || socket !== ws.current || socket?.readyState !== WebSocket.OPEN) return;
      socket.send(JSON.stringify({ v: 1, type: "battle.ready", battleId: room.id }));
      setReadyPending(true);
    });
  }

  const players = snapshot?.payload.players ?? [];
  const self = players.find(player => player.userId === guest?.userId);
  const opponent = players.find(player => player.userId !== guest?.userId);
  const resultText = finish?.payload.outcome === "draw" ? "Ничья!"
    : finish?.payload.outcome === "canceled" ? "Батл отменён"
    : finish?.payload.winnerId === guest?.userId ? "Вот это победа!" : "Реванш за тобой";

  if (active) return <Modal visible onRequestClose={onClose} animationType="none">
    <View style={[v.app, { paddingTop: top, paddingBottom: bottom + 8, paddingHorizontal: 20 }]}>
      <Header points={guest?.rating ?? 0} onHome={onClose} onRank={onClose} />
      <BattleScreen width={width - 40} you={self?.progress ?? 0} rival={opponent?.progress ?? 0}
        opponent="Соперник" paused={false} result={null} onExit={onClose} onReplay={onClose} onHistory={onClose} />
    </View>
  </Modal>;

  return <Modal visible transparent animationType="slide" onRequestClose={onClose}>
    <View style={[v.overlay, { paddingBottom: bottom }]}>
      <View style={[v.sheet, { maxHeight: height * .82 }]}>
        <View style={v.handleZone}><View style={v.handle} /></View>
        <Text style={v.sheetTitle}>{finish ? resultText : "Батл с другом"}</Text>
        <SheetBody>
          {!!error && <Text accessibilityLiveRegion="polite" style={v.note}>{error}</Text>}
          {!room && !needsGuest && <>
            <Text style={v.note}>Создай комнату и отправь код другу. Если код уже у тебя, введи его ниже.</Text>
            <ComicButton onPress={() => enter(false)} disabled={busy}>Создать батл</ComicButton>
            <TextInput style={v.input} value={code} onChangeText={value => setCode(value.toUpperCase())}
              autoCapitalize="characters" autoCorrect={false} maxLength={6} placeholder="Код комнаты" accessibilityLabel="Код комнаты" />
            <ComicButton outline onPress={() => enter(true)} disabled={busy}>Войти по коду</ComicButton>
          </>}
          {needsGuest && <ComicButton disabled={busy} onPress={() => { void run(async () => { await getGuest(); setNeedsGuest(false); }); }}>Продолжить как гость</ComicButton>}
          {!!room && !finish && !matchInterrupted && <>
            <Text selectable style={v.sheetH2}>{room.code}</Text>
            <ComicButton onPress={() => {
              void Share.share({ message: `Залетай на батл в УДАВ! Открой «Пригласить друга» и введи код ${room.code}.` })
                .catch(() => setError("Не удалось поделиться. Скопируй код комнаты."));
            }}>Поделиться приглашением</ComicButton>
            <ComicButton outline onPress={() => { void Clipboard.setStringAsync(room.code).catch(() => setError("Не удалось скопировать код.")); }}>Скопировать код</ComicButton>
            {phase === "countdown" ? <Text accessibilityLiveRegion="polite" style={v.sheetH2}>{remaining || "Старт!"}</Text> :
              <Text style={v.note}>{!connected ? "Подключение…" : !opponent?.connected ? "Ждём второго игрока" : self?.ready ? "Ждём готовности соперника" : "Соперник подключился"}</Text>}
            {phase === "waiting" && self?.connected && opponent?.connected && !self.ready &&
              <ComicButton onPress={ready} disabled={busy || readyPending}>Готов</ComicButton>}
            {!connected && !!error && <ComicButton onPress={() => { setError(""); setAttempt(value => value + 1); }}>Подключиться заново</ComicButton>}
          </>}
          <ComicButton outline onPress={onClose}>На главную</ComicButton>
        </SheetBody>
      </View>
    </View>
  </Modal>;
}
