import type { Game } from "./mini-battle";

export type Storage = {
  read: () => Promise<string | null>;
  write: (value: string | null) => Promise<void>;
};

export type Identity = { userId: string; name: string; rating: number };
export type AvatarReference = { avatarAssetId?: string | null; avatarUrl?: string };
export type PublicProfile = AvatarReference & { id: string; name: string; bio: string; statusId?: string | null; rating: number;
  stats?: { wins: number; losses: number; draws: number; total: number }; showcase?: string[] };
export type Profile = PublicProfile & { version: number };
export type BattleMode = "friendly" | "ranked";
export type CursorPage<T> = { items: T[]; nextCursor: string | null };
export type RankEntry = AvatarReference & { userId: string; name: string; rating: number; rank: number };
export type RankPage = CursorPage<RankEntry> & { self: RankEntry };
export type HistoryOpponent = AvatarReference & { userId: string; name?: string };
export type HistoryEntry = { id: string; game: Game; mode: BattleMode; outcome: "win" | "loss" | "draw" | "canceled";
  finishedAt: string; score: number; ratingDelta: number; opponent: HistoryOpponent | null; opponents: HistoryOpponent[] };
export type Achievement = { achievementId: string; name: string; description: string; art: string;
  state: "locked" | "unlocked" | "unavailable"; current: number; target: number; unlockedAt: string | null };
export type Showcase = { achievementIds: string[]; version: number };
export type AchievementCollection = { items: Achievement[]; showcase: Showcase };
export type ProfilePatch = Partial<Pick<Profile, "name" | "bio" | "avatarAssetId" | "statusId">>;
export type AvatarUpload = { uploadId: string; url: string; fields: Record<string, string>; expiresAt: string };
type Session = Identity & { accessToken: string; accessExpiresAt: string; refreshToken?: string };
type SessionRecord = { refreshToken?: string; refreshKey?: string; refreshAt?: number; guestKey?: string; guestAt?: number };
export type Room = {
  battleId: string; code: string; expiresAt: string; game: Game; mode: BattleMode;
  rulesVersion: number; capacity?: number; playerIds: string[];
};
export type Player = {
  userId: string; connected: boolean; ready: boolean; progress?: number; entered?: number; score?: number;
  eliminated?: boolean; roundEligible?: boolean; name?: string; avatarUrl?: string; avatarAssetId?: string | null;
};
export type Flash = { round: number; index: number; value: number; showAt: string; hideAt: string };
export type Snapshot = {
  game: Game; mode: BattleMode; rulesVersion: number; phase: "waiting" | "countdown" | "active" | "finished";
  startsAt?: string; capacity?: number; players: Player[]; lastAcceptedClientSeq: number;
  round?: number; roundLimit?: number; roundPhase?: "wait" | "signal" | "watch" | "input" | "resolved" | "finished";
  phaseEndsAt?: string; length?: number; flash?: Flash;
};
export type Result = {
  resultId: string; outcome: "win" | "draw" | "canceled"; winnerId: string | null;
  finishReason: string; finishedAt: string; game: Game; mode?: BattleMode; rulesVersion?: number;
  players: {
    userId: string; score: number; ratingBefore: number; ratingAfter: number; ratingDelta: number;
    eliminated?: boolean; name?: string; avatarUrl?: string; avatarAssetId?: string | null;
  }[];
};
export type Battle = Room & { state: Snapshot; result?: Result; serverTime: string; serverSeq: number };

export class RealtimeApiError extends Error {
  constructor(readonly status: number, readonly code: string, readonly requestId?: string) {
    super(code);
  }
}

type ApiOptions = {
  origin: string;
  platform: "android" | "web";
  uuid: () => string;
  sessionStorage: Storage;
  request?: typeof fetch;
  openSocket?: (url: string) => WebSocket;
  serializeAuth?: <T>(task: () => Promise<T>) => Promise<T>;
};
type RequestOptions = { method?: string; body?: object; key?: string; token?: string; timeout?: number };

export function createRealtimeApi(options: ApiOptions) {
  const { origin, platform, uuid, sessionStorage } = options;
  const request = options.request ?? fetch;
  const openSocket = options.openSocket ?? (url => new WebSocket(url));
  const serializeAuth = options.serializeAuth ?? (task => task());
  let session: Session | undefined;
  let authenticating: Promise<Session> | undefined;
  let record: SessionRecord | undefined;
  let identity: Identity | undefined;
  let expired = false;
  const sessionListeners = new Set<() => void>();
  function setExpired(value: boolean) {
    if (expired === value) return;
    expired = value;
    sessionListeners.forEach(listener => listener());
  }

  async function raw<T>(path: string, { method = "GET", body, key, token, timeout = 5000 }: RequestOptions = {}) {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (body) headers["Content-Type"] = "application/json";
    if (key) headers["Idempotency-Key"] = key;
    if (token) headers.Authorization = `Bearer ${token}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const response = await request(origin + path, {
        method, headers, signal: controller.signal, credentials: platform === "web" ? "same-origin" : "omit",
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (response.status === 204) return undefined as T;
      const data = await response.json().catch(() => null);
      if (!response.ok || !data) {
        throw new RealtimeApiError(response.status, data?.error?.code ?? "API_ERROR",
          data?.error?.requestId ?? response.headers.get("X-Request-Id") ?? undefined);
      }
      return data as T;
    } finally {
      clearTimeout(timer);
    }
  }

  async function save(next: SessionRecord) {
    await sessionStorage.write(JSON.stringify(next));
    record = next;
  }

  async function establishSession(allowGuest: boolean): Promise<Session> {
    const saved = await sessionStorage.read();
    record = saved ? JSON.parse(saved) as SessionRecord : {};
    let next: Session | undefined;
    if (platform === "web" || record.refreshToken) {
      if (!record.refreshKey) await save({ ...record, refreshKey: uuid(), refreshAt: Date.now() });
      try {
        next = await raw<Session>("/v1/auth/refresh", {
          method: "POST", key: record.refreshKey,
          body: { client: platform, refreshToken: record.refreshToken },
        });
      } catch (error) {
        if (!(error instanceof RealtimeApiError)) throw error;
        if (error.code === "REFRESH_RETRY_UNAVAILABLE" && platform === "web"
          && Date.now() - (record.refreshAt ?? 0) >= 60000) {
          await save({ ...record, refreshKey: undefined, refreshAt: undefined });
          return establishSession(allowGuest);
        }
        if (!["INVALID_REFRESH_TOKEN", "REFRESH_TOKEN_REUSED", "REFRESH_RETRY_UNAVAILABLE"].includes(error.code)) throw error;
        if (platform === "android") {
          setExpired(true);
          throw new RealtimeApiError(401, "SESSION_EXPIRED");
        }
        await save({ guestKey: record.guestKey, guestAt: record.guestAt });
      }
    }
    if (!next) {
      if (!allowGuest) throw new RealtimeApiError(401, "GUEST_REQUIRED");
      const now = Date.now();
      if (!record.guestKey || now - (record.guestAt ?? 0) >= 590000) {
        await save({ ...record, guestKey: uuid(), guestAt: now });
      }
      next = await raw<Session>("/v1/auth/guest", {
        method: "POST", key: record.guestKey, body: { client: platform },
      });
    }
    const { userId, name, rating, accessToken, accessExpiresAt, refreshToken } = next;
    if (!userId || typeof name !== "string" || !Number.isFinite(rating) || !accessToken
      || !Number.isFinite(Date.parse(accessExpiresAt)) || (platform === "android" && !refreshToken)) {
      throw new RealtimeApiError(0, "INVALID_SESSION");
    }
    await save({ refreshToken });
    identity = { userId, name, rating };
    session = { ...identity, accessToken, accessExpiresAt };
    return session;
  }

  async function authenticate(allowGuest = platform === "web") {
    if (expired) throw new RealtimeApiError(401, "SESSION_EXPIRED");
    if (session && Date.parse(session.accessExpiresAt) > Date.now() + 15000) return session;
    authenticating ??= serializeAuth(() => establishSession(allowGuest)).finally(() => { authenticating = undefined; });
    try { return await authenticating; }
    catch (error) {
      if (!allowGuest || !(error instanceof RealtimeApiError) || error.code !== "GUEST_REQUIRED") throw error;
      authenticating ??= serializeAuth(() => establishSession(true)).finally(() => { authenticating = undefined; });
      return authenticating;
    }
  }

  async function authorized<T>(path: string, config?: RequestOptions, allowGuest?: boolean) {
    const initial = await authenticate(allowGuest);
    try {
      return await raw<T>(path, { ...config, token: initial.accessToken });
    } catch (error) {
      if (!(error instanceof RealtimeApiError) || error.status !== 401) throw error;
      if (session === initial) session = undefined;
      const replacement = await authenticate();
      if (initial.userId !== replacement.userId) throw new RealtimeApiError(401, "SESSION_CHANGED");
      return raw<T>(path, { ...config, token: replacement.accessToken });
    }
  }

  function rememberProfile(profile: Profile) {
    identity = { userId: profile.id, name: profile.name, rating: profile.rating };
    return profile;
  }

  const getProfile = async () => rememberProfile(await authorized<Profile>("/v1/me"));
  const pageQuery = (cursor?: string) => `?limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;

  return {
    origin,
    uuid,
    identity: () => identity,
    sessionExpired: () => expired,
    subscribeSession: (listener: () => void) => {
      sessionListeners.add(listener);
      return () => { sessionListeners.delete(listener); };
    },
    startGuest: async () => { await authenticate(true); },
    async replaceGuest() {
      if (!expired) return;
      const stored = await sessionStorage.read();
      if (stored && (JSON.parse(stored) as SessionRecord).refreshToken) await sessionStorage.write(null);
      session = undefined;
      identity = undefined;
      await serializeAuth(() => establishSession(true));
      setExpired(false);
    },
    async hasSavedSession() {
      if (session) return true;
      const saved = await sessionStorage.read();
      if (!saved) return false;
      const stored = JSON.parse(saved) as SessionRecord;
      return platform === "android" ? !!stored.refreshToken : !stored.guestKey;
    },
    async profile() {
      const { id, name, rating } = await getProfile();
      return { userId: id, name, rating };
    },
    getProfile,
    publicProfile: (id: string) => authorized<PublicProfile>(`/v1/users/${encodeURIComponent(id)}`),
    leaderboard: (cursor?: string) => authorized<RankPage>(`/v1/leaderboard${pageQuery(cursor)}`),
    history: (cursor?: string) => authorized<CursorPage<HistoryEntry>>(`/v1/me/battles${pageQuery(cursor)}`),
    achievements: () => authorized<AchievementCollection>("/v1/me/achievements"),
    updateShowcase: (body: Showcase) => authorized<Showcase>("/v1/me/showcase", { method: "PUT", body }),
    async updateProfile(version: number, patch: ProfilePatch) {
      return rememberProfile(await authorized<Profile>("/v1/me", { method: "PATCH", body: { ...patch, version } }));
    },
    createAvatarUpload: (contentType: string, sizeBytes: number) =>
      authorized<AvatarUpload>("/v1/me/avatar-uploads", { method: "POST", body: { contentType, sizeBytes } }),
    confirmAvatarUpload: (id: string) => authorized<{ assetId: string }>(
      `/v1/me/avatar-uploads/${encodeURIComponent(id)}/confirm`, { method: "POST", timeout: 15000 }),
    create: (game: Game, capacity: number, key: string) =>
      authorized<Room>("/v1/battle-codes", { method: "POST", body: { game, capacity }, key }, true),
    join: (code: string, key: string) => authorized<Room>("/v1/battle-codes/join", { method: "POST", body: { code }, key }, true),
    battle: (id: string) => authorized<Battle>(`/v1/battles/${encodeURIComponent(id)}`),
    ticket: () => authorized<{ ticket: string }>("/v1/realtime-ticket", { method: "POST", timeout: 3200 }),
    connect(ticket: string) {
      const socketOrigin = origin.replace(/^http/, "ws");
      return openSocket(`${socketOrigin}/v1/realtime?ticket=${encodeURIComponent(ticket)}`);
    },
  };
}

export type RealtimeApi = ReturnType<typeof createRealtimeApi>;

export function onlineError(error: unknown) {
  if (!(error instanceof RealtimeApiError)) return "Не удалось связаться с сервером. Попробуй ещё раз.";
  const messages: Record<string, string> = {
    ROOM_FULL: "Все места в комнате заняты. Введи другой код.",
    ROOM_NOT_FOUND: "Комната не найдена или срок кода истёк.",
    INVALID_ROOM_CODE: "Введи шесть символов от A до Z или от 2 до 7.",
    INVALID_ROOM_CAPACITY: "На этом сервере для игры недоступен такой размер комнаты.",
    IDEMPOTENCY_CONFLICT: "Параметры попытки изменились. Попробуй ещё раз.",
    PLAYER_ALREADY_CONNECTED: "Этот аккаунт уже играет через другое подключение.",
    BATTLE_PLAYER_BUSY: "Один из игроков уже участвует в другом батле.",
    BATTLE_SUBSCRIPTION_REQUIRED: "Подключение к комнате восстанавливается.",
    SESSION_CHANGED: "Сессия истекла. Открой новую комнату или войди по коду.",
    SESSION_EXPIRED: "Сессия истекла. Чтобы играть онлайн, создай новый гостевой аккаунт.",
    GUEST_REQUIRED: "Открой гостевой аккаунт, чтобы продолжить.",
    INVALID_AUTH_ORIGIN: "Этот адрес веб-приложения не разрешён сервером.",
    PROFILE_VERSION_CONFLICT: "Профиль обновился на другом устройстве. Нажми «Сохранить» ещё раз.",
    SHOWCASE_VERSION_CONFLICT: "Витрина обновилась. Проверь её и повтори выбор.",
    INVALID_AVATAR_IMAGE: "Фото не прошло проверку. Выбери другое изображение.",
    AVATAR_UPLOAD_LIMIT: "Пока нельзя загрузить ещё фото. Попробуй позже.",
    AVATAR_UPLOAD_EXPIRED: "Загрузка просрочена. Попробуй сохранить ещё раз.",
    AVATAR_UPLOAD_CONFIRMING: "Фото ещё проверяется. Попробуй сохранить ещё раз.",
    AVATAR_UPLOAD_UNAVAILABLE: "Загрузка фото пока недоступна на этом сервере. Можно выбрать готовый аватар.",
    AVATAR_STORAGE_REJECTED: "Не удалось загрузить фото. Попробуй ещё раз.",
    INVALID_PHASE: "Фаза игры уже сменилась.",
    INVALID_INDEX: "Ввод уже обновился. Продолжай с текущей цифры.",
    TOO_MANY_REQUESTS: "Слишком много запросов. Попробуй ещё раз через несколько секунд.",
  };
  return messages[error.code] ?? `Ошибка сервера (${error.code})${error.requestId ? ` · ${error.requestId}` : ""}`;
}
