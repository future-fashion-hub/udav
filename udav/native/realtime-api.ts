import type { Game } from "./mini-battle";

export type Storage = {
  read: () => Promise<string | null>;
  write: (value: string | null) => Promise<void>;
};

export type Identity = { userId: string; name: string; rating: number };
export type Profile = { id: string; name: string; bio: string; avatarAssetId: string | null; avatarUrl?: string; statusId?: string | null; rating: number; version: number };
export type ProfilePatch = Partial<Pick<Profile, "name" | "bio" | "avatarAssetId" | "statusId">>;
export type AvatarUpload = { uploadId: string; url: string; fields: Record<string, string>; expiresAt: string };
type Session = Identity & { accessToken: string; accessExpiresAt: string; refreshToken?: string };
type SessionRecord = { refreshToken?: string; refreshKey?: string; refreshAt?: number; guestKey?: string; guestAt?: number };
export type Room = {
  battleId: string; code: string; expiresAt: string; game: Game; mode: "friendly";
  rulesVersion: number; capacity?: number; playerIds: string[];
};
export type Player = {
  userId: string; connected: boolean; ready: boolean; progress?: number; entered?: number; score?: number;
  eliminated?: boolean; roundEligible?: boolean; name?: string; avatarUrl?: string; avatarAssetId?: string | null;
};
export type Flash = { round: number; index: number; value: number; showAt: string; hideAt: string };
export type Snapshot = {
  game: Game; mode: "friendly"; rulesVersion: number; phase: "waiting" | "countdown" | "active" | "finished";
  startsAt?: string; capacity?: number; players: Player[]; lastAcceptedClientSeq: number;
  round?: number; roundLimit?: number; roundPhase?: "wait" | "signal" | "watch" | "input" | "resolved" | "finished";
  phaseEndsAt?: string; length?: number; flash?: Flash;
};
export type Result = {
  resultId: string; outcome: "win" | "draw" | "canceled"; winnerId: string | null;
  finishReason: string; finishedAt: string; game: Game; rulesVersion?: number;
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

  async function establishSession(): Promise<Session> {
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
          return establishSession();
        }
        if (!["INVALID_REFRESH_TOKEN", "REFRESH_TOKEN_REUSED", "REFRESH_RETRY_UNAVAILABLE"].includes(error.code)) throw error;
        await save({ guestKey: record.guestKey, guestAt: record.guestAt });
      }
    }
    if (!next) {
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

  async function authenticate() {
    if (session && Date.parse(session.accessExpiresAt) > Date.now() + 15000) return session;
    authenticating ??= serializeAuth(establishSession).finally(() => { authenticating = undefined; });
    return authenticating;
  }

  async function authorized<T>(path: string, config?: RequestOptions) {
    const initial = await authenticate();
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

  return {
    origin,
    uuid,
    identity: () => identity,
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
    async updateProfile(version: number, patch: ProfilePatch) {
      return rememberProfile(await authorized<Profile>("/v1/me", { method: "PATCH", body: { ...patch, version } }));
    },
    createAvatarUpload: (contentType: string, sizeBytes: number) =>
      authorized<AvatarUpload>("/v1/me/avatar-uploads", { method: "POST", body: { contentType, sizeBytes } }),
    confirmAvatarUpload: (id: string) => authorized<{ assetId: string }>(
      `/v1/me/avatar-uploads/${encodeURIComponent(id)}/confirm`, { method: "POST", timeout: 15000 }),
    create: (game: Game, capacity: number, key: string) =>
      authorized<Room>("/v1/battle-codes", { method: "POST", body: { game, capacity }, key }),
    join: (code: string, key: string) => authorized<Room>("/v1/battle-codes/join", { method: "POST", body: { code }, key }),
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
    INVALID_AUTH_ORIGIN: "Этот адрес веб-приложения не разрешён сервером.",
    PROFILE_VERSION_CONFLICT: "Профиль обновился на другом устройстве. Нажми «Сохранить» ещё раз.",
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
