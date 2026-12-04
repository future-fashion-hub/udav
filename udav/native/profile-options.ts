export const profileAvatars = [
  { art: "avatar-me", label: "Классика" },
  { art: "sticker-0", label: "Шериф" },
  { art: "sticker-1", label: "Удав в шоке" },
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
export const defaultProfile = {
  name: "Данила",
  bio: "Спокоен как удав. Пока не начался батл.",
  avatar: 0,
  status: 0,
};
export type ProfileSettings = typeof defaultProfile;
export const initialProfileRegistration = { ...defaultProfile, name: "", bio: "" };

export function readProfile(value: string | null): typeof defaultProfile {
  try {
    const saved: Partial<typeof defaultProfile> | null = value ? JSON.parse(value) : null;
    if (!saved) return defaultProfile;
    return {
      name: typeof saved.name === "string" && saved.name.trim() ? saved.name.trim().slice(0, 24) : defaultProfile.name,
      bio: typeof saved.bio === "string" ? saved.bio.slice(0, 100) : defaultProfile.bio,
      avatar: typeof saved.avatar === "number" && profileAvatars[saved.avatar] ? saved.avatar : defaultProfile.avatar,
      status: typeof saved.status === "number" && profileStatuses[saved.status] ? saved.status : defaultProfile.status,
    };
  } catch {
    return defaultProfile;
  }
}
