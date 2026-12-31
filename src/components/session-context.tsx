"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

interface SessionContextValue {
  loading: boolean;
  authenticated: boolean;
  needsSetup: boolean;
  profileName: string;
  flareThreshold: number;
  refreshSession: () => Promise<void>;
  lockSession: () => Promise<void>;
}

const SessionContext = createContext<SessionContextValue>({
  loading: true,
  authenticated: false,
  needsSetup: false,
  profileName: "Daily Tracker",
  flareThreshold: 5,
  refreshSession: async () => {},
  lockSession: async () => {},
});

export function SessionProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [profileName, setProfileName] = useState("Daily Tracker");
  const [flareThreshold, setFlareThreshold] = useState(5);

  const refreshSession = useCallback(async () => {
    try {
      const res = await fetch("/api/auth", { cache: "no-store" });
      if (res.ok) {
        const json = await res.json();
        setAuthenticated(Boolean(json.authenticated));
        setNeedsSetup(Boolean(json.needsSetup));
        if (json.profileName) setProfileName(String(json.profileName));
        if (typeof json.flareThreshold === "number") setFlareThreshold(json.flareThreshold);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  const lockSession = useCallback(async () => {
    await fetch("/api/auth", { method: "DELETE" });
    setAuthenticated(false);
  }, []);

  return (
    <SessionContext.Provider
      value={{
        loading,
        authenticated,
        needsSetup,
        profileName,
        flareThreshold,
        refreshSession,
        lockSession,
      }}
    >
      {children}
    </SessionContext.Provider>
  );
}

export function useSession() {
  return useContext(SessionContext);
}
