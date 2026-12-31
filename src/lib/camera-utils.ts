export interface VideoDeviceInfo {
  deviceId: string;
  label: string;
}

/**
 * Selects the primary 1x rear camera lens on multi-camera Android/Samsung Galaxy phones
 * (e.g. Samsung S26 Camera2 HAL labels like "camera2 0, facing back" vs ultrawide/telephoto/macro).
 */
export function pickPreferredRearCamera(devices: VideoDeviceInfo[]): string | null {
  if (!Array.isArray(devices) || devices.length === 0) return null;

  const nonFront = devices.filter((d) => !/front|user|selfie/i.test(d.label || ""));
  const pool = nonFront.length > 0 ? nonFront : devices;

  const scoreDevice = (device: VideoDeviceInfo, index: number): number => {
    const label = (device.label || "").toLowerCase();
    let score = 0;

    if (/back|rear|environment/.test(label)) score += 100;
    if (/main|wide(?!.*ultra)|standard|primary/.test(label)) score += 30;
    if (/ultra[\s-]?wide|0\.5x|0\.6x|super[\s-]?wide|macro|depth|tof|mono|infrared|\bir\b/.test(label)) {
      score -= 80;
    }
    if (/tele|zoom|periscope|3x|5x|10x/.test(label)) {
      score -= 60;
    }

    // Android Camera2 HAL: "camera2 0, facing back" is almost always the primary 1x Dual-Pixel AF lens
    const cam2Match = label.match(/camera2\s*(\d+)/);
    if (cam2Match) {
      const idx = Number(cam2Match[1]);
      if (idx === 0) score += 45;
      else score -= Math.min(idx * 10, 40);
    }

    // Slight preference for earlier device order on ties
    return score - index * 0.01;
  };

  let best = pool[0];
  let bestScore = scoreDevice(best, 0);
  for (let i = 1; i < pool.length; i += 1) {
    const s = scoreDevice(pool[i], i);
    if (s > bestScore) {
      bestScore = s;
      best = pool[i];
    }
  }
  return best.deviceId || null;
}

export function formatFriendlyCameraLabel(label: string, index: number): string {
  const lower = (label || "").toLowerCase();
  if (/front|user|selfie/.test(lower)) return `Front ${index + 1}`;
  if (/ultra[\s-]?wide|0\.5x|0\.6x/.test(lower)) return "Ultrawide";
  if (/tele|periscope|3x|5x|10x/.test(lower)) return "Telephoto";
  if (/macro/.test(lower)) return "Macro";
  const cam2Match = lower.match(/camera2\s*(\d+)/);
  if (cam2Match && cam2Match[1] === "0") return "Main Back";
  if (/back|rear|environment/.test(lower)) return index === 0 ? "Main Back" : `Back ${index + 1}`;
  return label || `Camera ${index + 1}`;
}

/**
 * Validates GS1 Mod-10 check digit for UPC-A (12), EAN-13 (13), EAN-8 (8), and GTIN-14 (14) barcodes
 * to reject noisy/partial frames from handheld camera scans.
 */
export function isValidGtinCheckDigit(raw: string): boolean {
  const digits = String(raw || "").replace(/\D+/g, "");
  if (![8, 12, 13, 14].includes(digits.length)) return false;

  let sum = 0;
  const payloadLen = digits.length - 1;
  for (let i = 0; i < payloadLen; i += 1) {
    const digit = Number(digits[payloadLen - 1 - i]);
    if (!Number.isFinite(digit)) return false;
    sum += i % 2 === 0 ? digit * 3 : digit;
  }
  const check = (10 - (sum % 10)) % 10;
  return check === Number(digits[payloadLen]);
}

/**
 * Resizes and compresses high-megapixel phone photos (e.g. Samsung S26 50MP/200MP)
 * while respecting EXIF portrait orientation so labels stay crisp and under 8 MB.
 */
export async function compressCameraPhoto(
  file: File,
  maxEdge = 2048,
  quality = 0.88
): Promise<File> {
  if (typeof window === "undefined" || !file.type.startsWith("image/")) {
    return file;
  }
  if (file.size <= 1.8 * 1024 * 1024 && file.type === "image/jpeg") {
    return file;
  }

  const outName = file.name.replace(/\.[^.]+$/, "") + ".jpg";

  // Prefer createImageBitmap with EXIF orientation preservation on modern Android Chrome / Samsung Internet
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      try {
        const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
        const width = Math.max(1, Math.round(bitmap.width * scale));
        const height = Math.max(1, Math.round(bitmap.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(bitmap, 0, 0, width, height);
          const blob = await new Promise<Blob | null>((resolve) =>
            canvas.toBlob(resolve, "image/jpeg", quality)
          );
          if (blob && blob.size > 0) {
            return new File([blob], outName, { type: "image/jpeg" });
          }
        }
      } finally {
        bitmap.close?.();
      }
    } catch {
      // Fall through to HTMLImageElement path
    }
  }

  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          resolve(file);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(objectUrl);
            if (!blob || blob.size === 0) {
              resolve(file);
              return;
            }
            resolve(new File([blob], outName, { type: "image/jpeg" }));
          },
          "image/jpeg",
          quality
        );
      } catch {
        URL.revokeObjectURL(objectUrl);
        resolve(file);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };
    img.src = objectUrl;
  });
}
