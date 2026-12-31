export interface AppVersionInfo {
  version: string;
  shortSha: string;
  buildNumber: string | null;
  label: string;
}

export function getAppVersionInfo(): AppVersionInfo {
  const version = (process.env.NEXT_PUBLIC_APP_VERSION || "1.0.0").trim();
  const shortSha = (process.env.NEXT_PUBLIC_GIT_SHA || "local").trim();
  const buildNumber = (process.env.NEXT_PUBLIC_BUILD_NUMBER || "").trim() || null;

  return {
    version,
    shortSha,
    buildNumber,
    label: `v${version}`,
  };
}
