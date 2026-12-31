import crypto from "crypto";
import fs from "fs/promises";
import path from "path";

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB

export interface DetectedImageType {
  ext: "jpg" | "png" | "webp" | "gif";
  mime: string;
}

export function resolveUploadsDir(): string {
  const rawDb = (process.env.DATABASE_URL || "").trim();
  if (rawDb.startsWith("file:")) {
    const clean = rawDb.replace(/^file:\/\//, "").replace(/^file:/, "").split("?")[0] || "";
    if (clean && path.isAbsolute(clean)) {
      return path.join(path.dirname(clean), "uploads");
    }
  }
  return path.resolve(process.cwd(), "data", "uploads");
}

export function sniffImageType(bytes: Uint8Array): DetectedImageType | null {
  if (!bytes || bytes.length < 12) return null;

  // JPEG
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: "jpg", mime: "image/jpeg" };
  }
  // PNG
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { ext: "png", mime: "image/png" };
  }
  // WebP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { ext: "webp", mime: "image/webp" };
  }
  // GIF
  if (
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return { ext: "gif", mime: "image/gif" };
  }

  return null;
}

export function isSafeRemoteImageUrl(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return false;
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return false;
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) return false;

  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "::1" ||
    host === "0.0.0.0" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".lan")
  ) {
    return false;
  }

  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return false;
    }
  }

  return true;
}

export function isValidUploadFilename(filename: string): boolean {
  return /^[a-z0-9][a-z0-9._-]{2,80}\.(jpg|png|webp|gif)$/i.test(filename);
}

export async function saveUploadedImage(
  bytes: Uint8Array,
  prefix = "img"
): Promise<{ filename: string; url: string; mime: string }> {
  if (bytes.byteLength <= 0 || bytes.byteLength > MAX_IMAGE_BYTES) {
    throw new Error("Image must be between 1 byte and 8 MB.");
  }
  const detected = sniffImageType(bytes);
  if (!detected) {
    throw new Error("Unsupported image format. Use JPG, PNG, WebP, or GIF.");
  }

  const cleanPrefix = prefix.replace(/[^a-z0-9]/gi, "").toLowerCase().slice(0, 12) || "img";
  const filename = `${cleanPrefix}-${crypto.randomBytes(12).toString("hex")}.${detected.ext}`;
  const dir = resolveUploadsDir();
  await fs.mkdir(dir, { recursive: true });
  const target = path.resolve(dir, filename);
  const root = path.resolve(dir);
  if (!target.startsWith(root + path.sep)) {
    throw new Error("Invalid upload path.");
  }

  await fs.writeFile(target, bytes);
  return {
    filename,
    url: `/api/uploads/${filename}`,
    mime: detected.mime,
  };
}

export async function readUploadedImage(
  filename: string
): Promise<{ bytes: Buffer; mime: string } | null> {
  if (!isValidUploadFilename(filename)) return null;
  const dir = path.resolve(resolveUploadsDir());
  const target = path.resolve(dir, filename);
  if (!target.startsWith(dir + path.sep)) return null;

  try {
    const bytes = await fs.readFile(target);
    const detected = sniffImageType(bytes);
    if (!detected) return null;
    return { bytes, mime: detected.mime };
  } catch {
    return null;
  }
}

export async function saveCustomIcon(bytes: Uint8Array): Promise<{ url: string; mime: string }> {
  if (bytes.byteLength <= 0 || bytes.byteLength > MAX_IMAGE_BYTES) {
    throw new Error("Icon must be smaller than 8 MB.");
  }
  const detected = sniffImageType(bytes);
  if (!detected) {
    throw new Error("Icon must be PNG, JPG, WebP, or GIF.");
  }

  const dir = resolveUploadsDir();
  await fs.mkdir(dir, { recursive: true });
  for (const ext of ["png", "jpg", "webp", "gif"]) {
    await fs.unlink(path.join(dir, `site-icon.${ext}`)).catch(() => {});
  }
  await fs.writeFile(path.join(dir, `site-icon.${detected.ext}`), bytes);
  return { url: `/api/icon?v=${Date.now()}`, mime: detected.mime };
}

export async function readCustomIcon(): Promise<{ bytes: Buffer; mime: string } | null> {
  const dir = resolveUploadsDir();
  for (const ext of ["png", "jpg", "webp", "gif"]) {
    try {
      const bytes = await fs.readFile(path.join(dir, `site-icon.${ext}`));
      const detected = sniffImageType(bytes);
      if (detected) return { bytes, mime: detected.mime };
    } catch {
      continue;
    }
  }
  return null;
}

export async function deleteCustomIcon(): Promise<void> {
  const dir = resolveUploadsDir();
  for (const ext of ["png", "jpg", "webp", "gif"]) {
    await fs.unlink(path.join(dir, `site-icon.${ext}`)).catch(() => {});
  }
}

export function getDefaultAppIconSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" fill="none">
  <rect width="128" height="128" rx="28" fill="#0f766e"/>
  <rect x="8" y="8" width="112" height="112" rx="22" stroke="#99f6e4" stroke-opacity="0.3" stroke-width="2"/>
  <path d="M40 76c0-18 14-36 38-38 2 22-10 42-30 46-4 1-8-3-8-8Z" fill="#f0fdfa"/>
  <path d="M42 78c9-10 21-20 33-29" stroke="#0f766e" stroke-width="4" stroke-linecap="round"/>
  <circle cx="84" cy="84" r="14" fill="#ccfbf1"/>
  <path d="M78 84l4 4 8-8" stroke="#0f766e" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;
}
