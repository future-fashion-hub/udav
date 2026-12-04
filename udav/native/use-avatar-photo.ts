import { useRef, useState } from "react";
import { launchImageLibraryAsync } from "expo-image-picker";
import { avatarValidation, type AvatarSelection } from "./profile-upload";

export function useAvatarPhoto() {
  const [photo, setPhoto] = useState<AvatarSelection>();
  const [error, setError] = useState("");
  const [picking, setPicking] = useState(false);
  const request = useRef(0);

  function clear() {
    request.current++;
    setPhoto(undefined);
    setError("");
    setPicking(false);
  }

  async function pick() {
    const id = ++request.current;
    setPicking(true);
    setError("");
    try {
      const { assets, canceled } = await launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1 });
      if (canceled || id !== request.current) return;
      const image = assets[0];
      const contentType = image.mimeType ?? "";
      const sizeBytes = image.fileSize ?? 0;
      const invalid = avatarValidation(contentType, sizeBytes, image.width, image.height);
      if (invalid) { setError(invalid); return; }
      const file = { uri: image.uri, name: image.fileName ?? `avatar.${contentType.split("/")[1]}`, type: contentType };
      setPhoto({ contentType, sizeBytes, preview: image.uri, appendFile: data => data.append("file", file as unknown as Blob) });
    } catch { if (id === request.current) setError("Не удалось открыть галерею. Попробуй ещё раз."); }
    finally { if (id === request.current) setPicking(false); }
  }

  return { photo, error, picking, pick, clear };
}
