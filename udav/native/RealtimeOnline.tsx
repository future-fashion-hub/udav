import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { AppState, Image, Keyboard, Modal, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View, type ImageSourcePropType } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Clipboard from "expo-clipboard";
import { randomUUID } from "expo-crypto";
import { deleteItemAsync, getItemAsync, setItemAsync } from "expo-secure-store";
import { DeviceMotion } from "expo-sensors";
import { CameraView, useCameraPermissions } from "expo-camera";
import Svg, { Path } from "react-native-svg";
import { BattleScreen } from "./BattleScreen";
import { BattleResult, MiniArenaView } from "./MiniGames";
import { onlineIcons } from "./icons";
import { games, type Game } from "./mini-battle";
import { ActionButton, NativeArena, NativeLobby, NativeOnlineHeader, NativeResults, OnlineIcon, OnlineNotice, Wave, gameArt } from "./NativeOnlineScreens";
import { invitationMessage, normalizeRoomCode, onlineInk, onlineLilac, onlineLime, onlinePaper } from "./online-presentation";
import { createRealtimeApi, type Storage } from "./realtime-api";
import { RealtimeBattle } from "./realtime-battle";
import { roomQr, scannedRoomCode } from "./room-qr";
import { onlineMotion, useRealtimeBattle } from "./use-realtime-battle";
import { ComicButton, Header, Navigation, SheetBody, body, bodyBold, display, v } from "./Visual";

const origin = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, "") ?? "";
export const realtimeEnabled = process.env.EXPO_PUBLIC_REALTIME_ENABLED === "1" && /^https:\/\/[^/?#]+$/i.test(origin);
const groupRounds = process.env.EXPO_PUBLIC_GROUP_ROUNDS_ENABLED === "1";
type Step = "choice" | "create" | "join";
const sessionKey = `udav.realtime.session.v1.${origin.replace(/[^A-Za-z0-9._-]/g, "_")}`;
const sessionStorage: Storage = {
  read: () => getItemAsync(sessionKey),
  write: value => value === null ? deleteItemAsync(sessionKey) : setItemAsync(sessionKey, value),
};
const battleKey = `udav.realtime.match.v1:${origin}`;
const api = createRealtimeApi({ origin, platform: "android", uuid: randomUUID, sessionStorage });
const match = new RealtimeBattle(api, {
  read: () => AsyncStorage.getItem(battleKey),
  write: value => value === null ? AsyncStorage.removeItem(battleKey) : AsyncStorage.setItem(battleKey, value),
});
const accountDismissalKey = `udav.guest-welcome.dismissed:${origin}`;
export const nativeGuestAccount = {
  api,
  hasSavedSession: api.hasSavedSession,
  profile: api.profile,
  async replace() { await match.forget(); await api.replaceGuest(); },
  async wasDismissed() { return await AsyncStorage.getItem(accountDismissalKey) === "1"; },
  rememberDismissal: () => AsyncStorage.setItem(accountDismissalKey, "1"),
};

export function resumeNativeBattle() {
  return match.restore();
}

export function RealtimeOnline({ width, height, top, bottom, avatar, onClose, onNavigate, onFinished, expired, onExpired }: {
  width: number; height: number; top: number; bottom: number; avatar: ImageSourcePropType;
  onClose: () => void; onNavigate: (tab: string) => void; onFinished: (id: string) => void;
  expired: boolean; onExpired: () => void;
}) {
  const view = useRealtimeBattle(match);
  const finishedId = view.result?.resultId;
  useEffect(() => { if (finishedId) onFinished(finishedId); }, [finishedId, onFinished]);
  const [step, setStep] = useState<Step>("choice");
  const [game, setGame] = useState<Game>("reaction");
  const [capacity, setCapacity] = useState(2);
  const leaveDestination = useRef<string | null>(null);
  const leaving = useRef(false);
  useEffect(() => {
    if (view.leaving) { leaving.current = true; return; }
    if (!leaving.current) return;
    leaving.current = false;
    const destination = leaveDestination.current;
    leaveDestination.current = null;
    if (view.room) return;
    onClose();
    if (destination) onNavigate(destination);
  }, [view.leaving, view.room, onClose, onNavigate]);
  const [code, setCode] = useState("");
  const [showCode, setShowCode] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanNotice, setScanNotice] = useState("");
  const [foreground, setForeground] = useState(AppState.currentState === "active");
  const [cameraPermission, requestCamera] = useCameraPermissions();
  const scanOpen = useRef(false);
  const [codeNotice, setCodeNotice] = useState("");
  const [sensorBusy, setSensorBusy] = useState(false);
  const shake = view.room?.game === "shake";
  const sensing = shake && view.active && view.connected && !view.you?.eliminated && !view.leaving && !expired;

  useEffect(() => {
    match.setForeground(AppState.currentState === "active");
    const subscription = AppState.addEventListener("change", state => {
      match.setForeground(state === "active");
      setForeground(state === "active");
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!sensing) return;
    DeviceMotion.setUpdateInterval(30);
    const sample = onlineMotion(match.stroke);
    const sensor = DeviceMotion.addListener(({ acceleration, accelerationIncludingGravity, rotationRate }) => {
      const rotation = rotationRate ? Math.max(Math.abs(rotationRate.alpha), Math.abs(rotationRate.beta), Math.abs(rotationRate.gamma)) : 0;
      sample(acceleration?.y, accelerationIncludingGravity?.y, rotation);
    });
    return () => sensor.remove();
  }, [sensing]);

  function close() {
    Keyboard.dismiss();
    stopScanner();
    if (view.room && !view.result) { match.requestLeave(); return; }
    match.leave();
    onClose();
  }

  function navigate(tab: string) {
    if (view.room && !view.result) { leaveDestination.current = tab; close(); return; }
    close();
    onNavigate(tab);
  }

  function changeStep(next: Step) {
    Keyboard.dismiss();
    stopScanner();
    match.setError("");
    setStep(next);
  }

  function chooseGame(next: Game) {
    setGame(next);
    setCapacity(2);
    match.setError("");
  }

  async function ready() {
    const battleId = view.room?.battleId;
    if (!battleId) return;
    if (!shake) { match.ready(battleId); return; }
    setSensorBusy(true);
    try {
      if (!await DeviceMotion.isAvailableAsync()) {
        match.setError("Датчик движения недоступен.");
        return;
      }
      const permission = await DeviceMotion.getPermissionsAsync();
      if (permission.granted || (await DeviceMotion.requestPermissionsAsync()).granted) match.ready(battleId);
      else match.setError("Для «Тряски» нужен доступ к датчику движения.");
    } catch {
      match.setError("Датчик движения недоступен.");
    } finally {
      setSensorBusy(false);
    }
  }

  function chooseAfterResult(replay: boolean) {
    const previous = view.room;
    match.leave();
    setCode("");
    setShowCode(false);
    changeStep("create");
    if (!previous) return;
    setGame(previous.game);
    setCapacity(view.capacity);
    if (replay) void match.create(previous.game, view.capacity);
  }

  function joinRoom(roomCode: string) {
    if (roomCode.length !== 6 || view.busy) return;
    Keyboard.dismiss();
    stopScanner();
    setCode(roomCode);
    void match.join(roomCode);
  }

  function stopScanner() {
    scanOpen.current = false;
    setScanning(false);
    setScanNotice("");
  }

  async function startScanner() {
    Keyboard.dismiss();
    match.setError("");
    setScanNotice("");
    scanOpen.current = true;
    setScanning(true);
    try {
      const permission = cameraPermission?.granted ? cameraPermission : await requestCamera();
      if (scanOpen.current && !permission.granted) setScanNotice("Разреши доступ к камере в настройках или введи код вручную.");
    } catch { if (scanOpen.current) setScanNotice("Камера недоступна. Введи код вручную."); }
  }

  if (expired || view.leaving) return <Modal visible transparent animationType="none" onRequestClose={expired ? onExpired : () => {}}>
    <OnlineSheet height={height} bottom={bottom} title={expired ? "Сессия истекла" : "Завершаем выход…"} onDismiss={expired ? onExpired : () => {}}>
      {expired ? <ActionButton label="К гостевому аккаунту" onPress={onExpired} /> : <OnlineNotice>{view.error || "Ждём подтверждения сервера."}</OnlineNotice>}
    </OnlineSheet>
  </Modal>;

  if (view.room && view.duel) {
    const { game: mode, code: roomCode } = view.room;
    const { duel } = view;
    if (view.active || view.result) {
      const replay = () => chooseAfterResult(false);
      return <Modal visible onRequestClose={close} animationType="none">
        <View style={[v.app, { paddingTop: top, paddingBottom: bottom, paddingHorizontal: 20 }]}>
          <Header points={view.final?.rating ?? view.self?.rating ?? 0} onHome={() => navigate("home")} onRank={() => navigate("rank")} />
          {(!view.connected && !view.result || !!view.error) && <Text accessibilityLiveRegion="polite" style={v.note}>{view.error || duel.lobbyStatus}</Text>}
          {view.result && view.final ? <BattleResult game={mode} won={view.final.won} delta={view.final.delta} score={duel.score}
            outcome={view.result.outcome} opponent="Соперник" onReplay={replay} onBack={close} />
            : mode === "shake" ? <BattleScreen width={width - 40} you={view.you?.progress ?? 0} rival={duel.rival?.progress ?? 0} avatar={avatar}
              opponent="Соперник" paused={false} result={null} onExit={close} onReplay={replay} onHistory={close} />
              : duel.mini && <MiniArenaView game={mode} state={duel.mini} opponent="Соперник" onPress={match.press} roundScore
                remaining={duel.remaining} controlsDisabled={view.controlsDisabled} onReplay={replay} onExit={close} />}
          {mode !== "shake" && <Navigation tab="home" bottom={4} onChange={navigate} />}
        </View>
      </Modal>;
    }

    return <Modal visible transparent animationType="slide" onRequestClose={showQr ? () => setShowQr(false) : close}>
      <View style={[v.overlay, { paddingBottom: bottom }]}>
        <View style={[v.sheet, { maxHeight: height * .86 }]}>
          <View style={v.handleZone}><View style={v.handle} /></View>
          <Text style={v.sheetTitle}>Батл с другом</Text>
          <SheetBody>
            {!!view.error && <Text accessibilityLiveRegion="polite" style={v.note}>{view.error}</Text>}
            <Text style={v.note}>{view.gameName}</Text>
            {showQr ? <RoomQr code={roomCode} /> : <Text selectable style={v.sheetH2}>{roomCode}</Text>}
            <ComicButton outline onPress={() => setShowQr(value => !value)}>{showQr ? "Показать код" : "Показать QR"}</ComicButton>
            <ComicButton onPress={() => {
              void Share.share({ message: invitationMessage(roomCode) })
                .catch(() => match.setError("Не удалось поделиться. Скопируй код комнаты."));
            }}>Поделиться приглашением</ComicButton>
            <ComicButton outline onPress={() => {
              void Clipboard.setStringAsync(roomCode).catch(() => match.setError("Не удалось скопировать код."));
            }}>Скопировать код</ComicButton>
            <Text accessibilityLiveRegion="polite" style={view.state?.phase === "countdown" ? v.sheetH2 : v.note}>{duel.lobbyStatus}</Text>
            {duel.canReady && <ComicButton disabled={sensorBusy || view.readyPending} onPress={() => void ready()}>Готов</ComicButton>}
            {!view.connected && !!view.error && <ComicButton outline onPress={match.reconnectNow}>Подключиться снова</ComicButton>}
            <ComicButton outline onPress={close} disabled={sensorBusy}>На главную</ComicButton>
          </SheetBody>
        </View>
      </View>
    </Modal>;
  }

  const inviteOpen = !!view.room && showCode && !view.active && !view.result;
  if (view.room) {
    const spacing = Math.round(width * .041);
    const start = Math.max(12, top - 26);
    const available = height - start - bottom - (view.result ? 60 : 0);
    return <Modal visible onRequestClose={inviteOpen ? () => setShowCode(false) : close} animationType="none">
      <View style={s.screen}>
        <ScrollView importantForAccessibility={inviteOpen ? "no-hide-descendants" : "auto"}
          accessibilityElementsHidden={inviteOpen} contentContainerStyle={{ flexGrow: 1, paddingTop: start, paddingHorizontal: spacing,
          paddingBottom: view.result ? 70 + bottom : Math.max(24, bottom) }}>
          {!view.active && <NativeOnlineHeader avatar={avatar} rating={view.final?.rating ?? view.self?.rating ?? 0} onNavigate={navigate} />}
          {view.active ? <NativeArena view={view} avatar={avatar} width={width - spacing * 2} available={available}
            onPress={match.press} onExit={close} /> : view.result
            ? <NativeResults view={view} avatar={avatar} width={width - spacing * 2} available={available}
              onReplay={() => chooseAfterResult(true)} onChoose={() => chooseAfterResult(false)} />
            : <NativeLobby view={view} avatar={avatar} sensorBusy={sensorBusy} onReady={() => void ready()}
              onCode={() => { setCodeNotice(""); setShowQr(false); setShowCode(true); }} onReconnect={match.reconnectNow} />}
        </ScrollView>
        {view.result && <Navigation tab="home" bottom={bottom} onChange={navigate} />}
        {inviteOpen && <OnlineSheet height={height} bottom={bottom} title="Код комнаты" onDismiss={() => setShowCode(false)}>
          {showQr ? <RoomQr code={view.room.code} /> : <Text selectable style={s.codeValue}>{view.room.code}</Text>}
          <ActionButton label={showQr ? "Показать код" : "Показать QR"} outline onPress={() => setShowQr(value => !value)} />
          <View style={s.shareActions}>
            <ActionButton label="Скопировать код" compact outline icon={onlineIcons.copy} onPress={() => {
              const roomCode = view.room?.code;
              if (!roomCode) return;
              void Clipboard.setStringAsync(roomCode).then(copied => setCodeNotice(copied ? "Код скопирован" : "Выдели и скопируй код из строки выше."))
                .catch(() => setCodeNotice("Выдели и скопируй код из строки выше."));
            }} />
            <ActionButton label="Поделиться" compact icon={onlineIcons.share} onPress={() => {
              const roomCode = view.room?.code;
              if (roomCode) void Share.share({ message: invitationMessage(roomCode) })
                .catch(() => setCodeNotice("Скопируй код, чтобы отправить его другу."));
            }} />
          </View>
          {!!codeNotice && <OnlineNotice>{codeNotice}</OnlineNotice>}
        </OnlineSheet>}
      </View>
    </Modal>;
  }

  const title = step === "create" ? "Выбери игру" : step === "join" ? "Войти по коду" : "Батл с друзьями";
  const sizes = game === "shake" || groupRounds ? [2, 3, 4] : [2];
  const dismiss = () => { if (scanning) stopScanner(); else if (!view.busy) close(); };
  return <Modal visible transparent animationType="slide" onRequestClose={dismiss}>
    <OnlineSheet height={height} bottom={bottom} title={title} onDismiss={dismiss}
      onBack={step !== "choice" && !view.busy ? scanning ? stopScanner : () => changeStep("choice") : undefined}>
      {step === "choice" ? <>
        <ActionButton label="Создать комнату" onPress={() => changeStep("create")} />
        <ActionButton label="Войти по коду" outline onPress={() => changeStep("join")} />
      </> : step === "create" ? <>
        <View style={s.games}>
          {games.map(item => <Pressable key={item.id} accessibilityRole="button"
            accessibilityState={{ selected: item.id === game, disabled: view.busy }} onPress={() => chooseGame(item.id)}
            disabled={view.busy} style={[s.game, item.id === "memory" && s.gameMemory, item.id === game && s.gameSelected]}>
            <Image source={gameArt[item.id]} style={s.gameImage} resizeMode="contain" fadeDuration={0} />
            <View style={s.gameText}><Text style={s.gameName}>{item.name}</Text><Text style={s.gameDescription}>{item.description}</Text></View>
            {item.id === game && <OnlineIcon path={onlineIcons.check} />}
          </Pressable>)}
        </View>
        {!!sizes.length && <View style={s.capacity}>
          <Text style={s.capacityLabel}>Игроков</Text>
          {sizes.map(size => <Pressable key={size} accessibilityRole="button" accessibilityState={{ selected: size === capacity }}
            disabled={view.busy} onPress={() => { setCapacity(size); match.setError(""); }}
            style={[s.capacityOption, size === capacity && s.gameSelected]}><Text style={s.capacityLabel}>{size}</Text></Pressable>)}
        </View>}
        <ActionButton label={view.busy ? "Создаём комнату…" : "Создать комнату"} disabled={view.busy} onPress={() => void match.create(game, capacity)} />
      </> : scanning ? <>
        {cameraPermission?.granted && foreground && <CameraView style={s.scanner} facing="back"
          barcodeScannerSettings={{ barcodeTypes: ["qr"] }} onMountError={() => setScanNotice("Не удалось включить камеру. Введи код вручную.")}
          onBarcodeScanned={({ data }) => {
            if (!scanOpen.current) return;
            const scanned = scannedRoomCode(data);
            if (!scanned) { setScanNotice("Это не QR-код комнаты УДАВ. Наведи камеру на код из лобби."); return; }
            joinRoom(scanned);
          }} />}
        <OnlineNotice>{scanNotice || (cameraPermission?.granted ? "Наведи камеру на QR-код комнаты." : "Включаем камеру…")}</OnlineNotice>
        <ActionButton label="Ввести код вручную" outline onPress={stopScanner} />
      </> : <>
        <CodeInput code={code} disabled={view.busy} onChange={value => { setCode(normalizeRoomCode(value)); match.setError(""); }} onSubmit={() => joinRoom(code)} />
        <ActionButton label={view.busy ? "Подключаем…" : "Войти в комнату"} disabled={view.busy || code.length !== 6} onPress={() => joinRoom(code)} />
        <ActionButton label="Сканировать QR" disabled={view.busy} outline onPress={() => void startScanner()} />
      </>}
      {!!view.error && <OnlineNotice>{view.error}</OnlineNotice>}
    </OnlineSheet>
  </Modal>;
}

function RoomQr({ code }: { code: string }) {
  const qr = roomQr(code);
  if (!qr) return null;
  return <View style={s.qr} accessible accessibilityRole="image" accessibilityLabel={`QR-код комнаты ${code}`}>
    <Svg width="100%" height="100%" viewBox={`0 0 ${qr.size} ${qr.size}`}><Path d={qr.path} fill="black" /></Svg>
  </View>;
}

function OnlineSheet({ height, bottom, title, onDismiss, onBack, children }: {
  height: number; bottom: number; title: string; onDismiss: () => void; onBack?: () => void; children: ReactNode;
}) {
  return <View style={[StyleSheet.absoluteFill, v.overlay]}>
    <Pressable style={StyleSheet.absoluteFill} onPress={onDismiss} accessibilityRole="button" accessibilityLabel="Закрыть окно" />
    <View style={[s.sheet, { maxHeight: height * .8, paddingBottom: bottom }]} accessibilityViewIsModal>
      <View style={v.handleZone}><View style={s.handle} /></View>
      {onBack && <Pressable accessibilityRole="button" accessibilityLabel="Назад" onPress={onBack} style={s.back}>
        <OnlineIcon path={onlineIcons.back} size={29} />
      </Pressable>}
      <Text accessibilityRole="header" style={s.sheetTitle}>{title}</Text>
      <View style={s.wave}><Wave width={190} /></View>
      <ScrollView keyboardShouldPersistTaps="handled" style={s.sheetScroll} contentContainerStyle={s.sheetBody}>{children}</ScrollView>
    </View>
  </View>;
}

function CodeInput({ code, disabled, onChange, onSubmit }: {
  code: string; disabled: boolean; onChange: (value: string) => void; onSubmit: () => void;
}) {
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const [focus, setFocus] = useState(false);
  return <View style={s.codeField}>
    <Pressable accessible={false} importantForAccessibility="no-hide-descendants" onPress={() => input.current?.focus()} style={s.cells}>
      {Array.from({ length: 6 }, (_, index) => <View key={index} style={[s.cell, focus && index === Math.min(code.length, 5) && s.cellFocus]}>
        <Text style={s.cellText}>{code[index]}</Text>
      </View>)}
    </Pressable>
    <TextInput ref={input} style={s.codeInput} accessibilityLabel="Код комнаты" editable={!disabled}
      autoCapitalize="characters" autoCorrect={false} value={code} onChangeText={onChange}
      caretHidden contextMenuHidden={false} returnKeyType="go" onSubmitEditing={onSubmit}
      onFocus={() => setFocus(true)} onBlur={() => setFocus(false)} />
  </View>;
}

const s = StyleSheet.create({
  qr: { width: 218, height: 218, maxWidth: "100%", alignSelf: "center", backgroundColor: "white", borderRadius: 12 },
  scanner: { width: "100%", aspectRatio: 16 / 9, backgroundColor: onlineInk, borderRadius: 16, overflow: "hidden" },
  screen: { flex: 1, backgroundColor: onlinePaper },
  sheet: { borderTopLeftRadius: 26, borderTopRightRadius: 26, backgroundColor: onlinePaper, overflow: "hidden" },
  handle: { width: 43, height: 5, borderRadius: 999, backgroundColor: "#918d8c" },
  back: { position: "absolute", top: 14, left: 12, zIndex: 2, alignItems: "center", justifyContent: "center", width: 40, height: 42 },
  wave: { alignSelf: "center", marginTop: 1, marginBottom: 8 },
  sheetTitle: { fontFamily: display, color: onlineInk, textAlign: "center", fontSize: 23, marginHorizontal: 49, includeFontPadding: false },
  sheetScroll: { flexGrow: 0, flexShrink: 1 },
  sheetBody: { paddingHorizontal: 17, paddingTop: 6, paddingBottom: 19, gap: 13 },
  games: { gap: 7 },
  game: { flexDirection: "row", alignItems: "center", gap: 7, borderWidth: 1.8, borderColor: onlineInk,
    minHeight: 72, borderRadius: 16, paddingHorizontal: 7 },
  gameMemory: { backgroundColor: onlineLilac },
  gameSelected: { backgroundColor: onlineLime },
  gameImage: { height: 82, width: "33%" },
  gameText: { flex: 1, gap: 3 },
  gameName: { fontFamily: display, color: onlineInk, fontSize: 16, includeFontPadding: false },
  gameDescription: { fontFamily: body, color: onlineInk, fontSize: 12, lineHeight: 14 },
  capacity: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7 },
  capacityOption: { width: 35, height: 33, borderWidth: 1, borderColor: onlineInk, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  capacityLabel: { fontFamily: bodyBold, color: onlineInk, fontSize: 14 },
  codeField: { marginBottom: 8 },
  cells: { flexDirection: "row", gap: 5 },
  cell: { flex: 1, aspectRatio: .95, borderRadius: 12, borderWidth: 1.6, borderColor: onlineInk, alignItems: "center", justifyContent: "center" },
  cellFocus: { borderWidth: 2.4, borderColor: "#7336a1" },
  cellText: { color: onlineInk, fontFamily: display, fontSize: 23, includeFontPadding: false },
  codeInput: { ...StyleSheet.absoluteFill, color: "transparent", backgroundColor: "transparent", padding: 0, fontSize: 16 },
  codeValue: { textAlign: "center", backgroundColor: onlineLilac, color: onlineInk, fontFamily: display, borderRadius: 17,
    paddingHorizontal: 8, paddingVertical: 11, fontSize: 38, letterSpacing: 1.3, includeFontPadding: false },
  shareActions: { flexDirection: "row", gap: 8, paddingTop: 3 },
});
