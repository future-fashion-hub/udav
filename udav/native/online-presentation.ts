import type { Game } from "./mini-battle";
import type { Identity, Player, Result, Room, Snapshot } from "./realtime-api";

export const onlineLime = "#d6ff00";
export const onlineLilac = "#edcaf8";
export const onlineViolet = "#dd65ef";
export const onlinePaper = "#fcf6ed";
export const onlineInk = "#15110e";
export const seatColors = ["#e6bbf5", "#e7c7f5", "#ffe4ca", "#e6efb7"];
export const ringColors = [onlineLime, onlineViolet, "#df9bf5", "#e7b6f5"];
export const onlineDigits = [1, 2, 3, 4];
export const burstLimeMatrix = "1.04 0 0 0 0  1.24 0 0 0 0  0.02 0 0 0 0  0 0 0 1 0";
export const burstWidth = 1448;
export const burstHeight = 1086;
export const invitationMessage = (code: string) => `Залетай на батл в УДАВ! Открой «Пригласить друга» и введи код ${code}.`;
export const normalizeRoomCode = (value: string) => value.toUpperCase().replace(/[^A-Z2-7]/g, "").slice(0, 6);
export const defaultRoomCapacity = (game: Game, groupRounds: boolean) => game === "shake" || groupRounds ? 4 : 2;

export function onlineLitDigit(state: Snapshot | undefined, now: number) {
  const flash = state?.flash;
  return state?.roundPhase === "watch" && flash && flash.round === state.round
    && now >= Date.parse(flash.showAt) && now < Date.parse(flash.hideAt) ? flash.value : null;
}

export type OnlinePlayer = Player & {
  seat: number; local: boolean; creator: boolean; label: string; initial: string;
};

export function onlinePlayers(room: Room, players: Player[], self: Identity | undefined, result?: Result): OnlinePlayer[] {
  const roster = players.length ? players.map(player => player.userId) : room.playerIds;
  const ids = Array.from(new Set([...roster, ...(result?.players.map(player => player.userId) ?? [])]));
  return ids.map((userId, seat) => {
    const player = players.find(item => item.userId === userId);
    const final = result?.players.find(item => item.userId === userId);
    const local = userId === self?.userId;
    const name = (final?.name ?? player?.name)?.trim();
    return {
      userId, connected: false, ready: false, ...player, local, seat,
      avatarUrl: final?.avatarUrl ?? player?.avatarUrl, avatarAssetId: final?.avatarAssetId ?? player?.avatarAssetId,
      eliminated: final?.eliminated ?? player?.eliminated,
      creator: userId === room.playerIds[0], label: local ? "Ты" : name || `Игрок ${seat + 1}`,
      initial: local ? "Я" : Array.from(name || "")[0]?.toUpperCase() ?? String(seat + 1),
    };
  });
}

export function onlineStandings(result: Result, players: OnlinePlayer[]) {
  const scores = new Map(result.players.map(player => [player.userId, player.score]));
  const standings = players.filter(player => scores.has(player.userId)).map(player => ({
    player, score: scores.get(player.userId) ?? 0, winner: result.winnerId === player.userId,
    eliminated: !!player.eliminated && result.outcome !== "canceled",
  }));
  standings.sort((a, b) => Number(b.winner) - Number(a.winner) || Number(a.eliminated) - Number(b.eliminated)
    || b.score - a.score || a.player.seat - b.player.seat);
  let rank = 0;
  return standings.map((row, index) => {
    const previous = standings[index - 1];
    if (!previous || previous.score !== row.score || previous.winner !== row.winner || previous.eliminated !== row.eliminated) rank = index + 1;
    return { ...row, rank: result.outcome === "canceled" ? null : rank,
      metric: result.game === "shake" ? `${Math.round(row.score)}%` : String(row.score) };
  });
}
