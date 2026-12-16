"use client";
import { useSyncExternalStore, type ReactNode } from "react";

export const PrivyProvider = ({ children }: { children: ReactNode }) =>
  children;
export const toSolanaWalletConnectors = () => [];
export async function getAccessToken() {
  return sessionStorage.user ? "browser-session" : null;
}
export async function getIdentityToken() {
  return sessionStorage.user ? "browser-identity" : null;
}
export function usePrivy() {
  const identity = useSyncExternalStore(
    (callback) => {
      window.addEventListener("storage", callback);
      return () => window.removeEventListener("storage", callback);
    },
    () => sessionStorage.user ?? "",
    () => undefined,
  );
  function set(value: string) {
    sessionStorage.user = value;
    window.dispatchEvent(new Event("storage"));
  }
  return {
    ready: identity !== undefined,
    authenticated: !!identity,
    login: ({ loginMethods }: { loginMethods?: string[] } = {}) =>
      set(loginMethods?.[0] === "twitter" ? "creator" : "user"),
    logout: () => set(""),
    linkTwitter: () => set("creator"),
    user: identity
      ? {
          id: "did:privy:demo",
          twitter:
            identity === "creator"
              ? { subject: "42", username: "river" }
              : null,
          email: { address: "demo@example.test" },
          linkedAccounts: [
            {
              type: "wallet",
              chainType: "solana",
              walletClientType: "privy",
              address: "So11111111111111111111111111111111111111112",
            },
          ],
        }
      : null,
  };
}
