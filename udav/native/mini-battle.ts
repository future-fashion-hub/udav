export const games = [
  { id: "shake", name: "Тряска", description: "Тряси до победы", color: "#fffaf2" },
  { id: "reaction", name: "Реакция", description: "Нажми первым по сигналу", color: "#d6ff00" },
  { id: "memory", name: "Память", description: "Повтори последовательность", color: "#f0ddfb" },
] as const;

export type Game = typeof games[number]["id"];
export type MiniGame = Exclude<Game, "shake">;
export const localBattlePoints = 25;
export const formatBattleDelta = (delta: number) =>
  delta > 0 ? `+${delta}` : delta < 0 ? `−${Math.abs(delta)}` : "0";
type Phase = "wait" | "signal" | "watch" | "input" | "round" | "finished" | "canceled";
export type MiniState = {
  phase: Phase; round: number; you: number; rival: number;
  lit: number | null; entered: number; rivalEntered: number; length: number;
  message: string; won: boolean | null;
};

export function initialMiniState(game: MiniGame): MiniState {
  return {
    phase: game === "reaction" ? "wait" : "watch", round: 1,
    you: 0, rival: 0, lit: null, entered: 0, rivalEntered: 0,
    length: 3, message: "", won: null,
  };
}

// The two clients share the same local opponent and round rules.
export function createMiniBattle(game: MiniGame, publish: (state: MiniState) => void) {
  let state = initialMiniState(game);
  let sequence: number[] = [];
  let rivalAt = Infinity;
  const timers = new Set<ReturnType<typeof setTimeout>>();

  function change(update: Partial<MiniState>) {
    state = { ...state, ...update };
    publish(state);
  }

  function clear() {
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
  }

  function after(ms: number, next: () => void) {
    const timer = setTimeout(() => { timers.delete(timer); next(); }, ms);
    timers.add(timer);
  }

  function score(won: boolean, message: string) {
    clear();
    const you = state.you + Number(won);
    const rival = state.rival + Number(!won);
    const finished = you === 2 || rival === 2;
    change({ you, rival, lit: null, phase: finished ? "finished" : "round", message, won: finished ? won : null });
    if (!finished) after(1150, () => startRound(state.round + 1));
  }

  function startInput() {
    change({ phase: "input", lit: null });
    const step = 410 + Math.random() * 285;
    rivalAt = performance.now() + 670 + step * sequence.length;
    sequence.forEach((_, index) => after(670 + step * (index + 1), () => {
      change({ rivalEntered: index + 1 });
      if (index + 1 === sequence.length) score(false, "Соперник повторил первым");
    }));
  }

  function startRound(round: number) {
    const length = round + 2;
    change({ round, length, phase: game === "reaction" ? "wait" : "watch", lit: null, entered: 0, rivalEntered: 0, message: "" });
    if (game === "reaction") {
      after(1200 + Math.random() * 2100, () => {
        const delay = 280 + Math.random() * 430;
        rivalAt = performance.now() + delay;
        change({ phase: "signal" });
        after(delay, () => score(false, "Соперник нажал первым"));
      });
      return;
    }
    sequence = Array.from({ length }, () => 1 + Math.floor(Math.random() * 4));
    sequence.forEach((number, index) => {
      after(500 + index * 650, () => change({ lit: number }));
      after(960 + index * 650, () => change({ lit: null }));
    });
    after(500 + length * 650, startInput);
  }

  startRound(1);
  return {
    press(number?: number) {
      if (state.phase === "wait") { score(false, "Фальстарт!"); return; }
      if (state.phase === "signal") {
        const first = performance.now() < rivalAt;
        score(first, first ? "Ты нажал первым!" : "Соперник нажал первым");
        return;
      }
      if (state.phase !== "input") return;
      if (performance.now() >= rivalAt) { score(false, "Соперник повторил первым"); return; }
      if (number !== sequence[state.entered]) { score(false, "Порядок сбился"); return; }
      change({ entered: state.entered + 1 });
      if (state.entered === sequence.length) score(true, "Всё верно!");
    },
    cancel() {
      if (state.phase === "finished" || state.phase === "canceled") return;
      clear();
      change({ phase: "canceled", lit: null, message: "Батл прерван" });
    },
    dispose: clear,
  };
}

export function miniStatus(game: MiniGame, state: MiniState) {
  if (state.phase === "round" || state.phase === "finished" || state.phase === "canceled") return state.message;
  if (game === "reaction") return `Раунд ${state.round} из 3`;
  return state.phase === "watch" ? "Запоминай" : "Твой ход";
}
