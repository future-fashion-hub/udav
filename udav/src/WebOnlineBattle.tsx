import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "@mdi/react";
import { mdiChevronLeft, mdiContentCopy, mdiShareVariant } from "@mdi/js";
import { BattleResult, MiniArenaView } from "./MiniGames";
import { BottomSheet, KeyboardInput, useKeyboard } from "./mobile";
import { games, type Game } from "../native/mini-battle";
import { invitationMessage, normalizeRoomCode } from "../native/online-presentation";
import { createRealtimeApi, type Storage } from "../native/realtime-api";
import { RealtimeBattle } from "../native/realtime-battle";
import { onlineMotion, useRealtimeBattle } from "../native/use-realtime-battle";
import { OnlineArena, OnlineHeader, OnlineLobby, OnlineResults, OnlineWave, onlineAsset } from "./WebOnlineScreens";
import {
  WebBattlePreviewTools, botBattleView, createBattlePreview, isBattlePreviewUrl, previewBattleView, previewPress,
  webBattleSizes, type BattlePreview, type WebBattleSize,
} from "./WebBattlePreview";
import { startBotGame, type BotGameState } from "./web-bot-game";
import { roomQr } from "../native/room-qr";
import { RoomQrScanner } from "./RoomQrScanner";
import "./online-battle.css";

export const webRealtimeEnabled = import.meta.env.VITE_REALTIME_ENABLED !== "0";
const groupRounds = import.meta.env.VITE_GROUP_ROUNDS_ENABLED === "1";
type Step = "choice" | "create" | "join";

function webStorage(key: string): Storage {
  return {
    async read() { return localStorage.getItem(key); },
    async write(value) {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    },
  };
}

const api = createRealtimeApi({
  origin: window.location.origin,
  platform: "web",
  uuid: () => window.crypto.randomUUID(),
  sessionStorage: webStorage("udav.realtime.web-session.v1"),
  serializeAuth: task => navigator.locks ? navigator.locks.request("udav.realtime.auth", task) : task(),
});
const match = new RealtimeBattle(api, webStorage("udav.realtime.match.v1"));
const accountDismissalKey = "udav.guest-welcome.dismissed";
export const webGuestAccount = {
  api,
  hasSavedSession: api.hasSavedSession,
  profile: api.profile,
  async wasDismissed() { return localStorage.getItem(accountDismissalKey) === "1"; },
  async rememberDismissal() { localStorage.setItem(accountDismissalKey, "1"); },
};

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

export function WebOnlineBattle({ onClose, onNavigate, avatar, navigation, duelHeader, duelShake, onFinished }: {
  onClose: () => void;
  onNavigate: (tab: string) => void;
  onFinished: (id: string) => void;
  avatar: string;
  navigation: (onExit: () => void) => ReactNode;
  duelHeader: (rating: number, onExit: () => void) => ReactNode;
  duelShake: (you: number, rival: number, onExit: () => void, onShake?: () => void) => ReactNode;
}) {
  const liveView = useRealtimeBattle(match);
  const finishedId = liveView.result?.resultId;
  useEffect(() => { if (finishedId) onFinished(finishedId); }, [finishedId, onFinished]);
  const [previewMode, setPreviewMode] = useState(isBattlePreviewUrl);
  const [preview, setPreview] = useState<BattlePreview | null>(() => isBattlePreviewUrl() ? createBattlePreview("reaction", 4) : null);
  const [practice, setPractice] = useState(false);
  const [botState, setBotState] = useState<BotGameState>();
  const bots = useRef<ReturnType<typeof startBotGame> | null>(null);
  const view = preview ? practice ? botBattleView(preview, botState) : previewBattleView(preview) : liveView;
  const [step, setStep] = useState<Step>("choice");
  const [capacity, setCapacity] = useState<WebBattleSize>(2);
  const [code, setCode] = useState("");
  const [showCode, setShowCode] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [codeNotice, setCodeNotice] = useState("");
  const [sensorBusy, setSensorBusy] = useState(false);
  const keyboard = useKeyboard();
  const sensing = !previewMode && view.room?.game === "shake" && view.active && view.connected && !view.you?.eliminated;
  useEffect(() => () => bots.current?.dispose(), []);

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
    bots.current?.dispose();
    if (previewMode) {
      if (isBattlePreviewUrl()) {
        const url = new URL(location.href);
        url.searchParams.delete("preview");
        history.replaceState(history.state, "", url);
      }
    } else match.leave();
    onClose();
  }

  function navigate(tab: string) {
    close();
    onNavigate(tab);
  }

  function changeStep(next: Step) {
    keyboard.hide();
    match.setError("");
    setScanning(false);
    setStep(next);
  }

  function joinRoom(roomCode: string) {
    keyboard.hide();
    setScanning(false);
    setCode(roomCode);
    void match.join(roomCode);
  }

  async function ready() {
    if (preview) { playBots(); return; }
    const battleId = view.room?.battleId;
    if (!battleId) return;
    if (view.room?.game !== "shake") { match.ready(battleId); return; }
    setSensorBusy(true);
    try {
      if (await checkMotion()) match.ready(battleId);
      else match.setError("Датчик движения недоступен. Для «Тряски» открой игру на телефоне с доступом к датчику.");
    } catch {
      match.setError("Для «Тряски» нужен доступ к датчику движения.");
    } finally {
      setSensorBusy(false);
    }
  }

  function chooseGame(game: Game) {
    keyboard.hide();
    if (practice || previewMode || capacity > 2 && game !== "shake" && !(groupRounds && capacity === 4)) {
      setPreviewMode(true);
      changePreview(createBattlePreview(game, capacity));
    } else void match.create(game, capacity);
  }

  function changePreview(next: BattlePreview) {
    bots.current?.dispose();
    bots.current = null;
    setBotState(undefined);
    setShowCode(false);
    setCodeNotice("");
    setPreview(next);
  }

  function playBots() {
    if (!preview || bots.current) return;
    setPractice(true);
    setShowCode(false);
    bots.current = startBotGame(preview.game, preview.capacity, setBotState);
  }

  function press(value?: number) {
    if (bots.current) bots.current.press(value);
    else if (preview) setPreview(previewPress(preview, value));
    else match.press(value);
  }

  function exitArena() {
    if (preview) changePreview(createBattlePreview(preview.game, preview.capacity));
    else close();
  }

  function chooseAfterResult(replay: boolean) {
    const previous = view.room;
    setCode("");
    setShowCode(false);
    changeStep("create");
    if (!previous) return;
    setCapacity(webBattleSizes.find(size => size === view.capacity) ?? 2);
    if (preview) {
      changePreview(createBattlePreview(preview.game, preview.capacity));
      if (!replay) setPreview(null);
    } else {
      match.leave();
      if (replay) void match.create(previous.game, view.capacity);
    }
  }

  async function copyCode() {
    if (!view.room) return;
    try {
      await navigator.clipboard.writeText(view.room.code);
      setCodeNotice("Код скопирован");
    } catch { setCodeNotice("Выдели и скопируй код из строки выше."); }
  }

  async function shareCode() {
    if (!view.room) return;
    if (preview) { setCodeNotice("Это код для предпросмотра."); return; }
    const text = invitationMessage(view.room.code);
    try {
      if (navigator.share) await navigator.share({ title: "Батл в УДАВ", text });
      else {
        await navigator.clipboard.writeText(text);
        setCodeNotice("Приглашение скопировано");
      }
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== "AbortError") setCodeNotice("Скопируй код, чтобы отправить его другу.");
    }
  }

  const previewTools = preview && !practice && <WebBattlePreviewTools preview={preview} onChange={changePreview} onClose={close} onPlay={playBots} />;
  const shakeWithBots = practice && view.room?.game === "shake" && view.active ? () => press() : undefined;
  if (view.room && view.duel && (view.active || view.result)) {
    const mode = view.room.game;
    const { duel } = view;
    const replay = () => chooseAfterResult(!!preview);
    const isShakeArena = mode === "shake" && !view.result;
    return <>{previewTools}<div className="udav-online-duel">
      <main className={isShakeArena ? "battle-page" : "mini-page"}>
        {duelHeader(view.final?.rating ?? view.self?.rating ?? 0, close)}
        {(!view.connected && !view.result || !!view.error) && <p className="note online-duel-status" role="status">{view.error || duel.lobbyStatus}</p>}
        {view.result && view.final ? <BattleResult game={mode} won={view.final.won} delta={view.final.delta} score={duel.score}
          outcome={view.result.outcome} opponent={practice ? "Бот 1" : "Соперник"} onReplay={replay} onBack={preview ? () => chooseAfterResult(false) : close} />
          : mode === "shake" ? duelShake(view.you?.progress ?? 0, duel.rival?.progress ?? 0, exitArena, shakeWithBots)
            : duel.mini && <MiniArenaView game={mode} state={duel.mini} opponent={practice ? "Бот 1" : "Соперник"} onPress={press} roundScore
              remaining={duel.remaining} controlsDisabled={view.controlsDisabled} onReplay={replay} onExit={exitArena} />}
      </main>
      {!isShakeArena && navigation(close)}
    </div></>;
  }

  const title = step === "create" ? "Выбери игру" : step === "join" ? "Войти по коду" : "Батл с друзьями";
  const inLobby = !practice && !!view.room && !view.active && !view.result;
  const qr = inLobby && showCode && showQr && view.room ? roomQr(view.room.code) : undefined;
  return <>
    {previewTools}
    {view.room && <div className="udav-online">
      <main className={`online-screen online-${view.active ? "arena" : view.result ? "results" : "lobby"}-screen`}>
        {!view.active && <OnlineHeader avatar={avatar} rating={view.final?.rating ?? view.self?.rating ?? 0}
          onHome={close} onRank={() => navigate("rank")} onProfile={() => navigate("profile")} />}
        {view.active ? <OnlineArena view={view} avatar={avatar} onPress={press} onExit={exitArena} onShake={shakeWithBots} />
          : view.result ? <OnlineResults view={view} avatar={avatar} onReplay={() => chooseAfterResult(true)} onChoose={() => chooseAfterResult(false)} />
            : <OnlineLobby view={view} avatar={avatar} sensorBusy={sensorBusy} onReady={() => void ready()}
              onCode={practice ? undefined : () => { setCodeNotice(""); setShowQr(false); setShowCode(true); }} onReconnect={match.reconnectNow} />}
      </main>
      {view.result && navigation(close)}
    </div>}
    <BottomSheet open={!view.room} title={title} snap={step === "create" || scanning ? .75 : step === "join" ? .52 : .43}
      onOpenChange={open => { if (!open && !view.busy) close(); }}>
      <div className="online-sheet-body" data-step={step}>
        {step !== "choice" && <button className="online-sheet-back" aria-label="Назад" disabled={view.busy} onClick={() => changeStep("choice")}>
          <Icon path={mdiChevronLeft} size={1.15} aria-hidden="true" />
        </button>}
        <OnlineWave />
        {step === "choice" ? <>
          <button className="online-button" onClick={() => { setPractice(false); setPreviewMode(false); changeStep("create"); }}>Создать комнату</button>
          <button className="online-button is-outline" onClick={() => { setPractice(false); setPreviewMode(false); changeStep("join"); }}>Войти по коду</button>
          <button className="online-button is-outline" onClick={() => { setPractice(true); setPreviewMode(true); changeStep("create"); }}>Играть с ботами</button>
        </> : step === "create" ? <>
          <div className="online-capacity" role="group" aria-label="Количество игроков">
            <span>Игроков</span>
            {webBattleSizes.map(size => <button type="button" aria-pressed={capacity === size} disabled={view.busy} key={size}
              onClick={() => { setCapacity(size); match.setError(""); }}>{size}</button>)}
          </div>
          <div className="online-game-options" aria-label="Игра">{games.map(item => <button type="button" key={item.id}
            className={`online-game-option option-${item.id}`} disabled={view.busy}
            onClick={() => chooseGame(item.id)}>
            <img src={onlineAsset(`game-${item.id}`)} alt="" />
            <span><b>{item.name}<OnlineWave light={item.id === "reaction"} /></b><small>{item.description}</small></span>
          </button>)}</div>
          {view.busy && <p className="online-note" role="status">Создаём комнату…</p>}
          {!view.busy && !previewMode && capacity > 2 && !(groupRounds && capacity === 4)
            && <p className="online-note">«Реакция» и «Память» на {capacity} игроков откроются в веб-превью.</p>}
        </> : scanning && !view.room ? <RoomQrScanner onCode={joinRoom} onClose={() => setScanning(false)} /> : <form className="online-join-form" onSubmit={event => {
          event.preventDefault();
          if (code.length === 6) joinRoom(code);
        }}>
          <label className="online-code-input">
            <span className="online-code-cells" aria-hidden="true">
              {Array.from({ length: 6 }, (_, index) => <span className={index === code.length ? "next" : undefined} key={index}>{code[index]}</span>)}
            </span>
            <KeyboardInput aria-label="Код комнаты" spellCheck={false} autoCapitalize="characters" autoComplete="off"
              value={code} disabled={view.busy} onChange={event => { setCode(normalizeRoomCode(event.target.value)); match.setError(""); }} />
          </label>
          <button className="online-button" disabled={view.busy || code.length !== 6}>{view.busy ? "Подключаем…" : "Войти в комнату"}</button>
          <button className="online-button is-outline" type="button" disabled={view.busy} onClick={() => {
            keyboard.hide(); match.setError(""); setScanning(true);
          }}>Сканировать QR</button>
        </form>}
        {!!view.error && <p className="online-note" role="alert">{view.error}</p>}
      </div>
    </BottomSheet>
    <BottomSheet open={inLobby && showCode} title="Код комнаты" snap={showQr ? .66 : .50} onOpenChange={open => setShowCode(open)}>
      <div className="online-sheet-body">
        <OnlineWave />
        {qr ? <svg className="online-room-qr" viewBox={`0 0 ${qr.size} ${qr.size}`} role="img" aria-label={`QR-код комнаты ${view.room?.code}`} shapeRendering="crispEdges">
          <path fill="black" d={qr.path} />
        </svg> : <p className="online-code-value">{view.room?.code}</p>}
        <button className="online-button is-outline" type="button" onClick={() => setShowQr(value => !value)}>{showQr ? "Показать код" : "Показать QR"}</button>
        <div className="online-code-actions">
          <button className="online-button is-outline" onClick={() => void copyCode()}><Icon path={mdiContentCopy} size={.9} aria-hidden="true" />Скопировать код</button>
          <button className="online-button" onClick={() => void shareCode()}><Icon path={mdiShareVariant} size={.9} aria-hidden="true" />Поделиться</button>
        </div>
        {!!codeNotice && <p className="online-note" role="status">{codeNotice}</p>}
      </div>
    </BottomSheet>
  </>;
}
