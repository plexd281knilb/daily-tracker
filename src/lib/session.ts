import crypto from "crypto";
import { SignJWT, jwtVerify } from "jose";
import { cookies, headers } from "next/headers";
import type { NextRequest, NextResponse } from "next/server";

export const SESSION_COOKIE_NAME = "dailytracker_session";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

function getJwtSecretBytes(): Uint8Array {
  const configured = (process.env.JWT_SECRET || "").trim();
  if (configured.length >= 16) {
    return new TextEncoder().encode(configured);
  }
  if (process.env.NODE_ENV === "production") {
    console.warn(
      "[DAILY-TRACKER-AUTH] JWT_SECRET is not set or shorter than 16 chars; deriving fallback secret from runtime environment."
    );
  }
  const seed = `${process.env.DATABASE_URL || "file:./dev.db"}::daily-tracker-v1`;
  return crypto.createHash("sha256").update(seed).digest();
}

export function isPrivateOrLocalHostHeader(hostHeader?: string | null): boolean {
  if (!hostHeader) return false;
  const first = hostHeader.split(",")[0]?.trim().toLowerCase() || "";
  let host = first;
  if (first.startsWith("[")) {
    const end = first.indexOf("]");
    if (end !== -1) host = first.slice(1, end);
  } else if (first.indexOf(":") !== -1 && first.indexOf(":") === first.lastIndexOf(":")) {
    host = first.slice(0, first.indexOf(":"));
  }
  if (!host) return false;
  if (host === "localhost" || host === "127.0.0.1" || host === "::1") return true;
  if (
    host.endsWith(".local") ||
    host.endsWith(".lan") ||
    host.endsWith(".internal") ||
    host.endsWith(".home.arpa")
  ) {
    return true;
  }
  const match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!match) return false;
  const a = Number(match[1]);
  const b = Number(match[2]);
  return a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}

export function shouldUseSecureCookie(req?: NextRequest, hdrs?: Headers): boolean {
  if (process.env.NODE_ENV !== "production") return false;
  const source = req?.headers ?? hdrs;
  if (!source) return false;

  const proto = (source.get("x-forwarded-proto") || "").split(",")[0]?.trim().toLowerCase();
  const host = source.get("x-forwarded-host") || source.get("host") || "";
  const origin = source.get("origin") || "";

  if (proto === "https" || origin.startsWith("https://")) {
    return true;
  }
  if (proto === "http" || isPrivateOrLocalHostHeader(host)) {
    return false;
  }
  return false;
}

export async function signSessionToken(): Promise<string> {
  return new SignJWT({ role: "OWNER", kind: "session" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE_SECONDS}s`)
    .sign(getJwtSecretBytes());
}

export async function verifySessionToken(token?: string | null): Promise<boolean> {
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(token, getJwtSecretBytes(), { algorithms: ["HS256"] });
    return payload.kind === "session" && payload.role === "OWNER";
  } catch {
    return false;
  }
}

export async function getSessionFromRequest(req: NextRequest): Promise<boolean> {
  return verifySessionToken(req.cookies.get(SESSION_COOKIE_NAME)?.value);
}

export async function getServerSession(): Promise<boolean> {
  const cookieStore = await cookies();
  return verifySessionToken(cookieStore.get(SESSION_COOKIE_NAME)?.value);
}

export function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(passcode, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyHashedPasscode(candidate: string, storedHash: string): boolean {
  if (!candidate || !storedHash) return false;
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hexKey] = parts;
  if (!salt || !hexKey || !/^[0-9a-f]+$/i.test(hexKey)) return false;

  try {
    const expected = Buffer.from(hexKey, "hex");
    const derived = crypto.scryptSync(candidate, salt, expected.length);
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function attachSessionCookie(res: NextResponse, token: string, req?: NextRequest): void {
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
    secure: shouldUseSecureCookie(req),
  });
}

export function clearSessionCookie(res: NextResponse, req?: NextRequest): void {
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
    secure: shouldUseSecureCookie(req),
  });
}

export async function getServerIsSecure(): Promise<boolean> {
  const hdrs = await headers();
  return shouldUseSecureCookie(undefined, hdrs);
}
