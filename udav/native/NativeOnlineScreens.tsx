import { useId, type ReactNode } from "react";
import { Image, Pressable, StyleSheet, Text, View, type ImageSourcePropType, type ViewStyle } from "react-native";
import Svg, { Circle, ClipPath, Defs, FeColorMatrix, Filter, G, Image as SvgImage, Path, Rect } from "react-native-svg";
import { onlineIcons } from "./icons";
import { formatBattleDelta } from "./mini-battle";
import { arenaArt, resultArt, sourceHeight, sourceWidth, type Rect as ArtRect } from "./mini-art";
import {
  burstHeight, burstLimeMatrix, burstWidth, onlineDigits, onlineInk, onlineLilac, onlineLime, onlinePaper,
  ringColors, seatColors, type OnlinePlayer,
} from "./online-presentation";
import type { OnlineView } from "./use-realtime-battle";
import { profileAvatars } from "./profile-options";
import { resolveAvatarUrl } from "./profile-upload";
import { stickers } from "./achievements";
import { body, bodyBold, display, images } from "./Visual";

export const gameArt = {
  shake: require("./assets/udav/game-shake.png"),
  reaction: require("./assets/udav/game-reaction.png"),
  memory: require("./assets/udav/game-memory.png"),
};
const reactionArt = require("./assets/udav/mini-reaction-art.png");
const memoryArt = require("./assets/udav/mini-memory-art.png");
const pickerArt = require("./assets/udav/mini-picker-art.png");
const resultBurst = require("./assets/udav/mini-defeat.png");
const numbers = "BattleNumbers";

export function OnlineIcon({ path, size = 22 }: { path: string; size?: number }) {
  return <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}><Path d={path} fill={onlineInk} /></Svg>;
}

export function Wave({ width = 145 }: { width?: number }) {
  const height = width * 17 / 130;
  return <View style={{ width, height, overflow: "hidden" }}>
    <GameCrop source={pickerArt} rect={resultArt.backWave} width={width} height={height} />
  </View>;
}

function GameCrop({ source, rect, width, height }: { source: ImageSourcePropType; rect: ArtRect; width: number; height: number }) {
  const [x, y, cropWidth, cropHeight] = rect;
  const scaleX = width / cropWidth;
  const scaleY = height / cropHeight;
  return <Image source={source} accessible={false} style={{ position: "absolute", left: -x * scaleX, top: -y * scaleY,
    width: sourceWidth * scaleX, height: sourceHeight * scaleY }} resizeMode="stretch" fadeDuration={0} />;
}

export function ActionButton({ label, onPress, outline, disabled, icon, compact, style }: {
  label: string; onPress: () => void; outline?: boolean; disabled?: boolean; icon?: string; compact?: boolean; style?: ViewStyle;
}) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled }} onPress={onPress} disabled={disabled}
    style={({ pressed }) => [s.action, outline && s.outline, compact && s.compact, style,
      (disabled || pressed) && s.dim]}>
    {icon && <OnlineIcon path={icon} size={19} />}
    <Text style={compact ? s.compactLabel : s.actionLabel}>{label}</Text>
  </Pressable>;
}

export function OnlineLink({ children, onPress, quiet = false }: { children: string; onPress: () => void; quiet?: boolean }) {
  return <Pressable accessibilityRole="button" onPress={onPress} hitSlop={6} style={s.link}>
    <Text style={[s.linkLabel, quiet && s.quiet]}>{children}</Text>
  </Pressable>;
}

function Avatar({ player, source, size }: { player: OnlinePlayer; source: ImageSourcePropType; size: number }) {
  const uri = resolveAvatarUrl(player.avatarUrl, process.env.EXPO_PUBLIC_API_URL ?? "");
  const builtIn = profileAvatars.findIndex(option => option.assetId === player.avatarAssetId);
  const picture = player.local ? source : uri ? { uri } : [images.me, stickers[0], stickers[1]][builtIn];
  return <View style={[s.avatar, { height: size, width: size, borderRadius: size / 2, backgroundColor: seatColors[player.seat % seatColors.length] }]} accessible={false}>
    <Text style={[s.heavy, { fontSize: Math.max(12, size * .39) }]}>{player.initial}</Text>
    {picture && <Image source={picture} style={StyleSheet.absoluteFill} resizeMode="cover" fadeDuration={0} />}
  </View>;
}

export function NativeOnlineHeader({ avatar, rating, onNavigate }: {
  avatar: ImageSourcePropType; rating: number; onNavigate: (tab: string) => void;
}) {
  return <View style={s.identity}>
    <Pressable accessibilityRole="button" accessibilityLabel="На главную" onPress={() => onNavigate("home")} style={s.brand}>
      <Image source={images.logo} style={s.logo} resizeMode="contain" />
    </Pressable>
    <Pressable accessibilityRole="button" onPress={() => onNavigate("rank")} style={s.rating}>
      <Text style={s.ratingText}>{rating.toLocaleString("ru")} очков</Text>
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel="Профиль" onPress={() => onNavigate("profile")}>
      <Image source={avatar} style={s.profile} resizeMode="cover" />
    </Pressable>
  </View>;
}

export function NativeLobby({ view, avatar, sensorBusy, onReady, onCode, onReconnect }: {
  view: OnlineView; avatar: ImageSourcePropType; sensorBusy: boolean; onReady: () => void; onCode: () => void; onReconnect: () => void;
}) {
  const game = view.room?.game;
  if (!game) return null;
  const readyLabel = view.state?.phase === "countdown" ? view.lobbyStatus
    : view.you?.ready ? "Ты готов" : view.readyPending || sensorBusy ? "Подключаем…" : "Готов";
  return <>
    <View style={s.lobbyHeading}><Text accessibilityRole="header" style={s.lobbyTitle}>Лобби</Text><Wave width={170} /></View>
    <View style={s.roomBanner}><OnlineIcon path={onlineIcons[game]} size={34} />
      <Text style={s.roomBannerText}>{view.gameName} · {view.players.length} из {view.capacity}</Text></View>
    <View style={s.roomRows}>
      {Array.from({ length: view.capacity }, (_, seat) => {
        const player = view.players[seat];
        if (!player) return <View style={s.roomRow} key={`vacant-${seat}`}>
          <View style={s.emptySeat}><Text style={s.emptyPlus}>+</Text></View><Text style={s.muted}>Свободное место</Text>
        </View>;
        return <View style={[s.roomRow, player.local && s.localLobby]} key={player.userId}>
          <Avatar player={player} source={avatar} size={48} />
          <View style={s.roomName}><Text numberOfLines={1} style={[s.heavy, s.lobbyName]}>{player.label}</Text>
            {player.creator && <Text style={s.muted}>Создатель</Text>}</View>
          <View style={[s.readyPill, player.ready && s.readyFill]}>
            <Text style={s.readyText}>{player.ready ? "Готов" : player.connected ? "Не готов" : "Не в сети"}</Text>
          </View>
        </View>;
      })}
    </View>
    <View style={s.lobbyActions}>
      <ActionButton label={readyLabel} onPress={onReady} disabled={!view.canReady || sensorBusy || view.readyPending} />
      <OnlineLink onPress={onCode} quiet>Код комнаты</OnlineLink>
      {(!view.connected || !!view.error) && <Text accessibilityLiveRegion="polite" style={s.note}>{view.error || view.lobbyStatus}</Text>}
      {!view.connected && !!view.error && <OnlineLink onPress={onReconnect}>Подключиться снова</OnlineLink>}
    </View>
  </>;
}

const circumference = 2 * Math.PI * 51;
function ShakeGauge({ player, avatar, size, index }: {
  player: OnlinePlayer; avatar: ImageSourcePropType; size: number; index: number;
}) {
  const score = Math.max(0, Math.min(100, player.progress ?? 0));
  const percent = Math.round(score);
  const dash = `${score * circumference / 100} ${circumference}`;
  return <View style={[s.gauge, { width: size }, player.eliminated && s.dim]}>
    <View style={[s.dial, { width: size, height: size }]} accessible accessibilityRole="progressbar"
      accessibilityLabel={player.label} accessibilityValue={{ min: 0, max: 100, now: percent }}>
      <Svg width={size} height={size} viewBox="0 0 122 122">
        <Circle cx={61} cy={61} r={59} stroke={onlineInk} strokeWidth={2.6} fill="none" />
        <Circle cx={61} cy={61} r={43} stroke={onlineInk} strokeWidth={1.8} fill="none" />
        {score > 0 && <G rotation={-90} originX={61} originY={61}>
          <Circle cx={61} cy={61} r={51} strokeDasharray={dash} stroke={onlineInk} fill="none" strokeWidth={17} strokeLinecap="round" />
          <Circle cx={61} cy={61} r={51} strokeDasharray={dash} stroke={ringColors[index % ringColors.length]}
            fill="none" strokeWidth={14.3} strokeLinecap="round" />
        </G>}
      </Svg>
      <View style={s.dialNumber}><Text style={[s.dialPercent, { fontSize: size * .3 }]}>{percent}%</Text></View>
      <View style={{ position: "absolute", left: size * .13, top: size * -.13 }}><Avatar player={player} source={avatar} size={size * .45} /></View>
      <Svg style={{ position: "absolute", right: size * .05, top: size * -.12 }} width={size * .23} height={size * .21} viewBox="0 0 28 25">
        <Path d="M3 16 10 3 M11 20 21 9 M17 24 27 19" fill="none" stroke={onlineInk} strokeWidth={2.7} strokeLinecap="round" />
      </Svg>
    </View>
    <View style={s.gaugeCaption}><View style={[s.gaugeMark, s.leftMark]} />
      <Text numberOfLines={1} style={s.gaugeLabel}>{player.label}</Text><View style={[s.gaugeMark, s.rightMark]} /></View>
    {player.eliminated && <Text style={s.muted}>Выбыл</Text>}
  </View>;
}

function ArenaScoreboard({ view, avatar, width, available }: {
  view: OnlineView; avatar: ImageSourcePropType; width: number; available: number;
}) {
  const size = Math.min(width * .115, 43);
  const height = Math.max(72, Math.min(101, available * .143));
  return <View style={s.scoreboard}>
    {view.arenaPlayers.map(player => <View style={[s.scoreCard, { minHeight: height }, player.local && s.readyFill]} key={player.userId}>
      <View style={s.scoreLine}><Avatar player={player} source={avatar} size={size} />
        <Text style={[s.bold, { fontSize: Math.max(17, size * .69) }]}>{player.score ?? 0}</Text></View>
      <Text numberOfLines={1} style={[s.bold, { fontSize: Math.max(12, Math.min(19, width * .05)) }]}>{player.label}</Text>
    </View>)}
  </View>;
}

export function NativeArena({ view, avatar, width, available, onPress, onExit }: {
  view: OnlineView; avatar: ImageSourcePropType; width: number; available: number;
  onPress: (value?: number) => void; onExit: () => void;
}) {
  const game = view.room?.game;
  const phase = view.state?.roundPhase;
  const dial = Math.min(width * .412, available * .245);
  const reactionWidth = Math.min(width * .86, available * .405);
  const reactionHeight = reactionWidth / .86;
  const padsWidth = Math.min(width * .94, available * .52);
  return <>
    <View style={s.arenaHeader}><Text style={[s.heading, { fontSize: width < 330 ? 27 : 32 }]} accessibilityRole="header">{view.gameName}</Text>
      <View style={s.round}><Text style={s.roundLabel}>Раунд {view.round}/{view.roundTotal}</Text></View></View>
    {game === "shake" ? <View style={[s.dials, { columnGap: Math.min(width * .07, 30), rowGap: Math.min(34, available * .05) }]}>
      {view.arenaPlayers.map((player, index) => <ShakeGauge key={player.userId} player={player} avatar={avatar} index={index} size={dial} />)}
    </View> : <>
      <ArenaScoreboard view={view} avatar={avatar} width={width} available={available} />
      <View style={[s.controls, { marginTop: Math.min(38, available * .055), gap: Math.min(23, available * .035) }]}>
        <View style={s.prompt}><Text style={[s.bold, s.promptLabel]} accessibilityLiveRegion="polite">{view.instruction}</Text></View>
        {game === "reaction" ? <Pressable accessibilityRole="button" accessibilityLabel="Жми!"
          disabled={view.controlsDisabled || (phase !== "wait" && phase !== "signal")} onPress={() => onPress()}
          style={({ pressed }) => [{ width: reactionWidth, height: reactionHeight, overflow: "hidden", borderRadius: reactionWidth / 2 }, pressed && s.pressed]}>
          <GameCrop source={reactionArt} rect={arenaArt.reaction.target} width={reactionWidth} height={reactionHeight} />
        </Pressable> : <View style={[s.pads, { width: padsWidth }]}>
          {onlineDigits.map((digit, index) => {
            const lit = view.lit === digit;
            const disabled = phase !== "input" || view.controlsDisabled;
            const padWidth = (padsWidth - 6) / 2;
            const padHeight = padWidth / 1.04;
            return <Pressable key={digit} accessibilityRole="button" accessibilityLabel={String(digit)}
              accessibilityState={{ selected: lit, disabled }} disabled={disabled} onPress={() => onPress(digit)}
              style={({ pressed }) => [s.pad, { width: padWidth, height: padHeight }, lit && s.padLit, pressed && s.pressed]}>
              {lit ? <Text style={[s.padNumber, { fontSize: padWidth * .65 }]}>{digit}</Text>
                : <GameCrop source={memoryArt} rect={arenaArt.memory.pads[index]} width={padWidth} height={padHeight} />}
            </Pressable>;
          })}
        </View>}
      </View>
    </>}
    <View style={[s.arenaFooter, game === "shake" && s.shakeFooter]}>
      {(!view.connected || !!view.error || view.you?.eliminated) && <Text accessibilityLiveRegion="polite" style={s.note}>
        {view.error || (view.you?.eliminated ? "Ты выбыл из батла" : view.lobbyStatus)}</Text>}
      <OnlineLink onPress={onExit} quiet>Выйти из батла</OnlineLink>
    </View>
  </>;
}

function PointsBurst({ delta, won, size }: { delta: number; won: boolean; size: number }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const height = size * burstHeight / burstWidth;
  return <View style={[s.burst, { width: size, height }]} accessible accessibilityLabel={`${formatBattleDelta(delta)} очков`}>
    <Svg style={StyleSheet.absoluteFill} width={size} height={height} viewBox={`0 0 ${burstWidth} ${burstHeight}`}>
      <Defs>
        <Filter id={`${id}Lime`}><FeColorMatrix type="matrix" values={burstLimeMatrix} /></Filter>
        <ClipPath id={`${id}Marks`}><Rect x={1030} width={430} height={244} /></ClipPath>
      </Defs>
      <SvgImage href={resultBurst} width={burstWidth} height={burstHeight} filter={won ? `url(#${id}Lime)` : undefined} />
      {won && <SvgImage href={resultBurst} width={burstWidth} height={burstHeight} clipPath={`url(#${id}Marks)`} />}
    </Svg>
    <Text style={[s.delta, { fontSize: size * .29 }]}>{formatBattleDelta(delta)}</Text><Text style={s.deltaCaption}>ОЧКОВ</Text>
  </View>;
}

export function NativeResults({ view, avatar, width, available, onReplay, onChoose }: {
  view: OnlineView; avatar: ImageSourcePropType; width: number; available: number; onReplay: () => void; onChoose: () => void;
}) {
  if (!view.final || !view.result) return null;
  const avatarSize = Math.min(49, width * .132, available * .085);
  return <>
    <Text style={s.resultMode}>{view.gameName}</Text>
    <PointsBurst delta={view.final.delta} won={view.final.won} size={Math.min(width * .61, available * .42, 237)} />
    {view.result.outcome !== "win" && <Text style={s.note}>{view.result.outcome === "draw" ? "Ничья" : "Батл отменён"}</Text>}
    <View style={s.resultHeader}><Text accessibilityRole="header" style={s.heading}>Результаты</Text>
      <Text style={s.metric}>{view.room?.game === "shake" ? "Прогресс" : "Раунды"}</Text></View>
    <View style={s.standings}>
      {view.final.rows.map(({ player, rank, metric }) => <View key={player.userId} style={[s.resultRow, player.local && s.localResult]}>
        <Text style={[s.resultRank, s.resultText]}>{rank ?? "—"}</Text><Avatar player={player} source={avatar} size={avatarSize} />
        <Text numberOfLines={1} style={[s.resultText, s.resultName]}>{player.label}</Text><Text style={s.resultText}>{metric}</Text>
      </View>)}
    </View>
    <View style={s.resultActions}><ActionButton label="Ещё раз!" onPress={onReplay} />
      <OnlineLink onPress={onChoose}>К выбору игры</OnlineLink></View>
  </>;
}

export function OnlineNotice({ children }: { children: ReactNode }) {
  return <Text accessibilityLiveRegion="polite" style={s.note}>{children}</Text>;
}

const s = StyleSheet.create({
  heavy: { fontFamily: display, color: onlineInk, includeFontPadding: false },
  bold: { fontFamily: bodyBold, color: onlineInk, includeFontPadding: false },
  action: { backgroundColor: onlineLime, borderRadius: 999, borderWidth: 2, borderColor: onlineInk, minHeight: 52,
    flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 6, paddingVertical: 8, paddingHorizontal: 10,
    boxShadow: `0 6px 0 ${onlineInk}` },
  outline: { backgroundColor: onlinePaper, boxShadow: "none" },
  compact: { flex: 1, minHeight: 48, borderRadius: 15, paddingHorizontal: 6, boxShadow: "none" },
  actionLabel: { fontFamily: display, fontSize: 17, color: onlineInk, textAlign: "center", includeFontPadding: false },
  compactLabel: { fontFamily: bodyBold, fontSize: 12, flexShrink: 1, color: onlineInk, textAlign: "center" },
  dim: { opacity: .63 },
  pressed: { transform: [{ translateY: 3 }, { scale: .985 }] },
  link: { alignSelf: "center", paddingVertical: 8, justifyContent: "center" },
  linkLabel: { fontFamily: bodyBold, fontSize: 16, textDecorationLine: "underline", color: onlineInk },
  quiet: { color: "#514861" },
  note: { color: "#5e5263", fontFamily: body, fontSize: 13, textAlign: "center" },
  muted: { color: "#55436b", fontFamily: body, fontSize: 15 },
  identity: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10, paddingHorizontal: 7 },
  brand: { flexShrink: 1, marginRight: "auto" },
  logo: { width: 113, height: 58 },
  rating: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999, backgroundColor: onlineLime },
  ratingText: { fontFamily: bodyBold, fontSize: 14, color: onlineInk },
  profile: { width: 44, height: 44, borderRadius: 22 },
  avatar: { borderWidth: 1.7, borderColor: onlineInk, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  lobbyHeading: { marginTop: 13, marginBottom: 15, marginLeft: 28, alignItems: "flex-start" },
  lobbyTitle: { fontFamily: display, color: onlineInk, fontSize: 42, transform: [{ rotate: "-4deg" }], includeFontPadding: false },
  roomBanner: { minHeight: 53, paddingVertical: 6, paddingHorizontal: 9, borderRadius: 19, backgroundColor: onlineLilac,
    flexDirection: "row", gap: 9, alignItems: "center", justifyContent: "center" },
  roomBannerText: { fontFamily: bodyBold, color: onlineInk, fontSize: 23, flexShrink: 1 },
  roomRows: { marginTop: 12, gap: 5 },
  roomRow: { minHeight: 63, borderWidth: 1, borderColor: "#e8e0d9", borderRadius: 17,
    flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 11, paddingVertical: 4 },
  emptySeat: { width: 48, height: 48, borderRadius: 24, borderWidth: 1.6, borderStyle: "dashed", borderColor: onlineInk, alignItems: "center", justifyContent: "center" },
  emptyPlus: { fontFamily: body, fontSize: 25, color: onlineInk },
  localLobby: { backgroundColor: "#f0dbfa", borderColor: "transparent" },
  roomName: { flex: 1, gap: 1 },
  lobbyName: { fontSize: 17 },
  readyPill: { backgroundColor: "#e3dfdd", paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999 },
  readyFill: { backgroundColor: onlineLime },
  readyText: { fontFamily: bodyBold, color: onlineInk, fontSize: 13 },
  lobbyActions: { gap: 12, marginTop: 30, marginHorizontal: 3 },
  heading: { color: onlineInk, fontFamily: bodyBold, fontSize: 29, includeFontPadding: false },
  arenaHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 5, minHeight: 40 },
  round: { borderWidth: 2, borderColor: onlineInk, borderRadius: 999, backgroundColor: onlineLilac, paddingHorizontal: 11, paddingVertical: 7 },
  roundLabel: { fontFamily: bodyBold, color: onlineInk, fontSize: 16, includeFontPadding: false },
  dials: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", marginVertical: "auto", paddingVertical: 18 },
  gauge: { alignItems: "center" },
  dial: { marginTop: "15%" },
  dialNumber: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center" },
  dialPercent: { fontFamily: bodyBold, color: onlineInk, includeFontPadding: false },
  gaugeCaption: { flexDirection: "row", alignItems: "center", gap: 3, marginTop: 3 },
  gaugeLabel: { fontFamily: bodyBold, fontSize: 19, color: onlineInk, flexShrink: 1 },
  gaugeMark: { width: 12, height: 7, borderTopWidth: 2, borderBottomWidth: 2, borderColor: "#ce57e5", borderRadius: 2 },
  leftMark: { transform: [{ rotate: "12deg" }] },
  rightMark: { transform: [{ rotate: "-12deg" }] },
  scoreboard: { flexDirection: "row", gap: 5, marginTop: 20 },
  scoreCard: { flex: 1, minWidth: 0, gap: 6, borderWidth: 2, borderColor: onlineInk, borderRadius: 16,
    boxShadow: `0 4px 0 ${onlineInk}`, alignItems: "center", justifyContent: "space-between", paddingVertical: 9, paddingHorizontal: 3 },
  scoreLine: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 2 },
  controls: { alignItems: "center" },
  prompt: { alignSelf: "center", borderWidth: 2, borderColor: onlineInk, borderRadius: 999,
    paddingHorizontal: 16, paddingVertical: 7, boxShadow: `0 4px 0 ${onlineInk}` },
  promptLabel: { fontSize: 21, textAlign: "center" },
  pads: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  pad: { borderRadius: 20, overflow: "hidden", justifyContent: "center", alignItems: "center" },
  padLit: { backgroundColor: "#661abc", borderColor: onlineInk, borderWidth: 4 },
  padNumber: { fontFamily: numbers, color: "white", includeFontPadding: false },
  arenaFooter: { marginTop: "auto", paddingTop: 14, alignItems: "center" },
  shakeFooter: { marginTop: 0 },
  resultMode: { alignSelf: "center", marginTop: 8, fontFamily: bodyBold, fontSize: 23, color: onlineInk,
    borderWidth: 2.5, borderColor: onlineInk, borderRadius: 999, paddingHorizontal: 20, paddingVertical: 4, includeFontPadding: false },
  burst: { alignSelf: "center", marginTop: 6, justifyContent: "center", alignItems: "center" },
  delta: { fontFamily: bodyBold, color: onlineInk, includeFontPadding: false },
  deltaCaption: { fontFamily: bodyBold, fontSize: 19, color: onlineInk, includeFontPadding: false },
  resultHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", marginTop: 7, marginBottom: 10, paddingHorizontal: 2 },
  metric: { fontFamily: bodyBold, fontSize: 14, color: "#56514d" },
  standings: { gap: 4 },
  resultRow: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1.8, borderRadius: 15, borderColor: onlineInk,
    minHeight: 43, paddingHorizontal: 10, paddingVertical: 2 },
  resultText: { color: onlineInk, fontFamily: bodyBold, fontSize: 22, includeFontPadding: false },
  resultRank: { width: 22, textAlign: "center" },
  resultName: { flex: 1 },
  localResult: { backgroundColor: "#e8c1f5" },
  resultActions: { paddingTop: 20, gap: 6, marginTop: "auto", marginHorizontal: 3 },
});
