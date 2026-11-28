import { useEffect, useRef, useState, type ReactNode } from "react";
import { AppState, Image, Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";
import { ComicButton, body, display, ink, lime, paper } from "./Visual";
import { createMiniBattle, formatBattleDelta, games, initialMiniState, localBattlePoints, miniStatus, type Game, type MiniGame, type MiniState } from "./mini-battle";

import { arenaArt, fitMiniStage, miniStatusSize, pickerArt, resultArt, sourceHeight, sourceWidth, stageHeights, stageTop, type ArtPage, type Rect } from "./mini-art";

const source = {
  picker: require("./assets/udav/mini-picker-art.png"),
  reaction: require("./assets/udav/mini-reaction-art.png"),
  memory: require("./assets/udav/mini-memory-art.png"),
  result: require("./assets/udav/mini-result-art.png"),
};
type Paint = (rect: Rect) => ViewStyle;

function Stage({ page, children }: { page: ArtPage; children: (place: Paint, scale: number) => ReactNode }) {
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const scale = fitMiniStage(viewport.width, viewport.height, page);
  const place: Paint = ([x, y, width, height]) => ({
    position: "absolute", left: x * scale, top: (y - stageTop) * scale,
    width: width * scale, height: height * scale,
  });
  return <View style={s.host} onLayout={({ nativeEvent: { layout: { width, height } } }) => {
    setViewport(previous => previous.width === width && previous.height === height ? previous : { width, height });
  }}>
    {scale > 0 && <View style={{ width: sourceWidth * scale, height: stageHeights[page] * scale }}>{children(place, scale)}</View>}
  </View>;
}

function Sprite({ page, rect, scale }: { page: ArtPage; rect: Rect; scale: number }) {
  return <View collapsable={false} pointerEvents="none" style={s.sprite}>
    <Image accessible={false} fadeDuration={0} resizeMethod="scale" resizeMode="stretch" source={source[page]}
      style={{ position: "absolute", width: sourceWidth * scale, height: sourceHeight * scale,
        left: -rect[0] * scale, top: -rect[1] * scale }} />
  </View>;
}

function Artwork({ page, rect, scale, place }: { page: ArtPage; rect: Rect; scale: number; place: Paint }) {
  return <View pointerEvents="none" style={place(rect)}><Sprite page={page} rect={rect} scale={scale} /></View>;
}

export function GamePicker({ opponent, onChoose, onBack }: {
  opponent: string; onChoose: (game: Game) => void; onBack: () => void;
}) {
  const opponentLabel = opponent === "Саша" ? "Батл с Сашей" : `Батл · ${opponent}`;
  return <Stage page="picker">{(place, scale) => <>
    <View accessible accessibilityLabel={opponentLabel} style={place(pickerArt.opponent)}>
      {opponent === "Саша" ? <Sprite page="picker" rect={pickerArt.opponent} scale={scale} />
        : <View style={{ width: 167 * scale, height: 159 * scale }}><Sprite page="picker" rect={[130, 339, 167, 159]} scale={scale} /></View>}
      {opponent !== "Саша" && <Text numberOfLines={1} style={[s.label, { position: "absolute", left: 178 * scale,
        right: 0, top: 49 * scale, fontSize: 43 * scale, backgroundColor: paper }]}>{opponentLabel}</Text>}
    </View>
    {games.map(game => <Pressable key={game.id} accessibilityRole="button" accessibilityLabel={`${game.name}. ${game.description}`}
      onPress={() => onChoose(game.id)} style={({ pressed }) => [place(pickerArt.cards[game.id]), pressed && s.pressed]}>
      <Sprite page="picker" rect={pickerArt.cards[game.id]} scale={scale} />
    </Pressable>)}
    <Pressable accessibilityRole="button" accessibilityLabel="Назад к сопернику" hitSlop={6} onPress={onBack} style={place(pickerArt.back)}>
      <Sprite page="picker" rect={pickerArt.back} scale={scale} />
    </Pressable>
  </>}</Stage>;
}

export function MiniArena({ game, opponent, onFinish, onReplay, onExit, delta }: {
  game: MiniGame; opponent: string; delta: number; onFinish: (won: boolean) => void; onReplay: () => void; onExit: () => void;
}) {
  const [state, setState] = useState(() => initialMiniState(game));
  const match = useRef<ReturnType<typeof createMiniBattle> | null>(null);

  useEffect(() => {
    const controller = createMiniBattle(game, setState);
    match.current = controller;
    const subscription = AppState.addEventListener("change", appState => {
      if (appState !== "active") controller.cancel();
    });
    return () => {
      subscription.remove();
      controller.dispose();
      match.current = null;
    };
  }, [game]);

  useEffect(() => {
    if (state.won !== null) onFinish(state.won);
  }, [state.won, onFinish]);

  if (state.won !== null) return <BattleResult game={game} won={state.won} delta={delta} opponent={opponent}
    score={`${state.you} : ${state.rival}`} onReplay={onReplay} onBack={onExit} />;
  return <MiniArenaView game={game} opponent={opponent} state={state} onPress={value => match.current?.press(value)}
    onReplay={onReplay} onExit={onExit} />;
}

export function MiniArenaView({ game, opponent, state, onPress, onReplay, onExit, controlsDisabled = false, remaining, roundScore }: {
  game: MiniGame; opponent: string; state: MiniState; controlsDisabled?: boolean; remaining?: number; roundScore?: boolean;
  onPress: (value?: number) => void; onReplay: () => void; onExit: () => void;
}) {
  const reaction = game === "reaction";
  const finished = state.phase === "finished" || state.phase === "canceled";
  const art = arenaArt[game];
  const label = miniStatus(game, state) || "Раунд завершён";
  const status = [label, roundScore && !reaction ? `${state.you}:${state.rival}` : "", remaining === undefined ? "" : `${remaining} с`]
    .filter(Boolean).join(" · ");
  const exactStatus = reaction ? status === "Раунд 1 из 3" : status === "Твой ход";
  return <Stage page={game}>{(place, scale) => <>
    <Artwork page={game} rect={art.youAvatar} place={place} scale={scale} />
    <Artwork page={game} rect={art.rivalAvatar} place={place} scale={scale} />
    <Artwork page={game} rect={art.versus} place={place} scale={scale} />
    <Artwork page={game} rect={art.youName} place={place} scale={scale} />
    {opponent === "Саша" ? <Artwork page={game} rect={art.rivalName} place={place} scale={scale} />
      : <Text numberOfLines={1} style={[place(art.rivalName), s.label, { fontSize: 32 * scale }]}>{opponent}</Text>}
    <Score name="Ты" value={reaction ? state.you : `${state.entered} из ${state.length}`} rect={art.youScore} place={place} scale={scale} />
    <Score name={opponent} value={reaction ? state.rival : `${state.rivalEntered} из ${state.length}`} rect={art.rivalScore} place={place} scale={scale} />
    {!reaction && <>
      <Artwork page="memory" rect={[168, 597, 62, 91]} place={place} scale={scale} />
      <Artwork page="memory" rect={[623, 597, 62, 91]} place={place} scale={scale} />
    </>}
    <View accessible accessibilityLabel={status} accessibilityLiveRegion="polite" style={[
      place(art.status), !exactStatus && s.pill,
      !exactStatus && { backgroundColor: paper, borderWidth: 6 * scale, borderRadius: 50 * scale, boxShadow: `0 ${8 * scale}px 0 #15110e` },
    ]}>
      {exactStatus ? <Sprite page={game} rect={art.status} scale={scale} />
        : <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={[s.label, { fontSize: miniStatusSize(status, art.status, reaction ? 36 : 43) * scale }]}>{status}</Text>}
    </View>
    {finished ? <View style={[place([105, 805, 642, 500]), s.summary]}>
      <Text style={[s.label, { fontSize: 21 }]}>{state.won === null ? "Матч отменён" : state.won ? "Вот это победа!" : "Реванш за тобой"}</Text>
      {state.won !== null && <Text style={s.description}>{state.you} : {state.rival}</Text>}
      <ComicButton onPress={onReplay}>Ещё раз!</ComicButton>
    </View> : reaction ? <Pressable
      accessibilityRole="button" accessibilityLabel={state.phase === "signal" ? "ЖМИ!" : "ЖДИ"} disabled={controlsDisabled || state.phase === "round"}
      onPressIn={() => onPress()} accessibilityActions={[{ name: "activate" }]}
      onAccessibilityAction={event => { if (event.nativeEvent.actionName === "activate") onPress(); }}
      style={({ pressed }) => [state.phase === "signal" ? place(arenaArt.reaction.target) : [
        place([162, 807, 526, 526]), s.pill,
        { backgroundColor: "#ead8f5", borderRadius: 263 * scale, borderWidth: 11 * scale, boxShadow: `0 ${32 * scale}px 0 #15110e` },
      ], pressed && s.pressed]}>
      {state.phase === "signal" ? <Sprite page="reaction" rect={arenaArt.reaction.target} scale={scale} />
        : <Text allowFontScaling={false} style={[s.label, { fontSize: 126 * scale }]}>ЖДИ</Text>}
    </Pressable> : arenaArt.memory.pads.map((rect, index) => {
      const number = index + 1;
      const lit = state.lit === number;
      return <Pressable key={number} accessibilityRole="button" accessibilityLabel={String(number)}
        accessibilityState={{ selected: lit }} disabled={controlsDisabled || state.phase !== "input"} onPress={() => onPress(number)}
        style={({ pressed }) => [place(rect), pressed && s.pressed, lit && [s.lit, { borderRadius: 53 * scale }]]}>
        {lit ? <Text allowFontScaling={false} style={[s.label, s.litNumber, { fontSize: 167 * scale }]}>{number}</Text>
          : <Sprite page="memory" rect={rect} scale={scale} />}
      </Pressable>;
    })}
    <Pressable accessibilityRole="button" accessibilityLabel="Выйти из батла" onPress={onExit} hitSlop={5} style={place(art.exit)}>
      <Sprite page={game} rect={art.exit} scale={scale} />
    </Pressable>
  </>}</Stage>;
}

function Score({ name, value, rect, place, scale }: {
  name: string; value: string | number; rect: Rect; place: Paint; scale: number;
}) {
  return <View accessible accessibilityLabel={`${name}: ${value}`} style={[
    place(rect), s.pill, { backgroundColor: lime, borderWidth: 5 * scale,
      borderRadius: 50 * scale, boxShadow: `0 ${5 * scale}px 0 #15110e` },
  ]}><Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={[s.label, { fontSize: (typeof value === "number" ? 39 : 33) * scale }]}>{value}</Text></View>;
}

export function BattleResult({ game, won, delta, opponent, score, onReplay, onBack, outcome }: {
  game: Game; won: boolean; delta: number; opponent: string; score: string;
  outcome?: "win" | "draw" | "canceled";
  onReplay: () => void; onBack: () => void;
}) {
  const mode = games.find(item => item.id === game)?.name;
  const headline = outcome === "draw" ? "Ничья!" : outcome === "canceled" ? "Батл отменён" : won ? "Победа!" : "Поражение";
  return <Stage page="result">{(place, scale) => <>
    <View accessible accessibilityRole="header" accessibilityLabel={headline}
      style={[place(resultArt.headingPosition), s.center]}>
      {won ? <Sprite page="result" rect={resultArt.heading} scale={scale} />
        : <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={[s.label, { fontSize: 91 * scale }]}>{headline}</Text>}
    </View>
    <View style={[place(resultArt.mode), s.pill, { backgroundColor: paper,
      borderWidth: 6 * scale, borderRadius: 55 * scale, boxShadow: `0 ${8 * scale}px 0 #15110e`, zIndex: 1 }]}>
      <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={[s.label, { fontSize: 49 * scale }]}>{mode}</Text>
    </View>
    <View accessible accessibilityLabel={`${formatBattleDelta(delta)} очков`} style={[place(resultArt.burst), s.center]}>
      {won && delta === localBattlePoints ? <Sprite page="result" rect={resultArt.burst} scale={scale} /> : <>
        <Image accessible={false} fadeDuration={0} resizeMode="contain" source={require("./assets/udav/mini-defeat.png")}
          style={{ position: "absolute", width: "100%", height: "100%" }} />
        <Text allowFontScaling={false} style={[s.label, { fontSize: 206 * scale, lineHeight: 220 * scale }]}>{formatBattleDelta(delta)}</Text>
        <Text allowFontScaling={false} style={[s.label, { fontSize: 77 * scale }]}>очков</Text>
      </>}
    </View>
    <Artwork page="result" rect={resultArt.you} place={place} scale={scale} />
    {opponent === "Саша" ? <Artwork page="result" rect={resultArt.rival} place={place} scale={scale} /> : <>
      <Artwork page="result" rect={[677, 1241, 135, 140]} place={place} scale={scale} />
      <Text numberOfLines={1} style={[place([538, 1290, 134, 57]), s.label, { fontSize: 32 * scale }]}>{opponent}</Text>
    </>}
    <View accessible accessibilityLabel={`Итоговый счёт ${score}`} style={[place(resultArt.score), s.center]}>
      <Text allowFontScaling={false} numberOfLines={1} adjustsFontSizeToFit style={[s.label, { fontSize: (game === "shake" ? 43 : 77) * scale }]}>{score}</Text>
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel="Ещё раз!" onPress={onReplay} style={place(resultArt.replay)}>
      <Sprite page="result" rect={resultArt.replay} scale={scale} />
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel="К выбору игры" onPress={onBack} style={place(resultArt.back)} hitSlop={5}>
      <View pointerEvents="none" style={{ width: "100%", height: 45 * scale }}>
        <Sprite page="result" rect={resultArt.backLabel} scale={scale} />
      </View>
      <View pointerEvents="none" style={{ position: "absolute", top: 45 * scale, left: -4 * scale, width: 338 * scale, height: 18 * scale }}>
        <Sprite page="picker" rect={resultArt.backWave} scale={scale} />
      </View>
    </Pressable>
  </>}</Stage>;
}

const s = StyleSheet.create({
  host: { flex: 1, alignItems: "center" },
  sprite: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, overflow: "hidden" },
  label: { fontFamily: display, color: ink, includeFontPadding: false, textAlign: "center" },
  center: { alignItems: "center", justifyContent: "center" },
  pill: { alignItems: "center", justifyContent: "center", borderColor: ink },
  description: { fontFamily: body, fontSize: 14, color: ink },
  pressed: { transform: [{ translateY: 2 }] },
  lit: { alignItems: "center", justifyContent: "center", backgroundColor: "#6114af" },
  litNumber: { color: "white" },
  summary: { alignItems: "center", justifyContent: "center", gap: 8 },
});
