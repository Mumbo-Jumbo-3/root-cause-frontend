"use client";
import { PrivyProvider, usePrivy } from "@privy-io/react-auth";
import { toSolanaWalletConnectors } from "@privy-io/react-auth/solana";
import { type ReactNode } from "react";
import useSWR, { SWRConfig } from "swr";
import { api, type Balance } from "@/lib/api";
import { ThreadProvider } from "./Thread";
import { FeaturedShowcase } from "@/components/featured/showcase";
import { Button } from "@/components/ui/button";
import { RootCauseLogo } from "@/components/icons/root-cause";

const connectors = toSolanaWalletConnectors();
export function AccountProvider({ children }: { children: ReactNode }) {
  return (
    <PrivyProvider
      appId={process.env.NEXT_PUBLIC_PRIVY_APP_ID!}
      config={{
        appearance: {
          theme: "dark",
          accentColor: "#5EE38C",
          walletChainType: "ethereum-and-solana",
        },
        loginMethods: ["email", "google", "apple", "twitter", "wallet"],
        embeddedWallets: { solana: { createOnLogin: "users-without-wallets" } },
        externalWallets: { solana: { connectors } },
      }}
    >
      <Session>{children}</Session>
    </PrivyProvider>
  );
}

// Mounted once for the app; discards all private data when the user changes or signs out.
function Session({ children }: { children: ReactNode }) {
  const { user } = usePrivy();
  return (
    <SWRConfig
      key={user?.id ?? "guest"}
      value={{
        provider: () => new Map(),
        fetcher: api,
        shouldRetryOnError: false,
      }}
    >
      <ThreadProvider>{children}</ThreadProvider>
    </SWRConfig>
  );
}

export function useBalance() {
  const { authenticated } = usePrivy();
  return useSWR<Balance>(authenticated ? "/balance" : null, {
    refreshInterval: 60000,
  });
}

export function RequireSignIn({
  children,
  chat = false,
  agent = false,
}: {
  children: ReactNode;
  chat?: boolean;
  // An agent is asking to connect: the visitor may not have an account yet.
  agent?: boolean;
}) {
  const { ready, authenticated, login } = usePrivy();
  if (ready && authenticated) return children;
  return (
    <section className="m-auto flex w-full max-w-3xl flex-col items-center gap-5 overflow-y-auto px-4 py-14 text-center">
      <RootCauseLogo
        width={56}
        height={56}
      />
      <h1 className="text-3xl font-semibold tracking-tight">
        {chat
          ? "Root Cause"
          : agent
            ? "Sign in or sign up to connect"
            : "Sign in to continue"}
      </h1>
      {chat && <FeaturedShowcase />}
      <p className="text-muted-foreground">
        {agent
          ? "New to Root Cause? Signing up takes a moment, and new accounts get $1 in research credits to use from your agent right away."
          : "New accounts get $1 in research credits."}
      </p>
      <Button
        size="lg"
        onClick={() => login()}
        disabled={!ready}
      >
        {chat ? "Sign in to chat" : agent ? "Continue" : "Sign in"}
      </Button>
      <p className="text-foreground/75 text-sm">
        Returning? Use the email from your original account to keep your
        conversations.
      </p>
    </section>
  );
}
