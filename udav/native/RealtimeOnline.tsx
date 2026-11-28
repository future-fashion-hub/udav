import { useEffect, useState } from "react";
import { AppState, Keyboard, Modal, Share, Text, TextInput, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Clipboard from "expo-clipboard";
import { randomUUID } from "expo-crypto";
import { deleteItemAsync, getItemAsync, setItemAsync } from "expo-secure-store";
import { DeviceMotion } from "expo-sensors";
import { BattleScreen } from "./BattleScreen";
import { BattleResult, MiniArenaView } from "./MiniGames";
import { games, type Game } from "./mini-battle";
import { createRealtimeApi, type Storage } from "./realtime-api";
import { RealtimeBattle } from "./realtime-battle";
import { onlineMotion, useRealtimeBattle } from "./use-realtime-battle";
import { ComicButton, Header, Navigation, SheetBody, v } from "./Visual";

const origin = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, "") ?? "";
export const realtimeEnabled = process.env.EXPO_PUBLIC_REALTIME_ENABLED === "1" && /^https:\/\/[^/?#]+$/i.test(origin);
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

export function resumeNativeBattle() {
  return match.restore();
}

export function RealtimeOnline({ width, height, top, bottom, onClose, onNavigate }: {
  width: number; height: number; top: number; bottom: number; onClose: () => void; onNavigate: (tab: string) => void;
}) {
  const view = useRealtimeBattle(match);
  const [game, setGame] = useState<Game>("shake");
  const [code, setCode] = useState("");
  const [sensorBusy, setSensorBusy] = useState(false);
  const shake = view.room?.game === "shake";
  const sensing = shake && view.active && view.connected;

  useEffect(() => {
    match.setForeground(AppState.currentState === "active");
    const subscription = AppState.addEventListener("change", state => match.setForeground(state === "active"));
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
    match.leave();
    onClose();
  }

  function navigate(tab: string) {
    close();
    onNavigate(tab);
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

  if (view.room && (view.active || view.result)) {
    const mode = view.room.game;
    const replay = () => { setGame(mode); setCode(""); match.leave(); };
    return <Modal visible onRequestClose={close} animationType="none">
      <View style={[v.app, { paddingTop: top, paddingBottom: bottom, paddingHorizontal: 20 }]}>
        <Header points={view.final?.rating ?? view.self?.rating ?? 0} onHome={() => navigate("home")} onRank={() => navigate("rank")} />
        {(!view.connected && !view.result || !!view.error) && <Text accessibilityLiveRegion="polite" style={v.note}>{view.error || view.lobbyStatus}</Text>}
        {view.result && view.final ? <BattleResult game={mode} {...view.final} outcome={view.result.outcome}
          opponent="Соперник" onReplay={replay} onBack={close} />
          : mode === "shake" ? <BattleScreen width={width - 40} you={view.you?.progress ?? 0} rival={view.rival?.progress ?? 0}
            opponent="Соперник" paused={false} result={null} onExit={close} onReplay={replay} onHistory={close} />
            : view.mini && <MiniArenaView game={mode} state={view.mini} opponent="Соперник" onPress={match.press}
              remaining={view.remaining} roundScore controlsDisabled={view.controlsDisabled} onReplay={replay} onExit={close} />}
        {mode !== "shake" && <Navigation tab="home" bottom={4} onChange={navigate} />}
      </View>
    </Modal>;
  }

  return <Modal visible transparent animationType="slide" onRequestClose={close}>
    <View style={[v.overlay, { paddingBottom: bottom }]}>
      <View style={[v.sheet, { maxHeight: height * .86 }]}>
        <View style={v.handleZone}><View style={v.handle} /></View>
        <Text style={v.sheetTitle}>Батл с другом</Text>
        <SheetBody>
          {!!view.error && <Text accessibilityLiveRegion="polite" style={v.note}>{view.error}</Text>}
          {view.room ? <>
            <Text style={v.note}>{view.gameName}</Text>
            <Text selectable style={v.sheetH2}>{view.room.code}</Text>
            <ComicButton onPress={() => {
              void Share.share({ message: `Залетай на батл в УДАВ! Открой «Пригласить друга» и введи код ${view.room?.code}.` })
                .catch(() => match.setError("Не удалось поделиться. Скопируй код комнаты."));
            }}>Поделиться приглашением</ComicButton>
            <ComicButton outline onPress={() => {
              void Clipboard.setStringAsync(view.room?.code ?? "").catch(() => match.setError("Не удалось скопировать код."));
            }}>Скопировать код</ComicButton>
            <Text accessibilityLiveRegion="polite" style={view.state?.phase === "countdown" ? v.sheetH2 : v.note}>{view.lobbyStatus}</Text>
            {view.canReady && <ComicButton disabled={sensorBusy || view.readyPending} onPress={() => void ready()}>Готов</ComicButton>}
            {!view.connected && !!view.error && <ComicButton outline onPress={match.reconnectNow}>Подключиться снова</ComicButton>}
          </> : <>
            <Text style={v.note}>Выбери игру и создай комнату</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {games.map(item => <ComicButton key={item.id} outline={game !== item.id} disabled={view.busy}
                onPress={() => setGame(item.id)}>{item.name}</ComicButton>)}
            </View>
            <ComicButton disabled={view.busy} onPress={() => { Keyboard.dismiss(); void match.enter(game); }}>Создать батл</ComicButton>
            <TextInput style={v.input} value={code} onChangeText={value => setCode(value.toUpperCase())}
              autoCapitalize="characters" autoCorrect={false} maxLength={6} placeholder="Код комнаты" accessibilityLabel="Код комнаты" />
            <ComicButton outline disabled={view.busy} onPress={() => { Keyboard.dismiss(); void match.enter(game, code); }}>Войти по коду</ComicButton>
          </>}
          <ComicButton outline onPress={close}>На главную</ComicButton>
        </SheetBody>
      </View>
    </View>
  </Modal>;
}
