export const profileAvatars = [
  { art: "avatar-me", label: "Классика", assetId: "2c18e6bb-f790-5fec-97d4-63de4d3c28eb" },
  { art: "sticker-0", label: "Шериф", assetId: "b18bb3e4-7cac-5f22-ac54-9d5d1faaf6b2" },
  { art: "sticker-1", label: "Удав в шоке", assetId: "314165e2-07d6-532c-8361-50001e81c3f7" },
] as const;

export const profileStatuses = [
  "Тот ещё удав",
  "Трясу, пока не отпустит",
  "Быстрее собственного хвоста",
  "Всё помню. Почти.",
  "Спокоен до первого батла",
  "Уполз за реваншем",
] as const;

export const profileStorageKey = "udav.profile.v1";
export const profileStatusIds = ["real-udav", "shake", "fast", "memory", "calm", "rematch"] as const;
export const defaultProfile = {
  name: "Данила",
  bio: "Спокоен как удав. Пока не начался батл.",
  avatar: 0,
  status: 0,
};
export type ProfileSettings = typeof defaultProfile & { avatarAssetId?: string | null; avatarUrl?: string };
export const initialProfileRegistration = { ...defaultProfile, name: "", bio: "" };

export function readProfile(value: string | null): ProfileSettings {
  try {
    const saved: Partial<ProfileSettings> | null = value ? JSON.parse(value) : null;
    if (!saved) return defaultProfile;
    return {
      name: typeof saved.name === "string" && saved.name.trim() ? saved.name.trim().slice(0, 24) : defaultProfile.name,
      bio: typeof saved.bio === "string" ? saved.bio.slice(0, 100) : defaultProfile.bio,
      avatar: typeof saved.avatar === "number" && profileAvatars[saved.avatar] ? saved.avatar : defaultProfile.avatar,
      avatarAssetId: typeof saved.avatarAssetId === "string" || saved.avatarAssetId === null ? saved.avatarAssetId : undefined,
      avatarUrl: typeof saved.avatarUrl === "string" ? saved.avatarUrl : undefined,
      status: typeof saved.status === "number" && profileStatuses[saved.status] ? saved.status : defaultProfile.status,
    };
  } catch {
    return defaultProfile;
  }
}
