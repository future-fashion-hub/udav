import { useEffect, useState, useSyncExternalStore } from "react";
import { games, initialMiniState, type MiniState } from "./mini-battle";
import { onlineLitDigit, onlinePlayers, onlineStandings } from "./online-presentation";
import type { RealtimeBattle } from "./realtime-battle";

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
  const players = room ? onlinePlayers(room, state?.players ?? [], self, result) : [];
  const you = players.find(player => player.local);
  const arenaPlayers = you ? [you, ...players.filter(player => !player.local)] : players;
  const capacity = state?.capacity ?? room?.capacity ?? 2;
  const isDuel = !!room && capacity === 2;
  const finalYou = result?.players.find(player => player.userId === self?.userId);
  const won = result?.outcome === "win" && result.winnerId === self?.userId;
  const lobbyStatus = !connected
    ? connection === "reconnecting" ? "Восстанавливаем подключение…" : "Подключение…"
    : state?.phase === "countdown" ? countdown ? `Старт через ${countdown}` : "Старт!"
    : players.length < capacity ? "Ждём игроков"
    : "Ждём готовности игроков";
  const phase = state?.roundPhase;
  const roundMessages: Record<string, string> = {
    false_start: "Фальстарт", timeout: "Время вышло", wrong_digit: "Неверная цифра",
  };
  const roundMessage = phase === "resolved" && roundResult
    ? roundMessages[roundResult.reason] ?? (roundResult.winnerId === self?.userId ? "Раунд твой!" : "Раунд завершён") : "";
  const instruction = roundMessage || (you?.roundEligible === false ? "Жди следующий раунд" : state?.game === "reaction"
    ? phase === "signal" ? "Сигнал!" : "Жми по сигналу"
    : phase === "watch" ? "Запомни последовательность" : `Введено ${you?.entered ?? 0} из ${state?.length ?? 3}`);
  const lit = onlineLitDigit(state, time);
  const canReady = connected && state?.phase === "waiting" && !!you?.connected && !you.ready;
  const rival = isDuel ? arenaPlayers.find(player => !player.local) : undefined;
  const finalRival = isDuel ? result?.players.find(player => player.userId !== self?.userId) : undefined;
  const score = (value: number | undefined) => room?.game === "shake" ? `${Math.round(value ?? 0)}%` : String(value ?? 0);
  let duelMini: MiniState | undefined;
  if (isDuel && state && state.game !== "shake") {
    const base = initialMiniState(state.game);
    duelMini = {
      ...base, phase: phase === "resolved" ? "round" : phase ?? base.phase, round: state.round ?? base.round,
      length: state.length ?? base.length, you: you?.score ?? 0, rival: rival?.score ?? 0,
      entered: you?.entered ?? 0, rivalEntered: rival?.entered ?? 0, lit,
      message: roundMessage === "Раунд завершён" ? "Раунд соперника" : roundMessage,
    };
  }

  return {
    ...view, connected, active, players, arenaPlayers, you, capacity, lobbyStatus, instruction, lit, canReady,
    gameName: games.find(game => game.id === room?.game)?.name,
    round: state?.round ?? 1, roundTotal: state?.roundLimit ?? (room?.game === "shake" ? 1 : 3),
    controlsDisabled: !connected || view.inputPending || remaining === 0 || !!you?.eliminated || you?.roundEligible === false,
    duel: isDuel ? {
      rival, mini: duelMini, remaining, canReady: canReady && !!rival?.connected,
      lobbyStatus: !connected ? lobbyStatus
        : state?.phase === "countdown" ? String(countdown || "Старт!")
        : !rival?.connected ? "Ждём второго игрока"
        : you?.ready ? "Ждём готовности соперника" : "Соперник подключился",
      score: `${score(finalYou?.score)} : ${score(finalRival?.score)}`,
    } : undefined,
    final: result ? {
      won, delta: finalYou?.ratingDelta ?? 0, rating: finalYou?.ratingAfter ?? self?.rating ?? 0,
      rows: onlineStandings(result, players),
    } : undefined,
  };
}

export type OnlineView = ReturnType<typeof useRealtimeBattle>;

// The server needs 180 ms between accepted strokes. A sustained reversal
// can still score when it lasts beyond that interval.
export function createOnlineStrokeDetector() {
  let sentDirection = 0;
  let lastSample = -Infinity;
  let lastStroke = -Infinity;
  return (vertical: number, now: number): 1 | -1 | undefined => {
    if (!Number.isFinite(vertical) || Math.abs(vertical) < 2.5) return;
    const direction = vertical > 0 ? 1 : -1;
    if (now - lastSample >= 900) sentDirection = direction;
    lastSample = now;
    if (direction === sentDirection || now - lastStroke < 185) return;
    lastStroke = now;
    sentDirection = direction;
    return direction;
  };
}

export function onlineMotion(stroke: (direction: 1 | -1) => void) {
  const detect = createOnlineStrokeDetector();
  let gravity: number | undefined;
  return (linear: number | null | undefined, raw: number | null | undefined, rotation: number) => {
    if (rotation > 300) return;
    let vertical = linear;
    if (vertical == null) {
      if (typeof raw !== "number" || !Number.isFinite(raw)) return;
      gravity = gravity === undefined ? raw : gravity * .9 + raw * .1;
      vertical = raw - gravity;
    }
    const direction = detect(vertical, performance.now());
    if (direction !== undefined) stroke(direction);
  };
}
