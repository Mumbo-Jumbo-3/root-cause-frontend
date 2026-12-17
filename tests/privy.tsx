"use client";
import { useSyncExternalStore, type ReactNode } from "react";

export const PrivyProvider = ({ children }: { children: ReactNode }) =>
  children;
export const toSolanaWalletConnectors = () => [];
// Like Privy, mirror the identity token into a same-origin cookie whenever the session is read.
function syncIdentityCookie() {
  document.cookie = sessionStorage.user
    ? "privy-id-token=browser-identity; path=/; SameSite=Strict"
    : "privy-id-token=; path=/; max-age=0";
}
export async function getAccessToken() {
  syncIdentityCookie();
  return sessionStorage.user ? "browser-session" : null;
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
    syncIdentityCookie();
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
