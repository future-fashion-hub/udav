import { useEffect, useRef, useState } from "react";
import { avatarValidation, type AvatarSelection } from "../native/profile-upload";

export function useAvatarPhoto() {
  const [photo, setPhoto] = useState<AvatarSelection>();
  const [error, setError] = useState("");
  const [picking, setPicking] = useState(false);
  const request = useRef(0);

  useEffect(() => {
    if (!photo) return;
    return () => URL.revokeObjectURL(photo.preview);
  }, [photo]);

  function clear() {
    request.current++;
    setPhoto(undefined);
    setError("");
    setPicking(false);
  }

  async function pick(file: File) {
    const id = ++request.current;
    setError("");
    const invalid = avatarValidation(file.type, file.size);
    if (invalid) { setPicking(false); setError(invalid); return; }
    setPicking(true);
    const preview = URL.createObjectURL(file);
    let keep = false;
    try {
      const image = new Image();
      image.src = preview;
      await image.decode();
      if (id !== request.current) return;
      const invalidDimensions = avatarValidation(file.type, file.size, image.naturalWidth, image.naturalHeight);
      if (invalidDimensions) { setError(invalidDimensions); return; }
      keep = true;
      setPhoto({ contentType: file.type, sizeBytes: file.size, preview, appendFile: data => data.append("file", file) });
    } catch { if (id === request.current) setError("Не удалось открыть фото. Выбери другой файл."); }
    finally {
      if (!keep) URL.revokeObjectURL(preview);
      if (id === request.current) setPicking(false);
    }
  }

  return { photo, error, picking, pick, clear };
}
