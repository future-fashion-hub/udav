import type { Game } from "../native/mini-battle";
import type { WebBattleSize } from "./WebBattlePreview";

type Phase = "wait" | "signal" | "watch" | "input" | "resolved" | "finished";
export type BotGameState = {
  phase: Phase; round: number; total: number; length: number; lit: number | null;
  scores: number[]; entered: number[]; locked: boolean; message: string; winner: number | null;
};

export function startBotGame(game: Game, capacity: WebBattleSize, publish: (state: BotGameState) => void) {
  const total = game === "shake" ? 1 : capacity === 2 ? 3 : 5;
  const zeros = () => Array<number>(capacity).fill(0);
  const rivals = Array.from({ length: capacity - 1 }, (_, index) => index + 1);
  const timers = new Set<ReturnType<typeof setTimeout>>();
  let state: BotGameState = { phase: "wait", round: 1, total, length: 0, lit: null,
    scores: zeros(), entered: zeros(), locked: false, message: "", winner: null };
  let sequence: number[] = [];
  let lastShake = -Infinity;

  function change(update: Partial<BotGameState>) {
    state = { ...state, ...update };
    publish(state);
  }

  function after(ms: number, run: () => void) {
    const timer = setTimeout(() => { timers.delete(timer); run(); }, ms);
    timers.add(timer);
  }

  function dispose() {
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
  }

  function finish(scores: number[]) {
    dispose();
    const best = Math.max(...scores);
    const tied = scores.map((score, seat) => score === best ? seat : -1).filter(seat => seat !== -1);
    change({ phase: "finished", scores, lit: null, winner: tied.length === 1 ? tied[0] : null });
  }

  function scoreRound(seat: number, message: string) {
    dispose();
    const scores = state.scores.map((score, index) => score + Number(index === seat));
    if (state.round === total || (capacity === 2 && scores[seat] === 2)) { finish(scores); return; }
    change({ phase: "resolved", scores, message, lit: null });
    after(1000, () => startRound(state.round + 1));
  }

  function startRound(round: number) {
    const length = Math.min(5, round + 2);
    change({ phase: game === "reaction" ? "wait" : "watch", round, length, lit: null, entered: zeros(), locked: false, message: "" });
    if (game === "reaction") {
      after(1000 + Math.random() * 1500, () => {
        change({ phase: "signal" });
        for (const seat of rivals) after(370 + Math.random() * 370, () => scoreRound(seat, `Бот ${seat} нажал первым`));
      });
      return;
    }

    sequence = Array.from({ length }, () => 1 + Math.floor(Math.random() * 4));
    sequence.forEach((value, index) => {
      after(450 + 650 * index, () => change({ lit: value }));
      after(900 + 650 * index, () => change({ lit: null }));
    });
    after(450 + 650 * length, () => {
      change({ phase: "input" });
      for (const seat of rivals) {
        const step = 530 + Math.random() * 360;
        sequence.forEach((_, index) => after(680 + step * (index + 1), () => {
          if (index + 1 === length) scoreRound(seat, `Бот ${seat} повторил первым`);
          else change({ entered: state.entered.map((value, player) => player === seat ? index + 1 : value) });
        }));
      }
    });
  }

  function shake(seat: number, amount: number) {
    const scores = state.scores.map((score, index) => index === seat ? Math.min(100, score + amount) : score);
    if (scores[seat] === 100) finish(scores);
    else change({ scores });
  }

  if (game === "shake") {
    change({ phase: "signal" });
    function botShake(seat: number) {
      after(520 + Math.random() * 310, () => {
        shake(seat, 3 + Math.floor(Math.random() * 3));
        if (state.phase !== "finished") botShake(seat);
      });
    }
    rivals.forEach(botShake);
  } else startRound(1);

  return {
    dispose,
    press(value?: number) {
      if (state.phase === "finished" || state.phase === "resolved") return;
      if (game === "shake") {
        const now = performance.now();
        if (now - lastShake < 110) return;
        lastShake = now;
        shake(0, 7);
        return;
      }
      if (game === "reaction") {
        if (state.phase === "wait") scoreRound(1 + Math.floor(Math.random() * rivals.length), "Фальстарт");
        else if (state.phase === "signal") scoreRound(0, "Ты нажал первым!");
        return;
      }
      if (state.phase !== "input" || state.locked) return;
      if (value !== sequence[state.entered[0]]) {
        change({ locked: true, message: "Неверная цифра" });
      } else if (state.entered[0] + 1 === state.length) {
        scoreRound(0, "Всё верно!");
      } else {
        change({ entered: state.entered.map((count, seat) => seat === 0 ? count + 1 : count) });
      }
    },
  };
}
