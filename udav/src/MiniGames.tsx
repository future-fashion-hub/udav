import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createMiniBattle, formatBattleDelta, games, initialMiniState, localBattlePoints, miniStatus, type Game, type MiniGame, type MiniState } from "../native/mini-battle";

import { arenaArt, fitMiniStage, miniStatusSize, pickerArt, resultArt, sourceHeight, sourceWidth, stageHeights, stageTop, type ArtPage, type Rect } from "../native/mini-art";

const alt = (page: ArtPage) => `/assets/udav/mini-${page}-art.png`;
type Paint = (rect: Rect) => CSSProperties;

function Stage({ page, children }: { page: ArtPage; children: (place: Paint, scale: number) => ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const scale = fitMiniStage(viewport.width, viewport.height, page);
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const measure = () => {
      const { clientWidth: width, clientHeight: height } = element;
      setViewport(previous => previous.width === width && previous.height === height ? previous : { width, height });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    return () => observer.disconnect();
  }, []);
  const place: Paint = ([x, y, width, height]) => ({
    left: x * scale, top: (y - stageTop) * scale, width: width * scale, height: height * scale,
  });
  return <div className="mini-stage-host" ref={host}>
    {scale > 0 && <div className="mini-stage" style={{ width: sourceWidth * scale, height: stageHeights[page] * scale }}>
      {children(place, scale)}
    </div>}
  </div>;
}

function Sprite({ page, rect, scale }: { page: ArtPage; rect: Rect; scale: number }) {
  return <span aria-hidden="true" className="mini-sprite" style={{
    backgroundImage: `url("${alt(page)}")`,
    backgroundSize: `${sourceWidth * scale}px ${sourceHeight * scale}px`,
    backgroundPosition: `${-rect[0] * scale}px ${-rect[1] * scale}px`,
  }} />;
}

function Artwork({ page, rect, scale, place }: { page: ArtPage; rect: Rect; scale: number; place: Paint }) {
  return <span className="mini-layer" style={place(rect)}><Sprite page={page} rect={rect} scale={scale} /></span>;
}

export function GamePicker({ opponent, onChoose, onBack }: {
  opponent: string; onChoose: (game: Game) => void; onBack: () => void;
}) {
  return <Stage page="picker">{(place, scale) => <>
    {opponent === "Саша" ? <Artwork page="picker" rect={pickerArt.opponent} place={place} scale={scale} />
      : <><Artwork page="picker" rect={[130, 339, 167, 159]} place={place} scale={scale} />
        <b className="mini-layer mini-stage-name" style={{ ...place([308, 386, 478, 71]), fontSize: 45 * scale }}>Батл · {opponent}</b></>}
    <span className="mini-sr">{opponent === "Саша" ? "Батл с Сашей" : `Батл · ${opponent}`}</span>
    {games.map(game => <button key={game.id} className="mini-layer mini-art-button" style={place(pickerArt.cards[game.id])}
      aria-label={`${game.name}. ${game.description}`} onClick={() => onChoose(game.id)}>
      <Sprite page="picker" rect={pickerArt.cards[game.id]} scale={scale} />
    </button>)}
    <button className="mini-layer mini-art-button" style={place(pickerArt.back)} aria-label="Назад к сопернику" onClick={onBack}>
      <Sprite page="picker" rect={pickerArt.back} scale={scale} />
    </button>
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
    const onVisibility = () => { if (document.hidden) controller.cancel(); };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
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
      : <b className="mini-layer mini-stage-name" style={{ ...place(art.rivalName), fontSize: 32 * scale }}>{opponent}</b>}
    <Score name="Ты" value={reaction ? state.you : `${state.entered} из ${state.length}`} rect={art.youScore} place={place} scale={scale} />
    <Score name={opponent} value={reaction ? state.rival : `${state.rivalEntered} из ${state.length}`} rect={art.rivalScore} place={place} scale={scale} />
    {!reaction && <>
      <Artwork page="memory" rect={[168, 597, 62, 91]} place={place} scale={scale} />
      <Artwork page="memory" rect={[623, 597, 62, 91]} place={place} scale={scale} />
    </>}
    <div className={`mini-layer ${exactStatus ? "" : "mini-live-status"}`} role="status"
      style={{ ...place(art.status), fontSize: miniStatusSize(status, art.status, reaction ? 36 : 43) * scale,
        borderWidth: 6 * scale, boxShadow: exactStatus ? undefined : `0 ${8 * scale}px 0 #15110e` }}>
      {exactStatus ? <><Sprite page={game} rect={art.status} scale={scale} /><span className="mini-sr">{status}</span></> : status}
    </div>
    {finished ? <div className="mini-layer mini-live-summary" style={place([105, 805, 642, 500])}>
      <b>{state.won === null ? "Матч отменён" : state.won ? "Вот это победа!" : "Реванш за тобой"}</b>
      {state.won !== null && <span>{state.you} : {state.rival}</span>}
      <button className="primary" onClick={onReplay}>Ещё раз!</button>
    </div> : reaction ? <button
      aria-label={state.phase === "signal" ? "ЖМИ!" : "ЖДИ"}
      className={`mini-layer mini-art-button ${state.phase === "signal" ? "" : "mini-wait-target"}`}
      style={state.phase === "signal" ? place(arenaArt.reaction.target) : {
        ...place([162, 807, 526, 526]), fontSize: 126 * scale, borderWidth: 11 * scale, boxShadow: `0 ${32 * scale}px 0 #15110e`,
      }}
      disabled={controlsDisabled || state.phase === "round"}
      onPointerDown={event => { if (event.isPrimary && event.button === 0) onPress(); }}
      onClick={event => { if (event.detail === 0) onPress(); }}>
      {state.phase === "signal" ? <Sprite page="reaction" rect={arenaArt.reaction.target} scale={scale} /> : "ЖДИ"}
    </button> : arenaArt.memory.pads.map((rect, index) => {
      const number = index + 1;
      const lit = state.lit === number;
      return <button key={number} aria-label={String(number)} aria-current={lit ? "true" : undefined}
        className={`mini-layer mini-art-button mini-pad-sprite ${lit ? "is-lit" : ""}`}
        style={lit ? { ...place(rect), borderRadius: 53 * scale, fontSize: 167 * scale } : place(rect)}
        disabled={controlsDisabled || state.phase !== "input"} onClick={() => onPress(number)}>
        {lit ? number : <Sprite page="memory" rect={rect} scale={scale} />}
      </button>;
    })}
    <button className="mini-layer mini-art-button" style={place(art.exit)} onClick={onExit} aria-label="Выйти из батла">
      <Sprite page={game} rect={art.exit} scale={scale} />
    </button>
  </>}</Stage>;
}

function Score({ name, value, rect, place, scale }: {
  name: string; value: string | number; rect: Rect; place: Paint; scale: number;
}) {
  return <span className="mini-layer mini-live-score" aria-label={`${name}: ${value}`} style={{
    ...place(rect), fontSize: (typeof value === "number" ? 39 : 33) * scale,
    borderWidth: 5 * scale, boxShadow: `0 ${5 * scale}px 0 #15110e`,
  }}>{value}</span>;
}

export function BattleResult({ game, won, delta, opponent, score, onReplay, onBack, outcome }: {
  game: Game; won: boolean; delta: number; opponent: string; score: string;
  outcome?: "win" | "draw" | "canceled";
  onReplay: () => void; onBack: () => void;
}) {
  const mode = games.find(item => item.id === game)?.name;
  const headline = outcome === "draw" ? "Ничья!" : outcome === "canceled" ? "Батл отменён" : won ? "Победа!" : "Поражение";
  const reward = `${formatBattleDelta(delta)} очков`;
  return <Stage page="result">{(place, scale) => <>
    <div role="heading" aria-level={1} aria-label={headline} className="mini-layer mini-result-type"
      style={{ ...place(resultArt.headingPosition), fontSize: 91 * scale }}>
      {won ? <Sprite page="result" rect={resultArt.heading} scale={scale} /> : headline}
    </div>
    <div className="mini-layer mini-live-status" style={{ ...place(resultArt.mode), fontSize: 49 * scale,
      borderWidth: 6 * scale, boxShadow: `0 ${8 * scale}px 0 #15110e`, zIndex: 1 }}>{mode}</div>
    <div aria-label={reward} className="mini-layer mini-result-type" style={place(resultArt.burst)}>
      {won && delta === localBattlePoints ? <Sprite page="result" rect={resultArt.burst} scale={scale} /> : <>
        <img className="mini-result-burst" src="/assets/udav/mini-defeat.png" alt="" />
        <div className="mini-result-delta" style={{ fontSize: 206 * scale }}>{formatBattleDelta(delta)}
          <small style={{ fontSize: 77 * scale }}>очков</small>
        </div>
      </>}
    </div>
    <Artwork page="result" rect={resultArt.you} place={place} scale={scale} />
    {opponent === "Саша" ? <Artwork page="result" rect={resultArt.rival} place={place} scale={scale} /> : <>
      <Artwork page="result" rect={[677, 1241, 135, 140]} place={place} scale={scale} />
      <b className="mini-layer mini-stage-name" style={{ ...place([538, 1290, 134, 57]), fontSize: 32 * scale }}>{opponent}</b>
    </>}
    <b aria-label={`Итоговый счёт ${score}`} className="mini-layer mini-result-type"
      style={{ ...place(resultArt.score), fontSize: (game === "shake" ? 43 : 77) * scale }}>{score}</b>
    <button className="mini-layer mini-art-button" style={place(resultArt.replay)} onClick={onReplay} aria-label="Ещё раз!">
      <Sprite page="result" rect={resultArt.replay} scale={scale} />
    </button>
    <button className="mini-layer mini-art-button" style={place(resultArt.back)} onClick={onBack} aria-label="К выбору игры">
      <span aria-hidden="true" style={{ position: "absolute", inset: 0, height: 45 * scale, overflow: "hidden" }}>
        <Sprite page="result" rect={resultArt.backLabel} scale={scale} />
      </span>
      <span aria-hidden="true" style={{ position: "absolute", top: 45 * scale, left: -4 * scale, width: 338 * scale, height: 18 * scale }}>
        <Sprite page="picker" rect={resultArt.backWave} scale={scale} />
      </span>
    </button>
  </>}</Stage>;
}
