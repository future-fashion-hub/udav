import { useCallback, useEffect, useRef, useState } from "react";
import { scannedRoomCode } from "../native/room-qr";

export function RoomQrScanner({ onCode, onClose }: { onCode: (code: string) => void; onClose: () => void }) {
  const [notice, setNotice] = useState("Включаем камеру…");
  const video = useRef<HTMLVideoElement>(null);
  const callbacks = useRef({ onCode });
  const accepted = useRef(false);
  const active = useRef(false);
  useEffect(() => { callbacks.current = { onCode }; }, [onCode]);

  const read = useCallback((value: string) => {
    if (accepted.current || !active.current) return;
    const code = scannedRoomCode(value);
    if (!code) { setNotice("Это не QR-код комнаты УДАВ. Наведи камеру на код из лобби."); return; }
    accepted.current = true;
    callbacks.current.onCode(code);
  }, []);

  useEffect(() => {
    active.current = true;
    let disposed = false;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    const player = video.current;
    async function start() {
      if (!navigator.mediaDevices?.getUserMedia || !player) {
        setNotice("Камера недоступна. Выбери изображение с QR или введи код вручную.");
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" } } });
        if (disposed) { stream.getTracks().forEach(track => track.stop()); return; }
        player.srcObject = stream;
        await player.play();
        const { default: decode } = await import("jsqr");
        if (disposed) return;
        const canvas = document.createElement("canvas");
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) throw new Error("Camera decoding is unavailable");
        setNotice("Наведи камеру на QR-код комнаты.");
        timer = setInterval(() => {
          if (!player.videoWidth || accepted.current || document.hidden) return;
          const scale = Math.min(1, 640 / Math.max(player.videoWidth, player.videoHeight));
          canvas.width = Math.round(player.videoWidth * scale);
          canvas.height = Math.round(player.videoHeight * scale);
          context.drawImage(player, 0, 0, canvas.width, canvas.height);
          const image = context.getImageData(0, 0, canvas.width, canvas.height);
          const result = decode(image.data, image.width, image.height, { inversionAttempts: "dontInvert" });
          if (result) read(result.data);
        }, 150);
      } catch {
        stream?.getTracks().forEach(track => track.stop());
        if (!disposed) setNotice("Не удалось открыть камеру. Выбери изображение с QR или введи код вручную.");
      }
    }
    void start();
    return () => {
      disposed = true;
      active.current = false;
      clearInterval(timer);
      stream?.getTracks().forEach(track => track.stop());
      if (player) player.srcObject = null;
    };
  }, [read]);

  async function readImage(file: File) {
    try {
      const { default: decode } = await import("jsqr");
      const image = await createImageBitmap(file);
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 1200 / Math.max(image.width, image.height));
      canvas.width = Math.round(image.width * scale);
      canvas.height = Math.round(image.height * scale);
      const context = canvas.getContext("2d");
      context?.drawImage(image, 0, 0, canvas.width, canvas.height);
      image.close();
      if (!context) throw new Error("QR decoding is unavailable");
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
      const result = decode(data, canvas.width, canvas.height);
      if (result) read(result.data);
      else if (active.current) setNotice("QR-код не найден. Выбери другое изображение.");
    } catch { if (active.current) setNotice("Не удалось прочитать изображение с QR-кодом."); }
  }

  return <div className="online-qr-scanner">
    <video ref={video} muted playsInline aria-label="Камера для сканирования QR" />
    <p className="online-note" role="status">{notice}</p>
    <label className="online-button is-outline online-qr-image">Выбрать изображение с QR
      <input type="file" accept="image/*" aria-label="Выбрать изображение с QR" onChange={event => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (file) void readImage(file);
      }} />
    </label>
    <button className="online-button is-outline" type="button" onClick={onClose}>Ввести код вручную</button>
  </div>;
}
