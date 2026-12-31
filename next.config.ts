import { execSync } from "child_process";
import type { NextConfig } from "next";
import packageJson from "./package.json";

function resolveShortSha(): string {
  const envSha = (process.env.GIT_SHA || process.env.NEXT_PUBLIC_GIT_SHA || "").trim();
  if (envSha && envSha !== "local") {
    return envSha.slice(0, 7);
  }
  try {
    return execSync("git rev-parse --short HEAD", {
      stdio: ["pipe", "pipe", "ignore"],
    })
      .toString()
      .trim()
      .slice(0, 7);
  } catch {
    return "local";
  }
}

const shortSha = resolveShortSha();
const buildNumber = (
  process.env.BUILD_NUMBER ||
  process.env.NEXT_PUBLIC_BUILD_NUMBER ||
  ""
).trim();

const nextConfig: NextConfig = {
  output: "standalone",
  env: {
    NEXT_PUBLIC_APP_VERSION: packageJson.version,
    NEXT_PUBLIC_GIT_SHA: shortSha,
    NEXT_PUBLIC_BUILD_NUMBER: buildNumber,
  },
  outputFileTracingExcludes: {
    "*": [
      "./data/**",
      "./prisma/*.db",
      "./prisma/*.db-*",
      "./scratch/**",
      "./scripts/**",
    ],
  },
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
