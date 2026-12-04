import { createPortal } from "react-dom";
import { games, initialMiniState, type Game } from "../native/mini-battle";
import { onlinePlayers, onlineStandings } from "../native/online-presentation";
import type { Player, Result, Room, Snapshot } from "../native/realtime-api";
import type { OnlineView } from "../native/use-realtime-battle";
import type { BotGameState } from "./web-bot-game";

export const webBattleSizes = [2, 3, 4] as const;
export type WebBattleSize = typeof webBattleSizes[number];
const scenes = [
  ["lobby", "Лобби"],
  ["arena", "Игра"],
  ["win", "Победа"],
  ["loss", "Поражение"],
] as const;
type Scene = typeof scenes[number][0];
export type BattlePreview = { game: Game; capacity: WebBattleSize; scene: Scene; entered: number; shakeProgress: number };
export const createBattlePreview = (game: Game, capacity: WebBattleSize): BattlePreview => ({
  game, capacity, scene: "lobby", entered: 2, shakeProgress: 68,
});
export const isBattlePreviewUrl = () => new URLSearchParams(location.search).get("preview") === "battles";

const demoPlayers = [
  { userId: "demo-self", name: "Ты" },
  { userId: "demo-sasha", name: "Саша", avatarUrl: "/assets/udav/avatar-sasha.png" },
  { userId: "demo-anya", name: "Аня" },
  { userId: "demo-misha", name: "Миша" },
];
const rivalProgress = [42, 35, 19];
const sequence = [2, 4, 1, 3, 2];

export function previewPress(preview: BattlePreview, value?: number): BattlePreview {
  if (preview.scene !== "arena") return preview;
  if (preview.game === "shake") {
    const shakeProgress = Math.min(100, preview.shakeProgress + 7);
    return { ...preview, shakeProgress, scene: shakeProgress === 100 ? "win" : "arena" };
  }
  if (preview.game === "reaction") return { ...preview, scene: "win" };
  if (value !== sequence[preview.entered]) return { ...preview, scene: "loss" };
  const entered = preview.entered + 1;
  return { ...preview, entered, scene: entered === sequence.length ? "win" : "arena" };
}

export function previewBattleView({ game, capacity, scene, entered, shakeProgress }: BattlePreview): OnlineView & {
  room: Room; self: NonNullable<OnlineView["self"]>; state: Snapshot;
} {
  const occupied = scene === "lobby" && capacity === 4 ? 3 : capacity;
  const active = scene === "arena";
  const won = scene === "win";
  const self = { userId: demoPlayers[0].userId, name: demoPlayers[0].name, rating: 1265 };
  const room: Room = { battleId: "web-preview", code: "UDAV24", expiresAt: "", game, mode: "friendly",
    rulesVersion: capacity === 2 ? 1 : 3, capacity, playerIds: demoPlayers.slice(0, occupied).map(player => player.userId) };
  const players: Player[] = demoPlayers.slice(0, occupied).map((player, seat) => ({
    ...player, connected: true, ready: seat === 1, progress: seat === 0 ? shakeProgress : rivalProgress[seat - 1],
    score: seat < 2 ? 1 : 0, entered: seat === 0 ? entered : seat === 1 ? 1 : 0,
  }));
  const round = game === "shake" ? 1 : 3;
  const roundTotal = game === "shake" ? 1 : capacity === 2 ? 3 : 5;
  const roundPhase = game === "memory" ? "input" : "signal";
  const state: Snapshot = { game, mode: room.mode, rulesVersion: room.rulesVersion, capacity, players,
    phase: active ? "active" : scene === "lobby" ? "waiting" : "finished", round, roundLimit: roundTotal,
    roundPhase, length: 5, lastAcceptedClientSeq: 0 };
  const scores = game === "shake" ? won ? [100, 72, 59, 38] : [59, 100, 72, 38]
    : won ? [3, 1, 1, 0] : [1, 3, 1, 0];
  const result: Result | undefined = scene === "win" || scene === "loss" ? {
    resultId: "web-preview-result", game, outcome: "win", winnerId: players[won ? 0 : 1].userId,
    finishReason: "completed", finishedAt: "", players: players.map((player, seat) => ({
      userId: player.userId, score: scores[seat], ratingBefore: self.rating,
      ratingAfter: self.rating + (seat === (won ? 0 : 1) ? 25 : -25), ratingDelta: seat === (won ? 0 : 1) ? 25 : -25,
    })),
  } : undefined;
  const roster = onlinePlayers(room, players, self, result);
  return {
    room, self, state, result, connection: "connected", connected: true, active, busy: false, inputPending: false,
    readyPending: false, error: "", players: roster, arenaPlayers: roster, you: roster[0], capacity, canReady: true,
    lobbyStatus: "Ждём игроков", gameName: games.find(item => item.id === game)?.name, round, roundTotal,
    instruction: game === "memory" ? `Введено ${entered} из 5` : "Жми по сигналу", lit: null, controlsDisabled: false,
    duel: capacity === 2 ? {
      rival: roster[1], canReady: true, lobbyStatus: "Соперник подключился", remaining: undefined,
      score: game === "shake" ? `${scores[0]}% : ${scores[1]}%` : `${scores[0]} : ${scores[1]}`,
      mini: game === "shake" ? undefined : { ...initialMiniState(game), phase: roundPhase,
        round, length: 5, entered, rivalEntered: 1, you: 1, rival: 1 },
    } : undefined,
    final: result ? { won, delta: result.players[0].ratingDelta, rating: result.players[0].ratingAfter,
      rows: onlineStandings(result, roster) } : undefined,
  };
}

export function botBattleView(preview: BattlePreview, match?: BotGameState): OnlineView {
  const view = previewBattleView({ ...preview, scene: "arena" });
  const { room, self, state: base } = view;
  const { game } = preview;
  const phase = match?.phase;
  const active = !!match && phase !== "finished";
  const won = match?.winner === 0;
  const scores = match?.scores ?? base.players.map(() => 0);
  const players = base.players.map((player, seat) => ({
    ...player, name: seat ? `Бот ${seat}` : self.name, avatarUrl: undefined, ready: seat > 0,
    progress: game === "shake" ? scores[seat] : 0, score: game === "shake" ? 0 : scores[seat],
    entered: match?.entered[seat] ?? 0,
  }));
  const result: Result | undefined = match && phase === "finished" ? {
    resultId: "bot-match-result", game, outcome: match.winner === null ? "draw" : "win",
    winnerId: match.winner === null ? null : players[match.winner].userId, finishReason: "completed", finishedAt: "",
    players: players.map((player, seat) => ({
      userId: player.userId, score: scores[seat], ratingDelta: 0, ratingBefore: self.rating, ratingAfter: self.rating,
    })),
  } : undefined;
  const roster = onlinePlayers(room, players, self, result);
  const instruction = phase === "resolved" || match?.locked ? match?.message ?? ""
    : game === "reaction" ? phase === "signal" ? "Сигнал!" : "Жми по сигналу"
    : phase === "watch" ? "Запомни последовательность" : `Введено ${match?.entered[0] ?? 0} из ${match?.length ?? 3}`;
  const score = (value: number) => game === "shake" ? `${value}%` : String(value);
  return {
    ...view, active, result, round: match?.round ?? 1, roundTotal: match?.total ?? view.roundTotal,
    state: { ...base, players, phase: result ? "finished" : active ? "active" : "waiting",
      roundPhase: phase, round: match?.round, roundLimit: match?.total, length: match?.length },
    players: roster, arenaPlayers: roster, you: roster[0], canReady: !match,
    instruction, lit: match?.lit ?? null, controlsDisabled: !!match?.locked,
    duel: view.duel && {
      ...view.duel, rival: roster[1], score: `${score(scores[0])} : ${score(scores[1])}`,
      mini: game !== "shake" && match ? {
        ...initialMiniState(game), phase: match.locked || match.phase === "resolved" ? "round" : match.phase,
        round: match.round, length: match.length, lit: match.lit, message: match.message,
        entered: match.entered[0], rivalEntered: match.entered[1], you: scores[0], rival: scores[1],
      } : undefined,
    },
    final: result ? { won, delta: 0, rating: self.rating, rows: onlineStandings(result, roster) } : undefined,
  };
}

export function WebBattlePreviewTools({ preview, onChange, onClose, onPlay }: {
  preview: BattlePreview; onChange: (preview: BattlePreview) => void; onClose: () => void; onPlay: () => void;
}) {
  return createPortal(<details className="online-preview-tools" open={window.matchMedia("(min-width: 1000px)").matches}>
    <summary>Веб-превью батлов</summary>
    <p>Локальные данные для проверки экранов.</p>
    <label>Игра<select value={preview.game} onChange={event => {
      const game = games.find(item => item.id === event.target.value);
      if (game) onChange({ ...createBattlePreview(game.id, preview.capacity), scene: preview.scene });
    }}>{games.map(game => <option value={game.id} key={game.id}>{game.name}</option>)}</select></label>
    <label>Игроков<select value={preview.capacity} onChange={event => {
      const capacity = webBattleSizes.find(size => size === Number(event.target.value));
      if (capacity) onChange({ ...preview, capacity });
    }}>{webBattleSizes.map(size => <option key={size}>{size}</option>)}</select></label>
    <label>Экран<select value={preview.scene} onChange={event => {
      const scene = scenes.find(([id]) => id === event.target.value);
      if (scene) onChange({ ...createBattlePreview(preview.game, preview.capacity), scene: scene[0] });
    }}>{scenes.map(([id, label]) => <option value={id} key={id}>{label}</option>)}</select></label>
    {preview.scene === "arena" && preview.game === "shake" &&
      <button type="button" onClick={() => onChange(previewPress(preview))}>Добавить движение</button>}
    {preview.scene === "arena" && preview.game === "memory" &&
      <p>Оставшиеся цифры для проверки: {sequence.slice(preview.entered).join(" · ")}</p>}
    <button type="button" onClick={onPlay}>Играть с ботами</button>
    <button type="button" onClick={onClose}>Выйти из предпросмотра</button>
  </details>, document.body);
}
