import { useCallback, useEffect, useRef, useState } from "react";
import { games } from "./mini-battle";
import { profileAvatars } from "./profile-options";
import { resolveAvatarUrl } from "./profile-upload";
import { onlineError, RealtimeApiError, type Achievement, type AvatarReference, type CursorPage, type HistoryEntry, type RankEntry, type RankPage, type RealtimeApi } from "./realtime-api";

function useResource<T>(load: (() => Promise<T>) | undefined, revision: string | number) {
  const [data, setData] = useState<T>();
  const [settled, setSettled] = useState<{ load: () => Promise<T>; revision: string | number; error: string }>();
  const generation = useRef<{ valid: boolean } | null>(null);
  useEffect(() => {
    if (!load) return;
    const request = { valid: true };
    generation.current = request;
    void load().then(value => {
      if (!request.valid) return;
      setData(value);
      setSettled({ load, revision, error: "" });
    }).catch(error => {
      if (request.valid) setSettled({ load, revision, error: onlineError(error) });
    });
    return () => { request.valid = false; };
  }, [load, revision]);
  const isCurrent = settled?.load === load && settled?.revision === revision;
  return { data: load ? data : undefined, setData, error: isCurrent ? settled.error : "", busy: !!load && !isCurrent, generation };
}

function usePage<T, P extends CursorPage<T>>(load: ((cursor?: string) => Promise<P>) | undefined, revision: string, key: (item: T) => string) {
  const resource = useResource(load, revision);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<{ revision: string; message: string }>();
  const pendingRef = useRef(false);
  async function more() {
    const cursor = resource.data?.nextCursor;
    if (!load || !cursor || resource.busy || pendingRef.current) return;
    const request = resource.generation.current;
    pendingRef.current = true;
    setPending(true);
    setFailure(undefined);
    try {
      const next = await load(cursor);
      if (!request?.valid) return;
      resource.setData(current => {
        if (!current) return next;
        const items = new Map(current.items.map(item => [key(item), item]));
        for (const item of next.items) items.set(key(item), item);
        return { ...next, items: [...items.values()] };
      });
    } catch (error) {
      if (request?.valid) setFailure({ revision, message: onlineError(error) });
    } finally { pendingRef.current = false; setPending(false); }
  }
  return { ...resource, error: resource.error || (failure?.revision === revision ? failure.message : ""), pending, more };
}

export function useOnlineProgress(api: RealtimeApi | undefined, accountKnown: boolean, screen: string, catalog: readonly { art: string }[]) {
  const [revision, setRevision] = useState(0);
  const [collectionRevision, setCollectionRevision] = useState(0);
  const [hasResult, setHasResult] = useState(false);
  const [savingPins, setSavingPins] = useState(false);
  const saved = useRef(false);
  const lastResult = useRef("");
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const enabled = !!api && (accountKnown || hasResult);
  const scope = `${revision}:${screen}`;
  const profile = useResource(enabled ? api?.getProfile : undefined, scope);
  const collection = useResource(enabled ? api?.achievements : undefined, `${scope}:${collectionRevision}`);
  const rank = usePage<RankEntry, RankPage>(enabled ? api?.leaderboard : undefined, scope, item => item.userId);
  const history = usePage<HistoryEntry, CursorPage<HistoryEntry>>(enabled ? api?.history : undefined, scope, item => item.id);
  const refresh = useCallback(() => setRevision(value => value + 1), []);
  useEffect(() => () => { timers.current.forEach(clearTimeout); }, []);
  const afterBattle = useCallback((id: string) => {
    if (lastResult.current === id) return;
    lastResult.current = id;
    setHasResult(true);
    refresh();
    timers.current.forEach(clearTimeout);
    timers.current = [2500, 7000].map(delay => setTimeout(() => setCollectionRevision(value => value + 1), delay));
  }, [refresh]);

  const items = collection.data?.items;
  const achievements = catalog.map(local => items?.find(item => item.art === local.art));
  const showcasePins = (ids?: string[]) => (ids ?? []).map(id => achievements.findIndex(item => item?.achievementId === id)).filter(index => index >= 0);
  const pins = showcasePins(collection.data?.showcase.achievementIds);

  async function togglePin(index: number) {
    const achievement = achievements[index];
    const data = collection.data;
    if (!api || !data || achievement?.state !== "unlocked" || saved.current) return "";
    const { achievementIds, version } = data.showcase;
    const id = achievement.achievementId;
    const next = achievementIds.includes(id) ? achievementIds.filter(item => item !== id) : [...achievementIds, id];
    if (next.length > 3) return "На витрине только 3 места. Сними один стикер.";
    saved.current = true;
    setSavingPins(true);
    try {
      const showcase = await api.updateShowcase({ achievementIds: next, version });
      collection.setData(current => current && current.showcase.version <= showcase.version ? { ...current, showcase } : current);
      setCollectionRevision(value => value + 1);
      return "";
    } catch (error) {
      if (error instanceof RealtimeApiError && error.code === "SHOWCASE_VERSION_CONFLICT") setCollectionRevision(value => value + 1);
      return onlineError(error);
    } finally { saved.current = false; setSavingPins(false); }
  }

  const rows = rank.data?.items ?? [];
  const self = rank.data?.self;
  const rankedRows = self && !rows.some(row => row.userId === self.userId) ? [...rows, self] : rows;
  return { enabled, profile, collection, rank, history, rankedRows, self, achievements, pins, showcasePins, savingPins, togglePin, refresh, afterBattle };
}

export function progressAvatar(avatar: AvatarReference, origin: string) {
  return { url: resolveAvatarUrl(avatar.avatarUrl, origin), builtin: profileAvatars.findIndex(item => item.assetId === avatar.avatarAssetId) };
}

export function historyLabel(item: HistoryEntry) {
  const opponents = item.opponents?.length ? item.opponents : item.opponent ? [item.opponent] : [];
  const outcome = { win: "Победа", loss: "Поражение", draw: "Ничья", canceled: "Отменён" }[item.outcome];
  const date = new Date(item.finishedAt).toLocaleString("ru", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  return { opponent: opponents.map(player => player.name?.trim() || "Соперник").join(", ") || "Соперник",
    detail: [outcome, games.find(game => game.id === item.game)?.name, date].filter(Boolean).join(" · "), avatar: opponents[0] };
}

export function usePublicProgress(api: RealtimeApi, id?: string) {
  const load = useCallback(async () => id ? api.publicProfile(id) : undefined, [api, id]);
  const resource = useResource(id ? load : undefined, 0);
  return { ...resource, data: resource.data?.id === id ? resource.data : undefined };
}

export function achievementProgress(item?: Achievement) {
  if (!item) return "";
  const status = { unlocked: "Открыто", locked: "Закрыто", unavailable: "Недоступно" }[item.state];
  return item.target > 0 ? `${status} · ${item.current}/${item.target}` : status;
}
