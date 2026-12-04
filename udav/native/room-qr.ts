import createQrCode from "qrcode-generator";

export function scannedRoomCode(value: string) {
  const code = value.trim().toUpperCase();
  return /^[A-Z2-7]{6}$/.test(code) ? code : undefined;
}

export function roomQr(code: string) {
  const payload = scannedRoomCode(code);
  if (!payload) return undefined;
  const qr = createQrCode(0, "M");
  qr.addData(payload, "Alphanumeric");
  qr.make();
  const size = qr.getModuleCount();
  const modules: string[] = [];
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (qr.isDark(row, col)) modules.push(`M${col + 4} ${row + 4}h1v1h-1z`);
    }
  }
  return { path: modules.join(""), size: size + 8 };
}
