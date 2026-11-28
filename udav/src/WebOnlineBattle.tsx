import { useEffect, useState, type ReactNode } from "react";
import { BattleResult, MiniArenaView } from "./MiniGames";
import { BottomSheet, KeyboardInput, useKeyboard } from "./mobile";
import { games, type Game } from "../native/mini-battle";
import { createRealtimeApi, type Storage } from "../native/realtime-api";
import { RealtimeBattle } from "../native/realtime-battle";
import { onlineMotion, useRealtimeBattle } from "../native/use-realtime-battle";

export const webRealtimeEnabled = import.meta.env.VITE_REALTIME_ENABLED !== "0";

function webStorage(key: string): Storage {
  return {
    async read() { return localStorage.getItem(key); },
    async write(value) {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    },
  };
}

const match = new RealtimeBattle(createRealtimeApi({
  origin: window.location.origin,
  platform: "web",
  uuid: () => window.crypto.randomUUID(),
  sessionStorage: webStorage("udav.realtime.web-session.v1"),
  serializeAuth: task => navigator.locks ? navigator.locks.request("udav.realtime.auth", task) : task(),
}), webStorage("udav.realtime.match.v1"));

export function resumeWebBattle() {
  return match.restore();
}

type MotionAPI = typeof DeviceMotionEvent & { requestPermission?: () => Promise<"granted" | "denied"> };
const supportsMotion = window.isSecureContext && typeof window.DeviceMotionEvent !== "undefined";

function checkMotion() {
  if (!supportsMotion) return Promise.resolve(false);
  const api = window.DeviceMotionEvent as MotionAPI;
  return Promise.resolve(api.requestPermission ? api.requestPermission() : "granted").then(permission => {
    if (permission !== "granted") return false;
    return new Promise<boolean>(resolve => {
      const finish = (success: boolean) => {
        clearTimeout(timer);
        window.removeEventListener("devicemotion", sample);
        resolve(success);
      };
      const sample = (event: DeviceMotionEvent) => {
        if (event.acceleration?.y != null || event.accelerationIncludingGravity?.y != null) finish(true);
      };
      const timer = setTimeout(() => finish(false), 1200);
      window.addEventListener("devicemotion", sample);
    });
  });
}

export function WebOnlineBattle({ onClose, renderShake, header, navigation }: {
  onClose: () => void;
  renderShake: (you: number, rival: number, onExit: () => void) => ReactNode;
  header: (rating: number, onExit: () => void) => ReactNode;
  navigation: (onExit: () => void) => ReactNode;
}) {
  const view = useRealtimeBattle(match);
  const [game, setGame] = useState<Game>("reaction");
  const [code, setCode] = useState("");
  const [sensorBusy, setSensorBusy] = useState(false);
  const keyboard = useKeyboard();
  const sensing = view.room?.game === "shake" && view.active && view.connected;

  useEffect(() => {
    const sync = () => match.setForeground(!document.hidden);
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, []);

  useEffect(() => {
    if (!sensing) return;
    const sense = onlineMotion(match.stroke);
    const sample = (event: DeviceMotionEvent) => {
      const rotation = event.rotationRate;
      const speed = rotation ? Math.max(Math.abs(rotation.alpha ?? 0), Math.abs(rotation.beta ?? 0), Math.abs(rotation.gamma ?? 0)) : 0;
      sense(event.acceleration?.y, event.accelerationIncludingGravity?.y, speed);
    };
    window.addEventListener("devicemotion", sample);
    return () => window.removeEventListener("devicemotion", sample);
  }, [sensing]);

  function close() {
    keyboard.hide();
    match.leave();
    onClose();
  }

  async function ready() {
    if (view.room?.game !== "shake") { match.ready(); return; }
    setSensorBusy(true);
    try {
      if (await checkMotion()) match.ready();
      else match.setError("Датчик движения недоступен. Для «Тряски» открой игру на телефоне с доступом к датчику.");
    } catch {
      match.setError("Для «Тряски» нужен доступ к датчику движения.");
    } finally {
      setSensorBusy(false);
    }
  }

  async function createRoom() {
    keyboard.hide();
    if (game === "shake") {
      setSensorBusy(true);
      try {
        if (!await checkMotion()) {
          match.setError("Датчик движения недоступен. Выбери «Реакцию» или «Память».");
          setGame("reaction");
          return;
        }
      } catch {
        match.setError("Для «Тряски» нужен доступ к датчику движения.");
        return;
      } finally {
        setSensorBusy(false);
      }
    }
    await match.enter(game);
  }

  if (view.room && (view.active || view.result)) {
    const mode = view.room.game;
    const replay = () => { setGame(mode); setCode(""); match.leave(); };
    const isShakeArena = mode === "shake" && !view.result;
    return <div className="udav-online">
      <main className={isShakeArena ? "battle-page" : "mini-page"}>
        {header(view.final?.rating ?? view.self?.rating ?? 0, close)}
        {(!view.connected && !view.result || !!view.error) && <p className="note online-status" role="status">{view.error || view.lobbyStatus}</p>}
        {view.result && view.final ? <BattleResult game={mode} {...view.final} outcome={view.result.outcome}
          opponent="Соперник" onReplay={replay} onBack={close} />
          : mode === "shake" ? renderShake(view.you?.progress ?? 0, view.rival?.progress ?? 0, close)
            : view.mini && <MiniArenaView game={mode} state={view.mini} opponent="Соперник" onPress={match.press}
              remaining={view.remaining} roundScore controlsDisabled={view.controlsDisabled} onReplay={replay} onExit={close} />}
      </main>
      {!isShakeArena && navigation(close)}
    </div>;
  }

  return <BottomSheet open title="Батл с другом" onOpenChange={open => { if (!open && !view.busy && !sensorBusy) close(); }} snap={0.82}>
    <div className="udav-sheet-body online-lobby">
      {!!view.error && <p className="note" role="alert">{view.error}</p>}
      {view.room ? <>
        <p className="note">{view.gameName}</p>
        <h2>{view.room.code}</h2>
        <button className="outline" onClick={() => {
          const roomCode = view.room?.code;
          if (!roomCode) return;
          void navigator.clipboard.writeText(roomCode)
            .catch(() => match.setError("Скопируй код из строки выше."));
        }}>Скопировать код</button>
        <p className="note" role="status">{view.lobbyStatus}</p>
        {view.canReady && <button className="primary" disabled={sensorBusy || view.readyPending} onClick={() => void ready()}>Готов</button>}
        {!view.connected && !!view.error && <button className="outline" onClick={match.reconnectNow}>Подключиться снова</button>}
      </> : <>
        <p className="note">Выбери игру и создай комнату</p>
        <div className="online-games">
          {games.map(item => <button key={item.id} className={game === item.id ? "primary" : "outline"}
            aria-pressed={game === item.id} disabled={view.busy || sensorBusy || (item.id === "shake" && !supportsMotion)}
            onClick={() => setGame(item.id)}>{item.name}</button>)}
        </div>
        <button className="primary" disabled={view.busy || sensorBusy} onClick={() => void createRoom()}>Создать батл</button>
        <KeyboardInput aria-label="Код комнаты" placeholder="Код комнаты" maxLength={6}
          autoCapitalize="characters" autoComplete="off" value={code}
          onChange={event => setCode(event.target.value.toUpperCase())} />
        <button className="outline" disabled={view.busy || sensorBusy} onClick={() => { keyboard.hide(); void match.enter(game, code); }}>Войти по коду</button>
      </>}
      <button className="outline" onClick={close} disabled={view.busy || sensorBusy}>На главную</button>
    </div>
  </BottomSheet>;
}
