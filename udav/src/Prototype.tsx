import { BattleResult, GamePicker, MiniArena } from "./MiniGames";
import { WebOnlineBattle, resumeWebBattle, webGuestAccount, webRealtimeEnabled } from "./WebOnlineBattle";
import { isBattlePreviewUrl } from "./WebBattlePreview";
import { defaultProfile, initialProfileRegistration, profileAvatars, profileStatuses, profileStorageKey, readProfile, type ProfileSettings } from "../native/profile-options";
import { formatBattleDelta, games, localBattlePoints, type Game, type MiniGame } from "../native/mini-battle";
import { useGuestAccount } from "../native/use-guest-account";
import { achievementProgress, historyLabel, progressAvatar, useOnlineProgress, usePublicProgress } from "../native/use-online-progress";
import type { AvatarReference } from "../native/realtime-api";
import { saveOnlineProfile } from "../native/profile-upload";
import { useAvatarPhoto } from "./use-avatar-photo";
import { Icon } from "@mdi/react";
import { mdiLightningBolt, mdiTrophy, mdiSnake } from "@mdi/js";
import { Pencil1Icon } from "@radix-ui/react-icons";
import "@fontsource/dela-gothic-one/cyrillic-400.css";
import "@fontsource/dela-gothic-one/latin-400.css";
import { useCallback, useState, useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { createStrokeDetector, decayProgress } from "./battle-motion";
import {
  MobileScroll,
  BottomSheet,
  KeyboardInput,
  useKeyboard,
  useMobileDevice,
} from "./mobile";
const a = (n: string) => `/assets/udav/${n}.png?v=11`;
const achievements = [
  {
    name: "Самый быстрый трясун дикого запада",
    desc: "Победи за 5 секунд",
    art: "sticker-0",
  },
  {
    name: "Твой удав в шоке",
    desc: "Отыграйся с отставания в 50%",
    art: "sticker-1",
  },
  {
    name: "Вялый удав",
    desc: "Проиграй, не заполнив половину шкалы",
    art: "sticker-2",
  },
  {
    name: "Скрестить шпаги",
    desc: "Сыграй первый дружеский батл",
    art: "sticker-3",
  },
  { name: "Душитель рекордов", desc: "Одержи 10 побед", art: "sticker-4" },
  {
    name: "Рука Таноса",
    desc: "Победи 6 раз подряд — собери все камни",
    art: "sticker-6",
  },
  {
    name: "Ночной шалун",
    desc: "Сыграй батл между 00:00 и 05:00",
    art: "sticker-7",
  },
  { name: "Классно настругал", desc: "Одержи 25 побед", art: "sticker-8" },
  {
    name: "Король трясунов",
    desc: "Займи первое место в рейтинге",
    art: "sticker-9",
  },
  {
    name: "Трясу не хуже бармена",
    desc: "Сыграй 20 батлов",
    art: "sticker-10",
  },
  { name: "Сделал яичницу", desc: "Победи два раза подряд", art: "sticker-11" },
  { name: "Дисциплина", desc: "Сыграй батлы 7 дней подряд", art: "sticker-12" },
  { name: "Лоботряс", desc: "Сыграй 10 батлов за день", art: "sticker-13" },
  { name: "Ну ты и драчун", desc: "Сыграй 50 батлов", art: "sticker-14" },
  {
    name: "До победы всего 15 сантиметров",
    desc: "Проиграй, заполнив не меньше 85% шкалы",
    art: "sticker-15",
  },
  { name: "Любитель печенек", desc: "Потерпи 10 поражений", art: "sticker-16" },
  {
    name: "Каждый трясёт как он хочет",
    desc: "Сыграй батлы с 5 разными соперниками",
    art: "sticker-17",
  },
  {
    name: "Вставил без тряски",
    desc: "Победи без единого встряхивания",
    art: "sticker-18",
  },
  {
    name: "Сделал милкшейк",
    desc: "Заполни шкалу за 10 секунд",
    art: "sticker-19",
  },
  { name: "Рука в мозолях", desc: "Сыграй 100 батлов", art: "sticker-20" },
  {
    name: "Сбрей свои джунгли",
    desc: "Победи после трёх поражений подряд",
    art: "sticker-21",
  },
  {
    name: "Первооткрыватель пещерок",
    desc: "Сыграй первый батл с новым соперником",
    art: "sticker-22",
  },
  {
    name: "Любитель норок",
    desc: "Сыграй батлы с 10 разными соперниками",
    art: "sticker-23",
  },
  {
    name: "Собиратель ракушек",
    desc: "Выставь на витрину три достижения",
    art: "sticker-24",
  },
  {
    name: "К бабушке за щавелем",
    desc: "Вернись к батлам после недельного перерыва",
    art: "sticker-25",
  },
  {
    name: "Вот это персик сорвал",
    desc: "Победи соперника с рейтингом выше на 300 очков",
    art: "sticker-26",
  },
  {
    name: "Подцепил целый букет",
    desc: "Открой 10 достижений",
    art: "sticker-27",
  },
  {
    name: "Потренируйся с огурцом",
    desc: "Проиграй три батла подряд",
    art: "sticker-28",
  },
  {
    name: "Смотрю фильмы 18+",
    desc: "Сыграй батл после 23:00",
    art: "sticker-29",
  },
  {
    name: "Занимаюсь эти каждый день",
    desc: "Сыграй хотя бы один батл 14 дней подряд",
    art: "sticker-30",
  },
  {
    name: "Женат но потрясти люблю",
    desc: "Сыграй 30 дружеских батлов",
    art: "sticker-31",
  },
  { name: "У меня 21 палец", desc: "Победи в 21 батле", art: "sticker-32" },
  {
    name: "Поднялся, но это не про рейтинг",
    desc: "Отыграйся с отставания в 70%",
    art: "sticker-33",
  },
  {
    name: "Люблю потрясти без воздуха",
    desc: "Сыграй 5 ночных батлов",
    art: "sticker-34",
  },
  { name: "Потрясающе", desc: "Одержи 50 побед", art: "sticker-35" },
  { name: "Вот это валына", desc: "Одержи 10 побед подряд", art: "sticker-36" },
  { name: "Волосатая рука", desc: "Сыграй 200 батлов", art: "sticker-37" },
];
function Stickers({
  ids,
  onSelect,
}: {
  ids: number[];
  onSelect: (i: number) => void;
}) {
  return (
    <div className="sticker-showcase">
      {ids.map((i) => (
        <button
          className="showcase-sticker"
          key={i}
          aria-label={achievements[i].name}
          onClick={() => onSelect(i)}
        >
          <img src={a(achievements[i].art)} alt="" />
        </button>
      ))}
    </div>
  );
}

type Match = { won: boolean; time: string; opponent?: string; game?: Game; delta?: number };
type MotionState = "waiting" | "ready" | "denied" | "unsupported";
function ReferenceArt({ rect, label, className = "" }: { rect: [number, number, number, number]; label?: string; className?: string }) {
  const [x, y, w, h] = rect;
  return <span className={`reference-art ${className}`} role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} style={{ aspectRatio: `${w}/${h}` }}>
    <img src={a("battle-reference")} alt="" style={{ width: `${852 / w * 100}%`, left: `${-x / w * 100}%`, top: `${-y / h * 100}%` } as CSSProperties} />
  </span>;
}
function BattleFit({ children }: { children: ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setScale(Math.min(entry.contentRect.width / 794, entry.contentRect.height / 1480)));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return <div className="battle-fit" ref={host}><div className="battle-fit-canvas" style={{ transform: `translateX(-50%) scale(${scale})`, visibility: scale ? "visible" : "hidden" }}>{children}</div></div>;
}
function BattleDial({ value, label, avatar, avatarUrl, opponent = false }: {
  value: number; label: string; avatar: string; avatarUrl?: string; opponent?: boolean;
}) {
  const rounded = Math.round(value);
  return <div className={`battle-dial ${opponent ? "is-opponent" : "is-you"}`}>
    <div className="battle-ring" role="progressbar" aria-label={label}
      aria-valuenow={rounded} aria-valuemin={0} aria-valuemax={100}>
      <svg viewBox="0 0 200 200" aria-hidden="true">
        <circle className="ring-outline" cx="100" cy="100" r="86" />
        <circle className="ring-track" cx="100" cy="100" r="86" />
        {value > 0 && <><circle className="ring-fill-outline" cx="100" cy="100" r="86" pathLength="100" strokeDasharray={`${value} 100`} />
        <circle className="ring-fill" cx="100" cy="100" r="86" pathLength="100" strokeDasharray={`${value} 100`} /></>}
      </svg>
      <strong className="battle-percent">{rounded}%</strong>
      <img className="battle-avatar" src={avatarUrl ?? a(avatar)} alt="" />
      <ReferenceArt className="battle-rays" rect={[360, 358, 100, 86]} />
    </div>
    <b className="battle-player-name">{label === "Ты" ? <ReferenceArt rect={[22, 854, 242, 62]} label="Ты" /> : label === "Саша" ? <ReferenceArt rect={[440, 1168, 310, 65]} label="Саша" /> : label}</b>
  </div>;
}
export default function Prototype() {
  const [tab, setTab] = useState("home"),
    [sheet, setSheet] = useState(""),
    [points, setPoints] = useState(1240),
    [matches, setMatches] = useState<Match[]>([
      { won: true, time: "Вчера, 21:42", opponent: "Саша" },
      { won: false, time: "Вчера, 20:15", opponent: "Аня Анаконда" },
    ]),
    [localPins, setPins] = useState([0, 1, 3]),
    [you, setYou] = useState(0),
    [rival, setRival] = useState(0),
    [result, setResult] = useState<boolean | null>(null),
    [playing, setPlaying] = useState(false);
  const [profile, setProfile] = useState<ProfileSettings>(() => {
    try { return readProfile(localStorage.getItem(profileStorageKey)); }
    catch { return defaultProfile; }
  });
  const { name, bio, avatar, status } = profile;
  const [profileDraft, setProfileDraft] = useState(profile);
  const [registrationDraft, setRegistrationDraft] = useState(() => {
    try { return localStorage.getItem(profileStorageKey) ? profile : initialProfileRegistration; }
    catch { return initialProfileRegistration; }
  });
  const [inviteNotice, setInviteNotice] = useState("");
  const [online, setOnline] = useState(isBattlePreviewUrl);
  const guestEnabled = webRealtimeEnabled && !isBattlePreviewUrl();
  const guest = useGuestAccount(guestEnabled, webGuestAccount);
  const remote = useOnlineProgress(guestEnabled ? webGuestAccount.api : undefined, guest.known, tab, achievements);
  const pins = guestEnabled ? remote.pins : localPins;
  const headerPoints = guestEnabled ? remote.profile.data?.rating ?? guest.account?.rating : points;
  const onlineAvatar = (player: AvatarReference) => {
    const ref = progressAvatar(player, webGuestAccount.api.origin);
    return ref.url ?? a(profileAvatars[ref.builtin]?.art ?? "avatar-me");
  };
  const guestSheetOpen = guestEnabled && guest.visible && !online && !sheet && (tab === "home" || tab === "profile" || tab === "rank");
  useEffect(() => {
    if (!webRealtimeEnabled || isBattlePreviewUrl()) return;
    let mounted = true;
    void resumeWebBattle().then(restored => { if (restored && mounted) setOnline(true); });
    return () => { mounted = false; };
  }, []);
  const inviteUrl = new URL(window.location.pathname, window.location.origin);
  const canInvite = !["localhost", "127.0.0.1", "[::1]"].includes(inviteUrl.hostname);
  const avatarArt = profileAvatars[avatar].art;
  const avatarUrl = profile.avatarUrl ?? a(avatarArt);
  const avatarPhoto = useAvatarPhoto();

  function saveProfile(draft: ProfileSettings) {
    const saved = { ...draft, name: draft.name.trim() };
    try { localStorage.setItem(profileStorageKey, JSON.stringify(saved)); }
    catch { /* Storage can be disabled in embedded previews. */ }
    setProfile(saved);
    setRegistrationDraft(saved);
  }

  async function submitProfile(draft: ProfileSettings, previous?: ProfileSettings) {
    if (!guestEnabled) { saveProfile(draft); return true; }
    return guest.submit(async () => {
      const { settings, identity } = await saveOnlineProfile(webGuestAccount.api, draft, previous, avatarPhoto.photo);
      saveProfile(settings);
      avatarPhoto.clear();
      remote.refresh();
      return identity;
    });
  }

  function profileFields(draft: ProfileSettings, update: (next: ProfileSettings) => void, disabled = false) {
    return <>
      <label>Имя<KeyboardInput required maxLength={24} value={draft.name} disabled={disabled}
        onChange={event => update({ ...draft, name: event.target.value })} /></label>
      <label>О себе<KeyboardInput maxLength={100} value={draft.bio} disabled={disabled}
        onChange={event => update({ ...draft, bio: event.target.value })} /></label>
      <fieldset className="profile-choices" disabled={disabled}>
        <legend>Аватар</legend>
        <div className="avatar-choices">
          {profileAvatars.map((option, index) => <button key={option.art} type="button" aria-label={option.label}
            aria-pressed={!avatarPhoto.photo && !draft.avatarUrl && draft.avatar === index} onClick={() => {
              keyboard.hide(); avatarPhoto.clear(); update({ ...draft, avatar: index, avatarAssetId: option.assetId, avatarUrl: undefined });
            }}>
            <img src={a(option.art)} alt="" />
          </button>)}
        </div>
        {guestEnabled && <div className="profile-photo">
          {(avatarPhoto.photo || draft.avatarUrl) && <img src={avatarPhoto.photo?.preview ?? draft.avatarUrl} alt="Предпросмотр фото" />}
          <label className="profile-photo-picker">{avatarPhoto.picking ? "Открываем фото…" : "Выбрать фото"}
            <input aria-label="Выбрать фото" type="file" accept="image/jpeg,image/png,image/webp" disabled={disabled || avatarPhoto.picking}
              onChange={event => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = "";
                if (file) void avatarPhoto.pick(file);
              }} />
          </label>
          {(avatarPhoto.photo || draft.avatarUrl) && <button className="profile-photo-reset" type="button" onClick={() => {
            avatarPhoto.clear(); update({ ...draft, avatar: 0, avatarAssetId: null, avatarUrl: undefined });
          }}>Сбросить фото</button>}
        </div>}
        {!!avatarPhoto.error && <p className="guest-account-error" role="alert">{avatarPhoto.error}</p>}
      </fieldset>
      <fieldset className="profile-choices" disabled={disabled}>
        <legend>Статус</legend>
        <div className="status-choices">
          {profileStatuses.map((option, index) => <button key={option} type="button" aria-pressed={draft.status === index}
            onClick={() => { keyboard.hide(); update({ ...draft, status: index }); }}>{option}</button>)}
        </div>
      </fieldset>
    </>;
  }

  async function shareInvite(copy: boolean) {
    try {
      if (!copy && navigator.share) {
        await navigator.share({ title: "УДАВ", text: "Залетай в УДАВ!", url: inviteUrl.href });
        return;
      }
      await navigator.clipboard.writeText(inviteUrl.href);
      setInviteNotice("Ссылка скопирована.");
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        setInviteNotice("Скопируй ссылку из строки ниже.");
      }
    }
  }
  const [lastDelta, setLastDelta] = useState(0);
  const [miniGame, setMiniGame] = useState<MiniGame>("reaction");
  const [miniRound, setMiniRound] = useState(0);
  const [pickerOrigin, setPickerOrigin] = useState({ tab: "home", sheet: "challenge" });
  const [motionState, setMotionState] = useState<MotionState>("waiting");
  const [battleOpponent, setBattleOpponent] = useState("Саша");
  const lastMotion = useRef(0);
  const starting = useRef(false);
  const [achievement, setAchievement] = useState(0),
    [achievementBack, setAchievementBack] = useState("");
  function showAchievement(i: number, back = "") {
    setAchievement(i);
    setAchievementBack(back);
    setPinNotice("");
    setSheet("achievement");
  }
  function toggleAchievement() {
    if (guestEnabled) { void remote.togglePin(achievement).then(setPinNotice); return; }
    if (pins.includes(achievement)) {
      setPins((v) => v.filter((n) => n !== achievement));
      setPinNotice("");
    } else if (pins.length < 3) {
      setPins((v) => [...v, achievement]);
      setPinNotice("");
    } else setPinNotice("На витрине только 3 места. Сними один стикер.");
  }
  const [pinNotice, setPinNotice] = useState("");
  const [selectedPlayer, setSelectedPlayer] = useState<{name: string; points: number; userId?: string; avatar?: string}>({
    name: "Саша",
    points: 1480,
  });
  const opponent = usePublicProgress(webGuestAccount.api, sheet === "player" ? selectedPlayer.userId : undefined);
  const shell = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const screen = shell.current?.closest("[data-phone-screen]");
    if (!screen) return;
    const reset = () => {
      if (screen.scrollTop || screen.scrollLeft) {
        screen.scrollTop = 0;
        screen.scrollLeft = 0;
      }
    };
    reset();
    screen.addEventListener("scroll", reset, { passive: true });
    return () => screen.removeEventListener("scroll", reset);
  }, []);

  const keyboard = useKeyboard(),
    done = useRef(false),
    progress = useRef(0);
  const { device } = useMobileDevice();
  const { screen, safeArea } = device.geometry;
  const guestSheetSnap = guest.known ? .62 : Math.min(.82, 1 - (safeArea.top + Math.max(0, keyboard.height - 180)) / screen.height);
  useEffect(() => {
    if (!online && sheet !== "edit" && !guestSheetOpen && keyboard.visible) keyboard.hide();
    const screen = shell.current?.closest("[data-phone-screen]");
    if (screen) {
      screen.scrollTop = 0;
      screen.scrollLeft = 0;
    }
  }, [sheet, keyboard.visible, online, guestSheetOpen]);
  function go(t: string) {
    keyboard.hide();
    if (t !== "battle") { done.current = true; setPlaying(false); }
    setTab(t);
  }
  const finish = useCallback((won: boolean, game: Game = "shake") => {
    if (done.current) return;
    done.current = true;
    setPlaying(false);
    setResult(won);
    const delta = won ? localBattlePoints : -Math.min(points, localBattlePoints);
    setLastDelta(delta);
    setPoints(p => p + delta);
    setMatches((m) => [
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
      ...m,
    ]);
  }, [battleOpponent, points]);
  async function start() {
    if (starting.current) return;
    starting.current = true;
    setPlaying(false);
    let state: MotionState = "waiting";
    const Motion = window.DeviceMotionEvent as typeof DeviceMotionEvent & {
      requestPermission?: () => Promise<string>;
    };
    try {
      if (!window.isSecureContext || !Motion) state = "unsupported";
      else if (Motion.requestPermission && await Motion.requestPermission() !== "granted") state = "denied";
    } catch { state = "denied"; }
    setMotionState(state);
    setSheet("");
    go("battle");
    progress.current = 0;
    done.current = false;
    setYou(0);
    setRival(0);
    setResult(null);
    lastMotion.current = performance.now();
    setPlaying(state === "waiting");
    starting.current = false;
  }
  useEffect(() => {
    if (!playing || tab !== "battle") return;
    let n = 0;
    let lastTick = performance.now();
    let gravity: number | null = null;
    let received = false;
    const detect = createStrokeDetector();
    const onMotion = (event: DeviceMotionEvent) => {
      const raw = event.acceleration?.y;
      const fallback = event.accelerationIncludingGravity?.y;
      if (raw == null && fallback == null) return;
      if (!received) { received = true; setMotionState("ready"); }
      let vertical = raw;
      if (vertical == null && fallback != null) {
        gravity = gravity === null ? fallback : gravity * 0.9 + fallback * 0.1;
        vertical = fallback - gravity;
      }
      const now = performance.now();
      if (!done.current && vertical != null && detect(vertical, now)) {
        lastMotion.current = now;
        progress.current = Math.min(100, progress.current + 7);
        setYou(progress.current);
        if (progress.current >= 100) finish(true);
      }
    };
    window.addEventListener("devicemotion", onMotion);
    const unavailable = setTimeout(() => {
      if (!received) { setMotionState("unsupported"); setPlaying(false); }
    }, 3500);
    const id = setInterval(() => {
      const now = performance.now();
      const elapsed = Math.min(250, now - lastTick);
      lastTick = now;
      if (done.current || !received || document.hidden) return;
      progress.current = decayProgress(progress.current, elapsed, now - lastMotion.current);
      setYou(progress.current);
      n = Math.min(100, n + elapsed * 0.004);
      setRival(n);
      if (n >= 100) finish(false);
    }, 100);
    return () => {
      clearInterval(id); clearTimeout(unavailable);
      window.removeEventListener("devicemotion", onMotion);
    };
  }, [playing, tab]);
  function showGames() {
    keyboard.hide();
    setBattleOpponent(sheet === "player" ? selectedPlayer.name : "Саша");
    setPickerOrigin({ tab, sheet });
    setSheet("");
    go("games");
  }
  function startMini(game: MiniGame) {
    go("mini");
    done.current = false;
    setMiniGame(game);
    setMiniRound(value => value + 1);
  }
  const finishMini = useCallback((won: boolean) => finish(won, miniGame), [finish, miniGame]);
  const homeHeader = <div className="art-header">
                <img src={a("header")} alt="УДАВ" />
                <button
                  className="hotspot avatar-hotspot"
                  aria-label="Мой профиль"
                  onClick={() => go("profile")}
                >
                  {(avatar !== 0 || profile.avatarUrl) && <img src={avatarUrl} alt="" />}
                </button>
                <button
                  className="hotspot points-hotspot"
                  aria-label="Рейтинг"
                  onClick={() => go("rank")}
                >
                  <span className="score-value"><b aria-hidden="true">★</b> {headerPoints?.toLocaleString("ru") ?? "—"}</span>
                </button>
              </div>;
  const shakeFinished = tab === "battle" && result !== null;
  const navigation = <nav className="udav-nav" aria-label="Навигация">
          {[
            ["home", "Батлы", "nav-battle"],
            ["rank", "Рейтинг", "nav-cup"],
            ["profile", "Профиль", "nav-snake-profile"],
          ].map(([id, label]) => (
            <button
              key={id}
              aria-current={(tab === id || (id === "home" && (tab === "games" || tab === "mini" || shakeFinished))) ? "page" : undefined}
              onClick={() => go(id)}
            >
              <Icon
                path={
                  id === "home"
                    ? mdiLightningBolt
                    : id === "rank"
                      ? mdiTrophy
                      : mdiSnake
                }
                size={1.125}
                aria-hidden="true"
              />
              {label}
            </button>
          ))}
        </nav>;
  if (tab === "games" || tab === "mini" || shakeFinished) return (
    <div ref={shell} className="udav-shell">
      <main className="mini-page">
        <div className="mini-header">{homeHeader}</div>
        {tab === "games" ? <GamePicker opponent={battleOpponent}
          onChoose={game => { if (game === "shake") void start(); else startMini(game); }}
          onBack={() => { go(pickerOrigin.tab); setSheet(pickerOrigin.sheet); }} />
          : shakeFinished ? <BattleResult game="shake" won={result === true} delta={lastDelta} opponent={battleOpponent}
            score={`${Math.round(you)}% : ${Math.round(rival)}%`} onReplay={() => { void start(); }} onBack={() => go("games")} />
          : <MiniArena key={miniRound} game={miniGame} delta={lastDelta} opponent={battleOpponent} onFinish={finishMini}
            onReplay={() => startMini(miniGame)} onExit={() => go("games")} />}
      </main>
      {navigation}
    </div>
  );
  if (tab === "battle") return <div ref={shell} className="udav-shell">
    <main className="battle-page">
      <header className="inner-header battle-fixed-header">
        <button aria-label="На главную" onClick={() => go("home")}><img src={a("logo")} alt="УДАВ" /></button>
        <button className="score score-value" aria-label={`${points} очков — рейтинг`} onClick={() => go("rank")}>★ {points.toLocaleString("ru")}</button>
      </header>
      <BattleFit><section className={`battle-content ${result !== null ? "is-finished" : ""}`} data-fd-id="battle-content">
                  <h1 className="battle-title" data-fd-id="battle-title">{result === null ? <ReferenceArt rect={[45, 15, 770, 316]} label="Тряси до победы" /> : result ? "Вот это победа!" : "Реванш за тобой"}</h1>
                  <div className="battle-arena" data-fd-id="battle-arena">
                    <BattleDial value={you} label="Ты" avatar={avatarArt} avatarUrl={profile.avatarUrl} />
                    <ReferenceArt className="battle-versus" rect={[210, 910, 198, 153]} label="Против" />
                    <BattleDial value={rival} label={battleOpponent} avatar="avatar-sasha" opponent />
                  </div>
                  <div className="battle-cheer" data-fd-id="battle-cheer">
                    <div className="battle-cheer-copy"><p role="status">{result !== null ? (result ? "+25 очков. Красиво!" : "В следующий раз дожмёшь!") : motionState !== "ready" ? "Готов? Начинай трясти!" : you > rival + 2 ? <ReferenceArt rect={[275, 1302, 550, 46]} label="Ты впереди. Не сбавляй!" /> : rival > you + 2 ? "Догоняй, всё ещё впереди!" : "Ноздря в ноздрю!"}</p><ReferenceArt rect={[280, 1347, 525, 30]} /></div>
                  </div>
                  {result !== null && <div className="battle-result-actions">
                    <button className="primary" onClick={start}>Ещё раз!</button>
                    <button className="outline" onClick={() => go("profile")}>История батлов</button>
                  </div>}
                  <button className="battle-exit" onClick={() => go("home")}>Выйти из батла</button>
                </section></BattleFit>
    </main>
  </div>;
  return (
    <div ref={shell} className="udav-shell">
      <div className="online-underlay" inert={online}>
      <MobileScroll key={tab} className="udav-scroll">
        <main>
          {tab === "home" ? (
            <div className="home-art" data-fd-id="section-home">
              {homeHeader}
              <img
                className="hero"
                data-fd-id="art-snake"
                src={a("hero")}
                alt="Кто тут самый тряский? Удав с телефоном"
              />
              <button
                className="image-button nearby"
                aria-label="Саша рядом"
                onClick={() => setSheet("challenge")}
              >
                <img src={a("nearby-row")} alt="" />
              </button>
              <button
                className="home-challenge"
                data-fd-id="btn-challenge"
                onClick={() => setSheet("challenge")}
              >
                <span>Вызвать на батл</span>
                <img className="challenge-bolt" src={a("bolt")} alt="" />
              </button>
              <button
                className="image-button invite"
                onClick={() => {
                  if (webRealtimeEnabled) setOnline(true);
                  else { setInviteNotice(""); setSheet("invite"); }
                }}
              >
                <img src={a("invite-button")} alt="Пригласить друга" />
              </button>
            </div>
          ) : (
            <div className={`inner-screen ${tab === "battle" ? "battle-screen" : ""}`}>
              <header className="inner-header">
                <button aria-label="На главную" onClick={() => go("home")}>
                  <img src={a("logo")} alt="УДАВ" />
                </button>
                <button className="score score-value" aria-label="Рейтинг" onClick={() => go("rank")}>
                  ★ {headerPoints?.toLocaleString("ru") ?? "—"}
                </button>
              </header>
              {tab === "rank" && (
                <>
                  <p className="eyebrow">ЛИГА ТРЯСКИ</p>
                  <h1>Кто главный трясун?</h1>
                  {guestEnabled ? <>
                    {!remote.enabled && <button className="primary" onClick={guest.open}>Открыть гостевой аккаунт</button>}
                    {remote.rank.busy && !remote.rank.data && <p role="status">Загружаем рейтинг…</p>}
                    <div className="ranking">{remote.rankedRows.map(row => {
                      const self = row.userId === remote.self?.userId;
                      const avatar = onlineAvatar(row);
                      return <button key={row.userId} className={`rank-row${self ? " is-me" : ""}`} onClick={() => {
                        if (self) go("profile"); else { setSelectedPlayer({ name: row.name, points: row.rating, userId: row.userId, avatar }); setSheet("player"); }
                      }}>
                        {row.rank <= 3 ? <img className="rank-cup" src={a(["cup-gold", "cup-silver", "cup-bronze"][row.rank - 1])} alt={`${row.rank} место`} /> : <b className="rank-position">{row.rank}</b>}
                        <img src={avatar} alt="" onError={event => { if (!event.currentTarget.src.endsWith("avatar-me.png?v=11")) event.currentTarget.src = a("avatar-me"); }} />
                        <strong>{row.name}{self && <small>Это ты</small>}</strong><b className="rank-points">{row.rating.toLocaleString("ru")}</b>
                      </button>;
                    })}</div>
                    {!!remote.rank.error && <p role="status">{remote.rank.error} <button className="outline" onClick={remote.refresh}>Повторить</button></p>}
                    {remote.rank.data?.nextCursor && <button className="outline" disabled={remote.rank.pending || remote.rank.busy} onClick={() => void remote.rank.more()}>Показать ещё</button>}
                  </> : <><p>Победа +25 · Поражение −25</p>
                  <div className="ranking">
                    {[
                      { name: "Тряси_и_плачь", points: 2180 },
                      { name: "Аня Анаконда", points: 1925 },
                      { name: "Саша", points: 1480 },
                      { name, points, self: true },
                    ]
                      .sort((a, b) => b.points - a.points)
                      .map((u, i) => (
                        <button
                          className={
                            "rank-row " + (u.self ? "is-me" : "")
                          }
                          key={i}
                          onClick={() =>
                            u.self
                              ? go("profile")
                              : (setSelectedPlayer(u), setSheet("player"))
                          }
                        >
                          {i < 3 ? (
                            <img
                              className="rank-cup"
                              src={a(
                                ["cup-gold", "cup-silver", "cup-bronze"][i],
                              )}
                              alt={`${i + 1} место`}
                            />
                          ) : (
                            <b className="rank-position">{i + 1}</b>
                          )}
                          <img
                            src={u.self ? avatarUrl : a("avatar-sasha")}
                            alt=""
                          />
                          <strong>
                            {u.name}
                            {u.self && (
                              <small>Это ты. Красавчик!</small>
                            )}
                          </strong>
                          <b className="rank-points">
                            {u.points.toLocaleString("ru")}
                          </b>
                        </button>
                      ))}
                  </div>
                  <p className="note">Демонстрационный рейтинг</p></>}
                </>
              )}
              {tab === "profile" && (
                <>
                  <div className="profile-top">
                    <div className="profile-avatar-wrap">
                      <img
                        className="profile-avatar"
                        src={avatarUrl}
                        alt="Мой аватар"
                      />
                      <img className="profile-crown" src={a("crown")} alt="" />
                      <button
                        className="profile-edit"
                        aria-label="Редактировать профиль"
                        onClick={() => { avatarPhoto.clear(); guest.clearError(); setProfileDraft(profile); setSheet("edit"); }}
                      >
                        <Pencil1Icon width={22} height={22} />
                      </button>
                    </div>
                    <p className="eyebrow">{profileStatuses[status].toLocaleUpperCase("ru")}</p>
                    <h1>{name}</h1>
                    <p>{bio}</p>
                  </div>
                  {guestEnabled && <section className="guest-account-card" aria-label="Гостевой аккаунт">
                    {guest.account || remote.profile.data ? <>
                      <p>Гостевой аккаунт</p>
                      <strong>{remote.profile.data?.name ?? guest.account?.name}</strong>
                      <span>{headerPoints?.toLocaleString("ru") ?? "—"} очков онлайн</span>
                    </> : <button className="outline" onClick={guest.open}>
                      {guest.known ? "Открыть гостевой аккаунт" : "Создать гостевой аккаунт"}
                    </button>}
                  </section>}
                  <div className="stats">
                    <div>
                      <b>{guestEnabled ? remote.profile.data?.stats?.wins ?? "—" : matches.filter((m) => m.won).length}</b>Побед
                    </div>
                    <div>
                      <b>{headerPoints ?? "—"}</b>Очков
                    </div>
                    <div>
                      <b>{guestEnabled ? remote.profile.data?.stats?.total ?? "—" : matches.length}</b>Батлов
                    </div>
                  </div>
                  <h2 className="profile-section-title">На витрине</h2>
                  {guestEnabled && (remote.profile.error || remote.collection.error) && <p role="status">{remote.profile.error || remote.collection.error} <button className="outline" onClick={remote.refresh}>Повторить</button></p>}
                  <Stickers ids={pins} onSelect={(i) => showAchievement(i)} />
                  <button
                    className="outline"
                    onClick={() => {
                      setPinNotice("");
                      setSheet("achievements");
                    }}
                  >
                    Выбрать достижения · {pins.length}/3
                  </button>
                  <h2 className="profile-section-title">История батлов</h2>
                  {guestEnabled ? <>
                    {!remote.enabled && <p>Открой гостевой аккаунт, чтобы увидеть историю.</p>}
                    {remote.history.busy && !remote.history.data && <p role="status">Загружаем историю…</p>}
                    {remote.history.data?.items.map(item => {
                      const row = historyLabel(item);
                      return <div className="history-row" key={item.id}><img src={onlineAvatar(row.avatar ?? {})} alt="" />
                        <strong>{row.opponent}<small>{row.detail}</small></strong><b>{formatBattleDelta(item.ratingDelta)}</b></div>;
                    })}
                    {remote.history.data?.items.length === 0 && <p>Здесь появятся сыгранные батлы.</p>}
                    {!!remote.history.error && <p role="status">{remote.history.error} <button className="outline" onClick={remote.refresh}>Повторить</button></p>}
                    {remote.history.data?.nextCursor && <button className="outline" disabled={remote.history.pending || remote.history.busy} onClick={() => void remote.history.more()}>Показать ещё</button>}
                  </> : matches.length === 0 ? (
                    <div className="empty">
                      <p className="empty-copy">
                        Пока тихо. Самое время пошуметь!
                      </p>
                      <button className="primary" onClick={() => go("home")}>
                        Найти соперника
                      </button>
                    </div>
                  ) : (
                    matches.map((m, i) => (
                      <div className="history-row" key={i}>
                        <img src={a("avatar-sasha")} alt="" />
                        <strong>
                          {m.opponent || "Саша"}
                          <small>
                            {m.won ? "Победа!" : "Реванш ещё будет"} · {m.time}{m.game && m.game !== "shake" ? ` · ${games.find(game => game.id === m.game)?.name}` : ""}
                          </small>
                        </strong>
                        <b>{formatBattleDelta(m.delta ?? (m.won ? 25 : -15))}</b>
                      </div>
                    ))
                  )}
                </>
              )}

            </div>
          )}
        </main>
      </MobileScroll>
      {navigation}
      </div>
      <BottomSheet open={guestSheetOpen}
        title={guest.known ? "Твой аккаунт в УДАВ" : "Создай профиль"} snap={guestSheetSnap}
        onOpenChange={open => { if (!open && !guest.busy) { avatarPhoto.clear(); guest.dismiss(); } }}>
        <form className="udav-sheet-body guest-account-sheet" tabIndex={guest.known ? undefined : 0} onSubmit={event => {
          event.preventDefault();
          if (avatarPhoto.picking || (!guest.known && !registrationDraft.name.trim())) return;
          keyboard.hide();
          void (guest.known ? guest.submit() : submitProfile(registrationDraft)).then(success => {
            if (!success) return;
            go("profile");
          });
        }}>
          {guest.known ? <p>Открой гостевой аккаунт, чтобы увидеть имя и рейтинг онлайн.</p>
            : <div className="guest-registration-fields">{profileFields(registrationDraft, setRegistrationDraft, guest.busy)}</div>}
          {!!guest.error && <p className="guest-account-error" role="alert">{guest.error}</p>}
          <button className="primary" type="submit" disabled={guest.busy || avatarPhoto.picking || (!guest.known && !registrationDraft.name.trim())}>
            {guest.busy ? "Подключаем…" : guest.known ? "Открыть аккаунт" : "Создать профиль"}
          </button>
          <button className="outline" type="button" disabled={guest.busy} onClick={() => { avatarPhoto.clear(); guest.dismiss(); }}>Позже</button>
        </form>
      </BottomSheet>
      {online && <WebOnlineBattle onClose={() => setOnline(false)} onNavigate={go} avatar={avatarUrl} onFinished={remote.afterBattle}
        duelHeader={(rating, exit) => <header className="inner-header battle-fixed-header">
          <button aria-label="На главную" onClick={exit}><img src={a("logo")} alt="УДАВ" /></button>
          <span className="score score-value">★ {rating.toLocaleString("ru")}</span>
        </header>}
        navigation={exit => <nav className="udav-nav" aria-label="Навигация">
          <button aria-current="page" onClick={exit}><Icon path={mdiLightningBolt} size={1.125} aria-hidden="true" />Батлы</button>
          <button onClick={() => { exit(); go("rank"); }}><Icon path={mdiTrophy} size={1.125} aria-hidden="true" />Рейтинг</button>
          <button onClick={() => { exit(); go("profile"); }}><Icon path={mdiSnake} size={1.125} aria-hidden="true" />Профиль</button>
        </nav>}
        duelShake={(you, rival, exit, shake) => <BattleFit><section className="battle-content">
          <h1 className="battle-title"><ReferenceArt rect={[45, 15, 770, 316]} label="Тряси до победы" /></h1>
          <div className="battle-arena">
            <BattleDial value={you} label="Ты" avatar={avatarArt} avatarUrl={profile.avatarUrl} />
            <ReferenceArt className="battle-versus" rect={[210, 910, 198, 153]} label="Против" />
            <BattleDial value={rival} label="Соперник" avatar="avatar-sasha" opponent />
          </div>
          {shake && <button className="primary online-duel-bot-shake" onClick={shake}>Тряси!</button>}
          <button className="battle-exit" onClick={exit}>Выйти из батла</button>
        </section></BattleFit>} />}
      <BottomSheet
        snap={sheet === "achievements" ? 0.88 : 0.82}
        open={!!sheet}
        onOpenChange={(o) => {
          if (!o && !(sheet === "edit" && guest.busy)) {
            if (sheet === "edit") avatarPhoto.clear();
            setSheet("");
          }
        }}
        title={
          sheet === "achievement"
            ? "Достижение"
            : sheet === "achievements"
              ? "Твоя коллекция"
              : sheet === "edit"
                ? "Твой змеиный стиль"
                : sheet === "invite"
                  ? "Позови своего удава"
                  : sheet === "player"
                    ? "Профиль игрока"
                    : "Батл с Сашей"
        }
      >
        <div className="udav-sheet-body">
          {sheet === "challenge" && (
            <>
              <img
                className="sheet-avatar"
                src={a("avatar-sasha")}
                alt="Саша"
              />
              <h2>Ну что, вздёрнем?</h2>
              <div className="opponent-stats">
                <div>
                  <b>42</b>
                  <span>Победы</span>
                </div>
                <div>
                  <b>17</b>
                  <span>Поражения</span>
                </div>
                <div>
                  <b>1 480</b>
                  <span>Рейтинг</span>
                </div>
              </div>
              <Stickers
                ids={[0, 1, 3]}
                onSelect={(i) => showAchievement(i, "challenge")}
              />

              <p>
                <b>Победа +25 · Поражение −25</b>
              </p>
              <button className="primary" onClick={showGames}>
                Начать батл
              </button>
            </>
          )}
          {sheet === "achievements" && (
            <>
              <div className="achievement-counter">
                На витрине: {pins.length}/3
              </div>
              <p className="selection-notice" role="status">
                {pinNotice}
              </p>
              <div className="achievement-grid">
                {achievements.map((b, i) => (
                  <button
                    key={b.art}
                    aria-label={`${remote.achievements[i]?.name ?? b.name} ${achievementProgress(remote.achievements[i])}`.trim()}
                    aria-pressed={pins.includes(i)}
                    onClick={() => showAchievement(i, "achievements")}
                  >
                    <img src={a(b.art)} alt="" style={guestEnabled && remote.achievements[i]?.state !== "unlocked" ? { opacity: .48 } : undefined} />
                    {pins.includes(i) && (
                      <span className="sticker-slot">
                        {pins.indexOf(i) + 1}
                      </span>
                    )}
                  </button>
                ))}
              </div>
              <button className="primary" onClick={() => setSheet("")}>
                Готово
              </button>
            </>
          )}
          {sheet === "achievement" && (
            <div className="achievement-detail">
              <img src={a(achievements[achievement].art)} alt="" />
              <h2>{remote.achievements[achievement]?.name ?? achievements[achievement].name}</h2>
              <p>{remote.achievements[achievement]?.description ?? achievements[achievement].desc}</p>
              {guestEnabled && achievementBack !== "player" && <p>{achievementProgress(remote.achievements[achievement]) || (remote.collection.busy ? "Загружаем…" : remote.collection.error || "Прогресс пока недоступен")}</p>}
              {achievementBack !== "challenge" && achievementBack !== "player" && (
                <>
                  <p className="selection-notice" role="status">
                    {pinNotice}
                  </p>
                  <button className="primary" disabled={guestEnabled && (remote.savingPins || remote.collection.busy || remote.achievements[achievement]?.state !== "unlocked")} onClick={toggleAchievement}>
                    {pins.includes(achievement)
                      ? "Снять с витрины"
                      : "Выставить на витрину"}
                  </button>
                </>
              )}
              <button
                className="outline"
                onClick={() => setSheet(achievementBack)}
              >
                Назад
              </button>
            </div>
          )}
          {sheet === "invite" && (
            <>
              {canInvite ? <>
                <p>Отправь другу ссылку на УДАВ.</p>
                {typeof navigator.share === "function" && <button className="primary" onClick={() => void shareInvite(false)}>Поделиться ссылкой</button>}
                <button className="outline" onClick={() => void shareInvite(true)}>Скопировать ссылку</button>
                <p className="note invite-link">{inviteUrl.href}</p>
                {inviteNotice && <p className="note" role="status">{inviteNotice}</p>}
              </> : <p className="note">Это локальная версия. Ссылкой на УДАВ можно поделиться из опубликованной версии.</p>}
              <p className="note">Совместный батл по коду доступен в Android-версии с подключённым сервером.</p>
            </>
          )}
          {sheet === "edit" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!profileDraft.name.trim() || guest.busy || avatarPhoto.picking) return;
                keyboard.hide();
                void submitProfile(profileDraft, profile).then(success => { if (success) setSheet(""); });
              }}
            >
              {profileFields(profileDraft, setProfileDraft, guest.busy)}
              {!!guest.error && <p className="guest-account-error" role="alert">{guest.error}</p>}
              <button className="primary" type="submit" disabled={guest.busy || avatarPhoto.picking || !profileDraft.name.trim()}>
                {guest.busy ? "Сохраняем…" : "Сохранить"}
              </button>
            </form>
          )}
          {sheet === "player" && (
            <>
              <img
                className="sheet-avatar"
                src={opponent.data ? onlineAvatar(opponent.data) : selectedPlayer.avatar ?? a("avatar-sasha")}
                alt="Саша"
              />
              <h2>{opponent.data?.name ?? selectedPlayer.name}</h2>
              {selectedPlayer.userId && <p>{opponent.error || opponent.data?.bio}</p>}
              <div className="opponent-stats">
                <div>
                  <b>{selectedPlayer.userId ? opponent.data?.stats?.wins ?? "—" : 42}</b>
                  <span>Победы</span>
                </div>
                <div>
                  <b>{selectedPlayer.userId ? opponent.data?.stats?.losses ?? "—" : 17}</b>
                  <span>Поражения</span>
                </div>
                <div>
                  <b>{(opponent.data?.rating ?? selectedPlayer.points).toLocaleString("ru")}</b>
                  <span>Рейтинг</span>
                </div>
              </div>
              <Stickers
                ids={selectedPlayer.userId ? remote.showcasePins(opponent.data?.showcase) : [0, 1, 3]}
                onSelect={(i) => showAchievement(i, "player")}
              />
              {!selectedPlayer.userId && <button className="primary" onClick={showGames}>
                Батл
              </button>}
            </>
          )}
        </div>
      </BottomSheet>
    </div>
  );
}
