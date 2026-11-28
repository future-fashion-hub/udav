import { useEffect, useState, useSyncExternalStore } from "react";
import { createStrokeDetector } from "./battle-motion";
import { games } from "./mini-battle";
import { miniSnapshot, type RealtimeBattle } from "./realtime-battle";

export function useRealtimeBattle(match: RealtimeBattle) {
  const view = useSyncExternalStore(match.subscribe, match.getView);
  const [now, setNow] = useState(match.serverNow);
  const { room, state, self, result, connection, roundResult } = view;
  const active = state?.phase === "active" && !result;
  const connected = connection === "connected";
  const timed = !result && (state?.phase === "countdown" || (active && state?.game !== "shake"));

  useEffect(() => {
    if (!room || result) return;
    const timer = setInterval(match.tick, 100);
    return () => clearInterval(timer);
  }, [match, room, result]);

  useEffect(() => {
    if (!timed) return;
    const tick = () => setNow(match.serverNow());
    tick();
    const timer = setInterval(tick, 40);
    return () => clearInterval(timer);
  }, [match, timed]);

  const countdown = state?.startsAt ? Math.max(0, Math.ceil((Date.parse(state.startsAt) - now) / 1000)) : 0;
  const time = Math.max(now, match.serverNow());
  const remaining = state?.phaseEndsAt && ["signal", "input"].includes(state.roundPhase ?? "")
    ? Math.max(0, Math.ceil((Date.parse(state.phaseEndsAt) - time) / 1000)) : undefined;
  const players = state?.players ?? [];
  const you = players.find(player => player.userId === self?.userId);
  const rival = players.find(player => player.userId !== self?.userId);
  const finalYou = result?.players.find(player => player.userId === self?.userId);
  const finalRival = result?.players.find(player => player.userId !== self?.userId);
  const score = (value: number | undefined) => room?.game === "shake" ? `${Math.round(value ?? 0)}%` : String(value ?? 0);
  const won = result?.outcome === "win" && result.winnerId === self?.userId;
  const lobbyStatus = !connected
    ? connection === "reconnecting" ? "Восстанавливаем подключение…" : "Подключение…"
    : state?.phase === "countdown" ? String(countdown || "Старт!")
    : !rival?.connected ? "Ждём второго игрока"
    : you?.ready ? "Ждём готовности соперника" : "Соперник подключился";

  return {
    ...view, connected, active, you, rival, lobbyStatus, remaining,
    gameName: games.find(game => game.id === room?.game)?.name,
    canReady: connected && state?.phase === "waiting" && !!you?.connected && !!rival?.connected && !you?.ready,
    controlsDisabled: !connected || view.inputPending || remaining === 0,
    mini: state && state.game !== "shake" ? miniSnapshot(state.game, state, self?.userId, time, roundResult) : undefined,
    final: result ? {
      won, delta: finalYou?.ratingDelta ?? 0, rating: finalYou?.ratingAfter ?? self?.rating ?? 0,
      score: `${score(finalYou?.score)} : ${score(finalRival?.score)}`,
    } : undefined,
  };
}

export function onlineMotion(stroke: (direction: 1 | -1) => void) {
  const detect = createStrokeDetector();
  let gravity: number | undefined;
  return (linear: number | null | undefined, raw: number | null | undefined, rotation: number) => {
    if (rotation > 300) return;
    let vertical = linear;
    if (vertical == null) {
      if (typeof raw !== "number" || !Number.isFinite(raw)) return;
      gravity = gravity === undefined ? raw : gravity * .9 + raw * .1;
      vertical = raw - gravity;
    }
    if (detect(vertical, performance.now())) stroke(vertical > 0 ? 1 : -1);
  };
}
