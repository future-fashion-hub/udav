import { BattleResult, GamePicker, MiniArena } from "./MiniGames";
import { defaultProfile, initialProfileRegistration, profileAvatars, profileStatuses, profileStorageKey, readProfile, type ProfileSettings } from "./profile-options";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { formatBattleDelta, games, localBattlePoints, type Game, type MiniGame } from "./mini-battle";
import { OnlineBattle, preloadOnlineGuest } from "./OnlineBattle";
import { RealtimeOnline, nativeGuestAccount, realtimeEnabled, resumeNativeBattle } from "./RealtimeOnline";
import { useGuestAccount } from "./use-guest-account";
import { achievementProgress, historyLabel, progressAvatar, useOnlineProgress, usePublicProgress } from "./use-online-progress";
import type { AvatarReference } from "./realtime-api";
import { useAvatarPhoto } from "./use-avatar-photo";
import { saveOnlineProfile } from "./profile-upload";
import { apiBase } from "./mvp-api";
import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { View, Text, Image, Pressable, ScrollView, TextInput, Modal, Keyboard, KeyboardAvoidingView, Platform, StatusBar, AppState, useWindowDimensions, StyleSheet } from "react-native";
import { SvgXml } from "react-native-svg";
import { pencilXml } from "./icons";
import { useFonts, DelaGothicOne_400Regular } from "@expo-google-fonts/dela-gothic-one";
import { DeviceMotion } from "expo-sensors";
import { SafeAreaProvider, initialWindowMetrics, useSafeAreaInsets } from "react-native-safe-area-context";
import { BattleScreen } from "./BattleScreen";
import { createStrokeDetector, decayProgress } from "./battle-motion";
import { achievements, stickers } from "./achievements";
import { ink, lime, images, cups, v, FullImage, ComicButton, Header, Showcase, Navigation, OpponentStats, Collection, SheetBody, DetailArt } from "./Visual";
export default function App() {
  const [accountVersion, setAccountVersion] = useState(0);
  return <SafeAreaProvider initialMetrics={initialWindowMetrics}>
    <UdavApp key={accountVersion} onAccountChanged={() => setAccountVersion(value => value + 1)} />
  </SafeAreaProvider>;
}
const profileChoiceStyles = StyleSheet.create({
  choice: { borderWidth: 1, borderColor: "#dfd4e7", borderRadius: 24, paddingHorizontal: 12, paddingVertical: 8 },
  selected: { borderColor: ink, backgroundColor: lime },
  avatar: { width: 56, height: 56, paddingHorizontal: 0, paddingVertical: 0, borderRadius: 28, alignItems: "center", justifyContent: "center" },
});
const guestStyles = StyleSheet.create({
  content: { alignItems: "center", gap: 12 },
  description: { ...v.body, marginVertical: 0, textAlign: "center" },
  error: { ...v.note, color: "#96263a", marginVertical: 0 },
  button: { marginVertical: 0 },
  card: { backgroundColor: "#f0dbfa", borderRadius: 17, padding: 12, marginTop: 13, alignItems: "center", gap: 3 },
});
type Match = { won: boolean; time: string; opponent?: string; game?: Game; delta?: number };
function UdavApp({ onAccountChanged }: { onAccountChanged: () => void }) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const top = Math.max(65, insets.top + 6);
  const bottom = Platform.OS === "android" ? 4 : Math.max(4, insets.bottom);
  const viewportHeight = height - (Platform.OS === "android" ? insets.bottom : 0);
  const homeWidth = Math.max(1, Math.min(width - 24, (viewportHeight - top - 62 - bottom - 108) / 1.802));
  const [fontsLoaded] = useFonts({ DelaGothicOne_400Regular, BattleNumbers: require("./assets/fonts/TitanOne-Regular.ttf"), UdavBody: require("./assets/fonts/Arimo-Regular.ttf"), UdavBodyBold: require("./assets/fonts/Arimo-Bold.ttf") });
  const [online, setOnline] = useState(false);
  const guest = useGuestAccount(realtimeEnabled, nativeGuestAccount);
  const expired = useSyncExternalStore(nativeGuestAccount.api.subscribeSession, nativeGuestAccount.api.sessionExpired);
  const [lastDelta, setLastDelta] = useState(0);
  const [miniGame, setMiniGame] = useState<MiniGame>("reaction");
  const [miniRound, setMiniRound] = useState(0);
  const [pickerOrigin, setPickerOrigin] = useState({ tab: "home", sheet: "challenge" });
  useEffect(() => {
    if (realtimeEnabled) {
      let mounted = true;
      void resumeNativeBattle().then(restored => { if (restored && mounted) setOnline(true); });
      return () => { mounted = false; };
    }
    preloadOnlineGuest();
  }, []);
  const [achievement, setAchievement] = useState(0),
    [achievementBack, setAchievementBack] = useState("");
  function showAchievement(i: number, back = "") {
    Keyboard.dismiss();
    setPinNotice("");
    setAchievement(i);
    setAchievementBack(back);
    setSheet("achievement");
  }
  function toggleAchievement() {
    setPinNotice("");
    if (realtimeEnabled) { void remote.togglePin(achievement).then(setPinNotice); return; }
    if (pins.includes(achievement))
      setPins((v) => v.filter((n) => n !== achievement));
    else if (pins.length < 3) setPins((v) => [...v, achievement]);
    else setPinNotice("На витрине только 3 места. Сними один стикер.");
  }
  const [selectedPlayer, setSelectedPlayer] = useState<{name: string; points: number; userId?: string; avatar?: AvatarReference}>({
    name: "Саша",
    points: 1480,
  });
  const [tab, setTab] = useState("home"),
    [sheet, setSheet] = useState(""),
    [points, setPoints] = useState(1240),
    [history, setHistory] = useState<Match[]>([
      { won: true, time: "Вчера, 21:42", opponent: "Саша" },
      { won: false, time: "Вчера, 20:15", opponent: "Аня Анаконда" },
    ]),
    [localPins, setPins] = useState([0, 1, 3]),
    [you, setYou] = useState(0),
    [rival, setRival] = useState(0),
    [playing, setPlaying] = useState(false),
    [result, setResult] = useState<boolean | null>(null),
    [sensor, setSensor] = useState(false);
  const remote = useOnlineProgress(realtimeEnabled && !expired ? nativeGuestAccount.api : undefined, guest.known, tab, achievements);
  const opponent = usePublicProgress(nativeGuestAccount.api, sheet === "player" ? selectedPlayer.userId : undefined);
  const pins = realtimeEnabled ? remote.pins : localPins;
  const headerPoints = realtimeEnabled ? expired ? undefined : remote.profile.data?.rating ?? guest.account?.rating : points;
  const onlineAvatar = (player: AvatarReference) => {
    const ref = progressAvatar(player, nativeGuestAccount.api.origin);
    return ref.url ? { uri: ref.url } : [images.me, stickers[0], stickers[1]][ref.builtin] ?? images.me;
  };
  const done = useRef(false),
    progress = useRef(0),
    lastShake = useRef(0);
  const [battleOpponent, setBattleOpponent] = useState("Саша");
  const starting = useRef(false);
  const [pinNotice, setPinNotice] = useState("");
  const [profile, setProfile] = useState<ProfileSettings>(defaultProfile);
  const { name, bio, avatar, status } = profile;
  const [profileDraft, setProfileDraft] = useState(profile);
  const [registrationDraft, setRegistrationDraft] = useState<ProfileSettings>(initialProfileRegistration);
  const [profileLoaded, setProfileLoaded] = useState(false);
  useEffect(() => {
    let mounted = true;
    void AsyncStorage.getItem(profileStorageKey).then(value => {
      if (mounted) {
        const saved = readProfile(value);
        setProfile(saved);
        if (value) setRegistrationDraft(saved);
      }
    }).catch(() => {}).finally(() => {
      if (mounted) setProfileLoaded(true);
    });
    return () => { mounted = false; };
  }, []);
  const avatarSources = [images.me, stickers[0], stickers[1]];
  const avatarSource = profile.avatarUrl ? { uri: profile.avatarUrl } : avatarSources[avatar];
  const avatarPhoto = useAvatarPhoto();
  function saveProfile(draft: ProfileSettings) {
    const saved = { ...draft, name: draft.name.trim() };
    setProfile(saved);
    setRegistrationDraft(saved);
    void AsyncStorage.setItem(profileStorageKey, JSON.stringify(saved)).catch(() => {});
  }

  async function submitProfile(draft: ProfileSettings, previous?: ProfileSettings) {
    if (!realtimeEnabled) { saveProfile(draft); return true; }
    return guest.submit(async () => {
      if (!guest.known && !previous) await nativeGuestAccount.api.startGuest();
      const { settings, identity } = await saveOnlineProfile(nativeGuestAccount.api, draft, previous, avatarPhoto.photo);
      saveProfile(settings);
      avatarPhoto.clear();
      remote.refresh();
      return identity;
    });
  }

  function replaceAccount() {
    void guest.submit(async () => {
      await AsyncStorage.removeItem(profileStorageKey);
      await nativeGuestAccount.replace();
      const account = nativeGuestAccount.api.identity();
      if (!account) throw new Error("Guest account unavailable");
      onAccountChanged();
      return account;
    });
  }

  function dismissGuest() {
    if (guest.busy) return;
    Keyboard.dismiss();
    avatarPhoto.clear();
    guest.dismiss();
  }

  function profileFields(draft: ProfileSettings, update: (next: ProfileSettings) => void, disabled = false) {
    return <>
      <Text style={v.label}>Имя</Text>
      <TextInput accessibilityLabel="Имя" editable={!disabled} maxLength={24} value={draft.name}
        onChangeText={value => update({ ...draft, name: value })} style={v.input} />
      <Text style={v.label}>О себе</Text>
      <TextInput accessibilityLabel="О себе" editable={!disabled} maxLength={100} value={draft.bio}
        onChangeText={value => update({ ...draft, bio: value })} style={v.input} />
      <Text style={v.label}>Аватар</Text>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {profileAvatars.map((option, index) => <Pressable key={option.art} accessibilityRole="button"
          accessibilityLabel={option.label} accessibilityState={{ selected: !avatarPhoto.photo && !draft.avatarUrl && draft.avatar === index, disabled }} disabled={disabled}
          onPress={() => { Keyboard.dismiss(); avatarPhoto.clear(); update({ ...draft, avatar: index, avatarAssetId: option.assetId, avatarUrl: undefined }); }}
          style={[profileChoiceStyles.choice, profileChoiceStyles.avatar, !avatarPhoto.photo && !draft.avatarUrl && draft.avatar === index && profileChoiceStyles.selected]}>
          <Image source={avatarSources[index]} style={{ width: 48, height: 48, borderRadius: 24 }} />
        </Pressable>)}
      </View>
      {realtimeEnabled && <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 8 }}>
        {(avatarPhoto.photo || draft.avatarUrl) && <Image accessibilityLabel="Предпросмотр фото"
          source={{ uri: avatarPhoto.photo?.preview ?? draft.avatarUrl }} style={{ width: 48, height: 48, borderRadius: 24 }} />}
        <Pressable accessibilityRole="button" style={profileChoiceStyles.choice} disabled={disabled || avatarPhoto.picking}
          onPress={() => { Keyboard.dismiss(); void avatarPhoto.pick(); }}><Text style={v.scoreText}>{avatarPhoto.picking ? "Открываем фото…" : "Выбрать фото"}</Text></Pressable>
        {(avatarPhoto.photo || draft.avatarUrl) && <Pressable accessibilityRole="button" style={profileChoiceStyles.choice} disabled={disabled}
          onPress={() => { avatarPhoto.clear(); update({ ...draft, avatar: 0, avatarAssetId: null, avatarUrl: undefined }); }}><Text style={v.scoreText}>Сбросить фото</Text></Pressable>}
      </View>}
      {!!avatarPhoto.error && <Text style={guestStyles.error} accessibilityLiveRegion="polite">{avatarPhoto.error}</Text>}
      <Text style={v.label}>Статус</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {profileStatuses.map((option, index) => <Pressable key={option} accessibilityRole="button"
          accessibilityState={{ selected: draft.status === index, disabled }} disabled={disabled}
          onPress={() => update({ ...draft, status: index })}
          style={[profileChoiceStyles.choice, draft.status === index && profileChoiceStyles.selected]}>
          <Text style={v.scoreText}>{option}</Text>
        </Pressable>)}
      </View>
    </>;
  }
  const finish = useCallback((won: boolean, game: Game = "shake") => {
    if (done.current) return;
    done.current = true;
    setPlaying(false);
    setResult(won);
    const delta = won ? localBattlePoints : -Math.min(points, localBattlePoints);
    setLastDelta(delta);
    setPoints(p => p + delta);
    setHistory((h) => [
      {
        won,
        opponent: battleOpponent,
        game,
        delta,
        time: new Date().toLocaleTimeString("ru", {
          hour: "2-digit",
          minute: "2-digit",
        }),
      },
      ...h,
    ]);
  }, [battleOpponent, points]);
  async function start() {
    if (apiBase) { setSheet(""); setOnline(true); return; }
    if (starting.current) return;
    starting.current = true;
    try {
      let allowed = false;
      try {
        if (await DeviceMotion.isAvailableAsync()) {
          const permission = await DeviceMotion.requestPermissionsAsync();
          allowed = permission.granted;
        }
      } catch { /* Unsupported/denied sensors must never prevent screen entry. */ }
      setSensor(false);
      setSheet("");
      setTab("battle");
      setResult(null);
      setYou(0); setRival(0);
      progress.current = 0;
      lastShake.current = 0;
      done.current = false;
      setPlaying(allowed);
    } catch { setPlaying(false); }
    finally { starting.current = false; }
  }
  useEffect(() => {
    if (!playing || tab !== "battle") return;
    let active = true, foreground = AppState.currentState === "active", received = false, n = 0;
    let lastTick = Date.now(), gravity: number | null = null;
    let subscription: { remove: () => void } | undefined;
    const detect = createStrokeDetector();
    const appState = AppState.addEventListener("change", state => {
      foreground = state === "active";
      lastTick = Date.now(); lastShake.current = lastTick;
    });
    const timer = setInterval(() => {
      const now = Date.now(), elapsed = Math.min(250, now - lastTick);
      lastTick = now;
      if (!received || !foreground || done.current) return;
      progress.current = decayProgress(progress.current, elapsed, now - lastShake.current);
      setYou(progress.current);
      n = Math.min(100, n + elapsed * .004);
      setRival(n);
      if (n >= 100) finish(false);
    }, 100);
    (async () => {
      try {
        if (!await DeviceMotion.isAvailableAsync() || !active) return;
        DeviceMotion.setUpdateInterval(50);
        subscription = DeviceMotion.addListener(measurement => {
          if (!active || !foreground || done.current) return;
          if (!received) { received = true; setSensor(true); }
          let vertical = measurement.acceleration?.y;
          if (vertical == null) {
            const raw = measurement.accelerationIncludingGravity?.y;
            if (typeof raw !== "number" || !Number.isFinite(raw)) return;
            gravity = gravity === null ? raw : gravity * .9 + raw * .1;
            vertical = raw - gravity;
          }
          // DeviceMotion supplies gyro rotation as well as linear acceleration.
          // Reject fast twisting; the actual stroke is translation along phone Y.
          const rotation = measurement.rotationRate;
          if (rotation && Math.max(Math.abs(rotation.alpha), Math.abs(rotation.beta), Math.abs(rotation.gamma)) > 300) return;
          const now = Date.now();
          if (detect(vertical, now)) {
            lastShake.current = now;
            progress.current = Math.min(100, progress.current + 7);
            setYou(progress.current);
            if (progress.current >= 100) finish(true);
          }
        });
      } catch { if (active) setSensor(false); }
    })();
    return () => {
      active = false; clearInterval(timer); subscription?.remove(); appState.remove();
    };
  }, [playing, tab, finish]);
  function exitBattle(destination = "home") {
    done.current = true;
    setPlaying(false);
    setTab(destination);
  }
  function go(next: string) { Keyboard.dismiss(); if (next !== "battle") { done.current = true; setPlaying(false); } setTab(next); }
  function openSheet(next: string) {
    if (sheet === "edit" && guest.busy) return;
    Keyboard.dismiss();
    if (apiBase && next === "invite") {
      if (expired) guest.open(); else setOnline(true);
      return;
    }
    if (next === "edit" && realtimeEnabled && (expired || !remote.enabled)) { guest.open(); return; }
    if (next === "edit" || sheet === "edit") { avatarPhoto.clear(); guest.clearError(); }
    if (next === "edit") setProfileDraft(profile);
    setPinNotice(""); setSheet(next);
  }
  function showGames() {
    setBattleOpponent(sheet === "player" ? selectedPlayer.name : "Саша");
    setPickerOrigin({ tab, sheet });
    setSheet("");
    setTab("games");
  }
  function startMini(game: MiniGame) {
    done.current = false;
    setPlaying(false);
    setMiniGame(game);
    setMiniRound(value => value + 1);
    setTab("mini");
  }
  const finishMini = useCallback((won: boolean) => finish(won, miniGame), [finish, miniGame]);
  function chooseGame(game: Game) {
    if (game === "shake") void start();
    else startMini(game);
  }
  const sheetTitle = sheet === "achievement" ? "Достижение" : sheet === "achievements" ? "Твоя коллекция" : sheet === "edit" ? "Твой змеиный стиль" : sheet === "invite" ? "Позови своего удава" : sheet === "player" ? "Профиль игрока" : "Батл с Сашей";
  const shakeFinished = tab === "battle" && result !== null;
  const homeHeader = <View style={{ height: homeWidth * 230 / 852, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <FullImage source={images.logo} width={homeWidth * .34} />
        <Pressable accessibilityLabel="Рейтинг" onPress={() => go("rank")}
          style={[v.score, { maxWidth: homeWidth * .44, borderWidth: 2, borderRadius: 12, boxShadow: "1px 1.5px 0 #17120e, 2px 3px 0 #17120e", paddingHorizontal: 9, paddingVertical: 5 }]}>
          <Text numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.25}
            style={v.scoreText}>★ {headerPoints?.toLocaleString("ru") ?? "—"}</Text>
        </Pressable>
        <Pressable accessibilityLabel="Мой профиль" onPress={() => go("profile")}><Image source={avatarSource} style={{ width: homeWidth * .15, height: homeWidth * .15, borderRadius: homeWidth }} /></Pressable>
      </View>;
  if (!fontsLoaded || !profileLoaded) return <View style={v.app} />;
  return <View style={v.app}><View style={{ flex: 1, marginBottom: Platform.OS === "android" ? insets.bottom : 0 }}>
    <StatusBar barStyle="dark-content" />
    {tab === "home" ? <View style={{ flex: 1, paddingTop: top, paddingBottom: 62 + bottom, alignItems: "center", justifyContent: "center" }}><View style={{ width: homeWidth }}>
      {homeHeader}
      <FullImage source={images.hero} width={homeWidth} />
      {!realtimeEnabled && <Pressable accessibilityRole="button" accessibilityLabel="Саша рядом" onPress={() => openSheet("challenge")} style={{ height: homeWidth * 199 / 852, overflow: "hidden" }}><View style={{ left: homeWidth * .132, width: homeWidth * .705, overflow: "hidden" }}><FullImage source={images.nearby} width={homeWidth} /></View></Pressable>}
      <Pressable accessibilityRole="button" onPress={() => openSheet(realtimeEnabled ? "invite" : "challenge")} style={[v.button, { width: "94.48%", minHeight: 64, alignSelf: "center", flexDirection: "row", gap: 12, alignItems: "center", paddingHorizontal: 20, paddingVertical: 15, marginTop: 0, marginBottom: 5 }]}><Text style={[v.buttonText, { fontSize: 17, lineHeight: 22.1 }]}>{realtimeEnabled ? "Онлайн-батл" : "Вызвать на батл"}</Text><Image source={images.bolt} style={{ width: 38, height: 38, resizeMode: "contain", transform: [{ translateY: 3 }] }} /></Pressable>
      {realtimeEnabled ? <><ComicButton outline onPress={showGames}>Тренировка</ComicButton><Text style={v.note}>Тренировка не меняет онлайн-рейтинг</Text></> :
        <Pressable accessibilityLabel="Пригласить друга" onPress={() => openSheet("invite")} style={{ alignSelf: "center", marginTop: 2.35, marginBottom: 12 }}><FullImage source={images.invite} width={homeWidth * .561} /></Pressable>}
    </View></View> : tab === "games" || tab === "mini" || shakeFinished ? <View style={{ flex: 1, paddingTop: top, paddingBottom: 58 + bottom }}>
      <View style={{ alignSelf: "center", width: homeWidth }}>{homeHeader}</View>
      {tab === "games" ? <GamePicker opponent={battleOpponent} onChoose={chooseGame} onBack={() => { setTab(pickerOrigin.tab); setSheet(pickerOrigin.sheet); }} />
        : shakeFinished ? <BattleResult game="shake" won={result === true} delta={lastDelta} opponent={battleOpponent}
          score={`${Math.round(you)}% : ${Math.round(rival)}%`} onReplay={() => { void start(); }} onBack={() => go("games")} />
        : <MiniArena key={miniRound} game={miniGame} delta={lastDelta} opponent={battleOpponent} onFinish={finishMini} onReplay={() => startMini(miniGame)} onExit={() => go("games")} />}
    </View> : tab === "battle" ? <View style={{ flex: 1, paddingTop: top, paddingHorizontal: 20, paddingBottom: bottom + 8 }}>
      <View style={{ height: 62, marginBottom: 8 }}><Header points={points} onHome={() => go("home")} onRank={() => go("rank")} /></View>
      <BattleScreen width={width - 40} you={you} rival={rival} opponent={battleOpponent} avatar={avatarSource} result={result} paused={!sensor} onReplay={start} onHistory={() => exitBattle("profile")} onExit={() => exitBattle()} />
    </View> : <ScrollView key={tab} contentContainerStyle={[v.content, { paddingTop: top }]}>
      <Header points={headerPoints} onHome={() => go("home")} onRank={() => go("rank")} />
      {tab === "rank" && <>
        <Text style={[v.eyebrow, { marginTop: 0 }]}>ЛИГА ТРЯСКИ</Text><Text style={[v.title, { marginTop: 0, marginBottom: 2 }]}>Кто главный трясун?</Text>
        {realtimeEnabled ? <>
          {!remote.enabled && <ComicButton onPress={guest.open}>{expired ? "Сессия истекла" : "Открыть гостевой аккаунт"}</ComicButton>}
          {remote.rank.busy && !remote.rank.data && <Text style={v.note}>Загружаем рейтинг…</Text>}
          <View style={v.ranking}>{remote.rankedRows.map(row => {
            const self = row.userId === remote.self?.userId;
            return <Pressable key={row.userId} accessibilityRole="button" onPress={() => {
              if (self) go("profile"); else { setSelectedPlayer({ name: row.name, points: row.rating, userId: row.userId, avatar: row }); openSheet("player"); }
            }} style={[v.rankRow, { backgroundColor: self ? lime : undefined }]}>
              {row.rank <= 3 ? <Image source={cups[row.rank - 1]} style={v.rankCup} /> : <Text style={v.rankNumber}>{row.rank}</Text>}
              <Image source={onlineAvatar(row)} style={v.avatar} /><View style={{ flex: 1 }}><Text style={v.rankName}>{row.name}</Text>{self && <Text style={v.rankSub}>Это ты</Text>}</View><Text style={v.rankPoints}>{row.rating.toLocaleString("ru")}</Text>
            </Pressable>;
          })}</View>
          {!!remote.rank.error && <><Text style={v.note}>{remote.rank.error}</Text><ComicButton outline onPress={remote.refresh}>Повторить</ComicButton></>}
          {remote.rank.data?.nextCursor && <ComicButton outline disabled={remote.rank.pending || remote.rank.busy} onPress={() => void remote.rank.more()}>Показать ещё</ComicButton>}
        </> : <><Text style={[v.body, { marginBottom: 0 }]}>Победа +25 · Поражение −25</Text>
        <View style={v.ranking}>{[{ name: "Тряси_и_плачь", points: 2180 }, { name: "Аня Анаконда", points: 1925 }, { name: "Саша", points: 1480 }, { name, points, self: true }].sort((a, b) => b.points - a.points).map((player, index) => <Pressable key={player.self ? "self" : player.name} accessibilityRole="button" onPress={() => { if (player.self) go("profile"); else { setSelectedPlayer(player); openSheet("player"); } }} style={[v.rankRow, { backgroundColor: player.self ? lime : ["#f2e5ff", "#eee9e2", "#f2ddc7"][index] }]}>
          {index < 3 ? <Image source={cups[index]} style={v.rankCup} /> : <Text style={v.rankNumber}>{index + 1}</Text>}
          <Image source={player.self ? avatarSource : images.sasha} style={v.avatar} />
          <View style={{ flex: 1 }}><Text style={v.rankName}>{player.name}</Text>{player.self && <Text style={v.rankSub}>Это ты. Красавчик!</Text>}</View><Text style={v.rankPoints}>{player.points.toLocaleString("ru")}</Text>
        </Pressable>)}</View><Text style={v.note}>Демонстрационный рейтинг</Text></>}
      </>}
      {tab === "profile" && <>
        <View style={v.profileTop}><View style={v.avatarWrap}><Image source={avatarSource} style={v.profileAvatar} /><Image source={images.crown} style={v.crown} /><Pressable accessibilityLabel="Редактировать профиль" onPress={() => openSheet("edit")} style={v.edit}><SvgXml xml={pencilXml} width={22} height={22} color={ink} /></Pressable></View><Text style={[v.eyebrow, { marginTop: 0, textAlign: "center" }]}>{profileStatuses[status].toLocaleUpperCase("ru")}</Text><Text style={v.profileName}>{name}</Text><Text style={[v.body, { textAlign: "center", marginBottom: 0 }]}>{bio}</Text></View>
        <View style={v.stats}>{[[realtimeEnabled ? remote.profile.data?.stats?.wins ?? "—" : history.filter(m => m.won).length, "Побед"], [headerPoints ?? "—", "Очков"], [realtimeEnabled ? remote.profile.data?.stats?.total ?? "—" : history.length, "Батлов"]].map(([value, label], index) => <View key={label} style={[v.stat, index === 1 && v.statMiddle]}><Text style={v.statNumber}>{value}</Text><Text style={v.small}>{label}</Text></View>)}</View>
        {realtimeEnabled && <View style={guestStyles.card}>
          {expired ? <><Text style={v.note}>Сессия истекла</Text><ComicButton outline onPress={guest.open}>Новый гостевой аккаунт</ComicButton></> : guest.account || remote.profile.data ? <>
            <Text style={v.small}>Гостевой аккаунт</Text>
            <Text style={v.historyName}>{remote.profile.data?.name ?? guest.account?.name}</Text>
            <Text style={v.small}>{headerPoints?.toLocaleString("ru") ?? "—"} очков онлайн</Text>
          </> : <ComicButton outline style={guestStyles.button} onPress={guest.open}>
            {guest.known ? "Открыть гостевой аккаунт" : "Создать гостевой аккаунт"}
          </ComicButton>}
        </View>}
        <Text style={v.h2}>На витрине</Text>
        {realtimeEnabled && (remote.profile.error || remote.collection.error) && <><Text style={v.note}>{remote.profile.error || remote.collection.error}</Text><ComicButton outline onPress={remote.refresh}>Повторить</ComicButton></>}
        <Showcase ids={pins} onSelect={id => showAchievement(id)} /><ComicButton outline style={{ marginTop: 0, marginBottom: 0 }} onPress={() => openSheet("achievements")}>{`Выбрать достижения · ${pins.length}/3`}</ComicButton>
        <Text style={v.h2}>История батлов</Text>{realtimeEnabled ? <>
          {!remote.enabled && <Text style={v.note}>Открой гостевой аккаунт, чтобы увидеть историю.</Text>}
          {remote.history.busy && !remote.history.data && <Text style={v.note}>Загружаем историю…</Text>}
          {remote.history.data?.items.map(item => {
            const row = historyLabel(item);
            return <View style={v.history} key={item.id}><Image source={onlineAvatar(row.avatar ?? {})} style={v.historyAvatar} />
              <View style={{ flex: 1 }}><Text style={v.historyName}>{row.opponent}</Text><Text style={v.historySub}>{row.detail}</Text></View>
              <Text style={v.historyName}>{formatBattleDelta(item.ratingDelta)}</Text></View>;
          })}
          {remote.history.data?.items.length === 0 && <Text style={v.note}>Здесь появятся сыгранные батлы.</Text>}
          {!!remote.history.error && <><Text style={v.note}>{remote.history.error}</Text><ComicButton outline onPress={remote.refresh}>Повторить</ComicButton></>}
          {remote.history.data?.nextCursor && <ComicButton outline disabled={remote.history.pending || remote.history.busy} onPress={() => void remote.history.more()}>Показать ещё</ComicButton>}
        </> : history.length === 0 ? <View style={{ paddingVertical: 12 }}><Text style={[v.body, { textAlign: "center" }]}>Пока тихо. Самое время пошуметь!</Text><ComicButton onPress={() => go("home")}>Найти соперника</ComicButton></View> : history.map((match, index) => <View key={index} style={v.history}><Image source={images.sasha} style={v.historyAvatar} /><View style={{ flex: 1 }}><Text style={v.historyName}>{match.opponent || "Саша"}</Text><Text style={v.historySub}>{match.won ? "Победа!" : "Реванш ещё будет"} · {match.time}{match.game && match.game !== "shake" ? ` · ${games.find(game => game.id === match.game)?.name}` : ""}</Text></View><Text style={v.historyName}>{formatBattleDelta(match.delta ?? (match.won ? 25 : -15))}</Text></View>)}
      </>}
    </ScrollView>}
    {(tab !== "battle" || shakeFinished) && <Navigation tab={tab === "games" || tab === "mini" || shakeFinished ? "home" : tab} bottom={bottom} onChange={go} />}
    {online && (realtimeEnabled
      ? <RealtimeOnline onClose={() => setOnline(false)} onNavigate={go} onFinished={remote.afterBattle} expired={expired}
        onExpired={() => { setOnline(false); guest.open(); }} avatar={avatarSource} width={width} height={viewportHeight} top={top} bottom={insets.bottom + 4} />
      : <OnlineBattle onClose={() => setOnline(false)} width={width} height={viewportHeight} top={top} bottom={insets.bottom + 4} />)}
    {realtimeEnabled && guest.visible && !online && !sheet && (tab === "home" || tab === "profile" || tab === "rank") &&
      <Modal visible transparent animationType="slide" onRequestClose={dismissGuest}>
        <KeyboardAvoidingView style={v.overlay} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <Pressable style={StyleSheet.absoluteFill} onPress={dismissGuest} accessibilityLabel="Закрыть окно" />
          <View style={[v.sheet, { maxHeight: viewportHeight * .8, paddingBottom: bottom }]} accessibilityViewIsModal>
            <View style={v.handleZone}><View style={v.handle} /></View>
            <Text style={v.sheetTitle} accessibilityRole="header">{expired ? "Сессия истекла" : guest.known ? "Твой аккаунт в УДАВ" : "Создай профиль"}</Text>
            <SheetBody>
              {expired ? <Text style={guestStyles.description}>У нового гостя будет своя история, рейтинг и достижения.</Text> : guest.known ? <Text style={guestStyles.description}>Открой гостевой аккаунт, чтобы увидеть имя и рейтинг онлайн.</Text>
                : profileFields(registrationDraft, setRegistrationDraft, guest.busy)}
              <View style={guestStyles.content}>
              {!!guest.error && <Text style={guestStyles.error} accessibilityLiveRegion="polite">{guest.error}</Text>}
              <ComicButton disabled={guest.busy || (!expired && (avatarPhoto.picking || (!guest.known && !registrationDraft.name.trim())))} style={guestStyles.button} onPress={() => {
                Keyboard.dismiss();
                if (expired) { replaceAccount(); return; }
                void (guest.known ? guest.submit() : submitProfile(registrationDraft)).then(success => {
                  if (!success) return;
                  go("profile");
                });
              }}>{guest.busy ? "Подключаем…" : expired ? "Создать новый гостевой аккаунт" : guest.known ? "Открыть аккаунт" : "Создать профиль"}</ComicButton>
              <ComicButton outline disabled={guest.busy} style={guestStyles.button} onPress={dismissGuest}>Позже</ComicButton>
            </View></SheetBody>
          </View>
        </KeyboardAvoidingView>
      </Modal>}
    <Modal visible={!!sheet} transparent animationType="slide" statusBarTranslucent onRequestClose={() => openSheet("")}>
      <KeyboardAvoidingView style={v.overlay} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <Pressable style={StyleSheet.absoluteFill} accessibilityLabel="Закрыть окно" onPress={() => openSheet("")} />
        <View style={[v.sheet, { height: sheet === "achievements" ? height * .88 : undefined, maxHeight: height * (sheet === "achievements" ? .88 : .82), marginBottom: Platform.OS === "android" ? insets.bottom : 0 }]}>
          <Pressable accessibilityLabel="Закрыть окно" onPress={() => openSheet("")} style={v.handleZone}><View style={v.handle} /></Pressable><Text style={v.sheetTitle}>{sheetTitle}</Text>
          {sheet === "achievements" ? <Collection pins={pins} onSelect={id => showAchievement(id, "achievements")} onDone={() => openSheet("")}
            notice={pinNotice || remote.collection.error} states={realtimeEnabled ? remote.achievements.map(item => ({ label: achievementProgress(item), unlocked: item?.state === "unlocked" })) : undefined} /> : <SheetBody>
            {(sheet === "challenge" || sheet === "player") && <>
              <Image source={sheet === "player" && selectedPlayer.userId ? onlineAvatar(opponent.data ?? selectedPlayer.avatar ?? {}) : images.sasha} style={[v.sheetAvatar, { height: 65 * 197 / 169 }]} />
              <Text style={v.sheetH2}>{sheet === "player" ? opponent.data?.name ?? selectedPlayer.name : "Ну что, вздёрнем?"}</Text>
              {sheet === "player" && selectedPlayer.userId && <Text style={v.note}>{opponent.error || opponent.data?.bio}</Text>}
              <OpponentStats rating={sheet === "player" ? opponent.data?.rating ?? selectedPlayer.points : 1480}
                wins={sheet === "player" && selectedPlayer.userId ? opponent.data?.stats?.wins ?? "—" : undefined}
                losses={sheet === "player" && selectedPlayer.userId ? opponent.data?.stats?.losses ?? "—" : undefined} />
              <Showcase ids={sheet === "player" && selectedPlayer.userId ? remote.showcasePins(opponent.data?.showcase) : [0, 1, 3]} onSelect={id => showAchievement(id, sheet)} />
              {sheet === "challenge" && <Text style={[v.body, { textAlign: "center", fontWeight: "700" }]}>Победа +25 · Поражение −25</Text>}
              {(sheet !== "player" || !selectedPlayer.userId) && <ComicButton onPress={showGames}>{sheet === "player" ? "Батл" : "Начать батл"}</ComicButton>}
            </>}
            {sheet === "achievement" && <><DetailArt source={stickers[achievement]} />
              <Text style={v.detailTitle}>{remote.achievements[achievement]?.name ?? achievements[achievement].name}</Text>
              <Text style={[v.body, { textAlign: "center" }]}>{remote.achievements[achievement]?.description ?? achievements[achievement].desc}</Text>
              {realtimeEnabled && achievementBack !== "player" && <Text style={v.note}>{achievementProgress(remote.achievements[achievement]) || (remote.collection.busy ? "Загружаем…" : remote.collection.error || "Прогресс пока недоступен")}</Text>}
              {achievementBack !== "challenge" && achievementBack !== "player" && <><Text style={v.notice}>{pinNotice}</Text>
                <ComicButton disabled={realtimeEnabled && (remote.savingPins || remote.collection.busy || remote.achievements[achievement]?.state !== "unlocked")}
                  onPress={toggleAchievement}>{pins.includes(achievement) ? "Снять с витрины" : "Выставить на витрину"}</ComicButton></>}
              <ComicButton outline style={{ backgroundColor: "#f1e7db" }} onPress={() => openSheet(achievementBack)}>Назад</ComicButton></>}
            {sheet === "invite" && <Text style={v.note}>Приглашения по коду доступны после подключения к серверу.</Text>}
            {sheet === "edit" && <>
              {profileFields(profileDraft, setProfileDraft, guest.busy)}
              {!!guest.error && <Text style={guestStyles.error} accessibilityLiveRegion="polite">{guest.error}</Text>}
              <ComicButton disabled={guest.busy || avatarPhoto.picking || !profileDraft.name.trim()} onPress={() => {
                Keyboard.dismiss();
                void submitProfile(profileDraft, profile).then(success => { if (success) setSheet(""); });
              }}>{guest.busy ? "Сохраняем…" : "Сохранить"}</ComicButton>
            </>}
          </SheetBody>}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  </View></View>;
}
