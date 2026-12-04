"use client";

import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { getWebEnv } from "./env";

export type AuthState =
  | { status: "loading" }
  | { status: "unconfigured" }
  | { status: "signed_out" }
  | { status: "signed_in"; session: Session };

interface AuthContextValue {
  auth: AuthState;
  /** Null when the Supabase public variables are not configured. */
  supabase: SupabaseClient | null;
}

const AuthContext = createContext<AuthContextValue>({
  auth: { status: "loading" },
  supabase: null,
});

let browserClient: SupabaseClient | null | undefined;

/** Browser Supabase client. Uses the public anon key only; used for Auth, not for data. */
function getBrowserClient(): SupabaseClient | null {
  if (browserClient !== undefined) return browserClient;
  const env = getWebEnv();
  browserClient = env.ok
    ? createClient(env.env.NEXT_PUBLIC_SUPABASE_URL, env.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
    : null;
  return browserClient;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [auth, setAuth] = useState<AuthState>({ status: "loading" });
  const [supabase, setSupabase] = useState<SupabaseClient | null>(null);

  useEffect(() => {
    const client = getBrowserClient();
    setSupabase(client);
    if (!client) {
      setAuth({ status: "unconfigured" });
      return;
    }
    const apply = (session: Session | null) =>
      setAuth(session ? { status: "signed_in", session } : { status: "signed_out" });
    client.auth
      .getSession()
      .then(({ data }) => apply(data.session))
      .catch(() => setAuth({ status: "signed_out" }));
    const { data } = client.auth.onAuthStateChange((_event, session) => apply(session));
    return () => data.subscription.unsubscribe();
  }, []);

  const value = useMemo(() => ({ auth, supabase }), [auth, supabase]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = (): AuthContextValue => useContext(AuthContext);
