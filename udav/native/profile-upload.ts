import { profileAvatars, profileStatusIds, type ProfileSettings } from "./profile-options";
import { RealtimeApiError, type AvatarUpload, type ProfilePatch, type RealtimeApi } from "./realtime-api";

export const avatarFormats = ["image/jpeg", "image/png", "image/webp"];

export function avatarValidation(contentType: string, sizeBytes: number, width?: number, height?: number) {
  if (!avatarFormats.includes(contentType)) return "Выбери фото в формате JPEG, PNG или WebP.";
  if (!Number.isInteger(sizeBytes) || sizeBytes < 1) return "Не удалось прочитать файл. Выбери другое фото.";
  if (sizeBytes > 5 * 1024 * 1024) return "Размер фото должен быть не больше 5 МБ.";
  if (width !== undefined && height !== undefined && (Math.min(width, height) < 1 || Math.max(width, height) > 2048)) {
    return "Фото должно быть не больше 2048 × 2048 пикселей.";
  }
  return "";
}

export function resolveAvatarUrl(value: string | undefined, origin: string) {
  if (!value) return undefined;
  try {
    const url = new URL(value, origin);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : undefined;
  } catch { return undefined; }
}

export type AvatarSelection = {
  contentType: string; sizeBytes: number; preview: string; appendFile: (data: FormData) => void;
  transfer?: { form: AvatarUpload; uploaded: boolean; assetId?: string };
};

async function uploadAvatar(api: RealtimeApi, photo: AvatarSelection): Promise<string> {
  if (photo.transfer?.assetId) return photo.transfer.assetId;
  if (!photo.transfer || (!photo.transfer.uploaded && Date.parse(photo.transfer.form.expiresAt) <= Date.now())) {
    photo.transfer = { form: await api.createAvatarUpload(photo.contentType, photo.sizeBytes), uploaded: false };
  }
  const transfer = photo.transfer;
  if (!transfer.uploaded) {
    const data = new FormData();
    for (const [key, value] of Object.entries(transfer.form.fields)) data.append(key, value);
    photo.appendFile(data);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45000);
    try {
      const response = await fetch(transfer.form.url, { method: "POST", body: data, credentials: "omit", signal: controller.signal });
      if (!response.ok) {
        const details = await response.text().catch(() => "");
        if (Date.parse(transfer.form.expiresAt) <= Date.now() || /ExpiredToken|Request has expired/i.test(details)) {
          throw new RealtimeApiError(409, "AVATAR_UPLOAD_EXPIRED");
        }
        throw new RealtimeApiError(response.status, "AVATAR_STORAGE_REJECTED");
      }
      transfer.uploaded = true;
    } finally { clearTimeout(timer); }
  }
  for (let attempt = 0; ; attempt++) {
    try {
      const result = await api.confirmAvatarUpload(transfer.form.uploadId);
      transfer.assetId = result.assetId;
      return result.assetId;
    } catch (error) {
      if (!(error instanceof RealtimeApiError) || error.code !== "AVATAR_UPLOAD_CONFIRMING" || attempt >= 2) throw error;
      await new Promise(resolve => setTimeout(resolve, 600));
    }
  }
}

async function selectedAsset(api: RealtimeApi, photo: AvatarSelection) {
  try { return await uploadAvatar(api, photo); }
  catch (error) {
    if (!(error instanceof RealtimeApiError)) throw error;
    const formExpired = photo.transfer && Date.parse(photo.transfer.form.expiresAt) <= Date.now();
    if (error.code !== "AVATAR_UPLOAD_EXPIRED" && !(formExpired && error.code === "AVATAR_UPLOAD_NOT_FOUND")) throw error;
    photo.transfer = undefined;
    return uploadAvatar(api, photo);
  }
}

export async function saveOnlineProfile(api: RealtimeApi, draft: ProfileSettings, previous?: ProfileSettings, photo?: AvatarSelection) {
  let profile = await api.getProfile();
  // The earlier server exposed the guest profile read-only.
  if (profile.statusId === undefined && photo) throw new RealtimeApiError(404, "AVATAR_UPLOAD_UNAVAILABLE");
  let settings = { ...draft, name: draft.name.trim() };
  if (profile.statusId !== undefined) {
    const patch: ProfilePatch = {};
    if (!previous || settings.name !== previous.name) patch.name = settings.name;
    if (!previous || settings.bio !== previous.bio) patch.bio = settings.bio;
    if (!previous || settings.status !== previous.status) patch.statusId = profileStatusIds[settings.status];
    if (photo) patch.avatarAssetId = await selectedAsset(api, photo);
    else if (!previous || settings.avatar !== previous.avatar || settings.avatarAssetId !== previous.avatarAssetId) {
      patch.avatarAssetId = settings.avatarAssetId === undefined ? profileAvatars[settings.avatar].assetId : settings.avatarAssetId;
    }
    if (Object.keys(patch).length) {
      try { profile = await api.updateProfile(profile.version, patch); }
      catch (error) {
        if (!(error instanceof RealtimeApiError) || error.code !== "PROFILE_VERSION_CONFLICT") throw error;
        const fresh = await api.getProfile();
        if (fresh.id !== profile.id) throw new RealtimeApiError(401, "SESSION_CHANGED");
        profile = await api.updateProfile(fresh.version, patch);
      }
    }
    settings = {
      name: profile.name, bio: profile.bio,
      avatar: Math.max(0, profileAvatars.findIndex(item => item.assetId === profile.avatarAssetId)),
      status: Math.max(0, profileStatusIds.findIndex(id => id === profile.statusId)),
      avatarAssetId: profile.avatarAssetId,
      avatarUrl: resolveAvatarUrl(profile.avatarUrl, api.origin),
    };
  }
  return { settings, identity: { userId: profile.id, name: profile.name, rating: profile.rating } };
}
