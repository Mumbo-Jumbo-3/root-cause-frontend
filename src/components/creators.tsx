"use client";
import { isAddress } from "@solana/kit";
import { useState, useEffect, type FormEvent } from "react";
import { usePrivy } from "@privy-io/react-auth";
import Link from "next/link";

import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Section, Stats, Notice, dateLabel, usePages } from "./dashboard";
import { useCreator, usdc, type Creator } from "@/hooks/use-creator";
import { api } from "@/lib/api";
import { useBalance } from "@/providers/Account";

export function CreatorAccess({
  handle,
  refreshPublic,
}: {
  handle?: string;
  refreshPublic: () => void;
}) {
  const { ready, authenticated, login, linkTwitter, user } = usePrivy();
  const { data, error, mutate } = useCreator();
  const { mutate: refreshBalance } = useBalance();

  if (!user?.twitter)
    return (
      <Button
        className="w-fit"
        disabled={!ready}
        onClick={() =>
          authenticated ? linkTwitter() : login({ loginMethods: ["twitter"] })
        }
      >
        {authenticated ? "Link X to claim" : "Sign in with X to claim"}
      </Button>
    );
  if (error) return <Notice error={error} />;
  if (!data) return <p>Verifying your X account…</p>;
  if (handle && data.handle.toLowerCase() !== handle)
    return (
      <Link
        className="text-primary"
        href={"/creators/@" + data.handle}
      >
        View your earnings as @{data.handle}
      </Link>
    );
  return (
    <CreatorDashboard
      key={data.x_user_id}
      creator={data}
      refresh={() => {
        void mutate();
        void refreshBalance();
        void refreshPublic();
      }}
    />
  );
}

type Payout = {
  id: string;
  kind: "credit_conversion" | "usdc_solana";
  status: "pending" | "submitted" | "confirmed" | "failed";
  amount_usd: string;
  tx_signature?: string;
  destination_address?: string;
  created_at: string;
};

// Matches the backend's MIN_WITHDRAWAL_MICRO_USD.
const MIN_WITHDRAWAL_MICRO = 10_000_000;

function isOpen(payout: Payout) {
  return payout.status === "pending" || payout.status === "submitted";
}

function microUsd(value: string) {
  if (!/^\d+(?:\.\d{1,6})?$/.test(value)) return 0;
  const [whole, part = ""] = value.split(".");
  const result = Number(whole + part.padEnd(6, "0"));
  return Number.isSafeInteger(result) ? result : 0;
}

function CreatorDashboard({
  creator,
  refresh,
}: {
  creator: Creator;
  refresh: () => void;
}) {
  const { user } = usePrivy();
  const embedded = user?.linkedAccounts.find(
    (account) =>
      account.type === "wallet" &&
      account.chainType === "solana" &&
      (account.walletClientType === "privy" ||
        account.walletClientType === "privy-v2"),
  );
  const wallet = embedded?.type === "wallet" ? embedded.address : undefined;
  // Derived, so a Privy wallet created after mount becomes the default.
  const [choseCustom, setCustom] = useState(false);
  const custom = choseCustom || !wallet;
  const [address, setAddress] = useState("");
  const destination = custom ? address.trim() : wallet;
  const [mode, setMode] = useState<"withdraw" | "convert">("withdraw");
  const withdraw = mode === "withdraw";
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  // Payouts settle in the backend's reconcile loop (every 30s): poll only the
  // payout list meanwhile, then refresh balances once when they settle.
  const [polling, setPolling] = useState(false);
  const { rows, footer, mutate } = usePages<Payout>(
    "/creator/payouts",
    polling ? 10000 : 0,
  );
  const pending = rows.some(isOpen);
  useEffect(() => {
    if (polling && !pending) refresh();
    setPolling(pending);
  }, [polling, pending, refresh]);
  const micro = microUsd(amount);
  const available = microUsd(
    withdraw ? creator.withdrawable_balance_usd : creator.claimable_balance_usd,
  );
  const validAmount = micro > 0 && micro <= available;
  const valid =
    validAmount &&
    (!withdraw ||
      (micro >= MIN_WITHDRAWAL_MICRO &&
        !!destination &&
        isAddress(destination)));
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !valid) return;
    setBusy(true);
    setFailure(undefined);
    try {
      const body = {
        amount_micro_usd: micro,
        ...(withdraw ? { destination_address: destination } : {}),
      };
      // Keep a retry scoped to this tab, creator and exact intent until acknowledged.
      const intent = [
        "payout",
        creator.x_user_id,
        micro,
        withdraw ? destination : "credits",
      ].join(":");
      const key = sessionStorage.getItem(intent) ?? crypto.randomUUID();
      sessionStorage.setItem(intent, key);
      const payout = await api<Payout>(
        withdraw ? "/creator/withdraw" : "/creator/convert",
        { method: "POST", key, body },
      );
      sessionStorage.removeItem(intent);
      refresh();
      void mutate();
      if (payout.status === "failed") {
        setFailure(
          "The transfer could not be sent. Your earnings were returned.",
        );
      } else {
        setAmount("");
      }
    } catch (error) {
      setFailure(error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Section title={"Your earnings · @" + creator.handle}>
        <Stats
          items={{
            Unclaimed: usdc(creator.claimable_balance_usd),
            "Withdrawable now": usdc(creator.withdrawable_balance_usd),
            "Total earned": usdc(creator.lifetime_earned_usd),
            Withdrawn: usdc(creator.lifetime_withdrawn_usd),
            Converted: usdc(creator.lifetime_converted_usd),
            Citations: creator.citation_count,
          }}
        />
        <form
          onSubmit={submit}
          className="space-y-4 border-t border-white/15 pt-4"
        >
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              disabled={busy}
              aria-pressed={withdraw}
              variant={withdraw ? "default" : "secondary"}
              onClick={() => setMode("withdraw")}
            >
              Withdraw USDC
            </Button>
            <Button
              type="button"
              disabled={busy}
              aria-pressed={!withdraw}
              variant={withdraw ? "secondary" : "default"}
              onClick={() => setMode("convert")}
            >
              Convert to credits
            </Button>
          </div>
          {withdraw ? (
            <fieldset
              disabled={busy}
              className="space-y-3"
            >
              <legend className="mb-2">
                Receive SPL USDC on Solana mainnet. Minimum $10. We pay network
                fees. Earnings can be withdrawn {creator.earnings_hold_days}{" "}
                days after they are earned, and can be converted to credits at
                any time.
              </legend>
              {wallet && (
                <label className="flex items-center gap-2">
                  <input
                    type="radio"
                    checked={!custom}
                    onChange={() => setCustom(false)}
                    name="wallet"
                  />
                  Privy wallet
                </label>
              )}
              {!custom && wallet && (
                <p className="text-primary font-mono text-xs break-all">
                  {wallet}
                </p>
              )}
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  checked={custom}
                  onChange={() => setCustom(true)}
                  name="wallet"
                />
                Another wallet
              </label>
              {custom && (
                <label className="block">
                  Solana address
                  <Input
                    required
                    autoComplete="off"
                    className="mt-2 border-white/30 font-mono"
                    value={address}
                    onChange={(event) => setAddress(event.target.value)}
                  />
                </label>
              )}
              {custom && address && !isAddress(address.trim()) && (
                <p className="text-muted-foreground">
                  Enter a valid Solana wallet address.
                </p>
              )}
              <p className="text-foreground/75">
                Check the destination carefully. Transfers are final.
              </p>
            </fieldset>
          ) : (
            <p>
              Trade any positive amount for research credits. Conversions are
              instant and final.
            </p>
          )}
          <label className="block">
            Amount in USD
            <Input
              className="mt-2 max-w-xs border-white/30"
              disabled={busy}
              value={amount}
              placeholder="0.00"
              inputMode="decimal"
              onChange={(event) => setAmount(event.target.value)}
            />
          </label>
          {amount && !validAmount && (
            <p className="text-muted-foreground">
              Enter a positive amount up to your{" "}
              {withdraw ? "withdrawable" : "unclaimed"} balance with at most six
              decimal places.
            </p>
          )}
          <Notice error={failure} />
          <Button
            disabled={!valid || busy}
            type="submit"
          >
            {busy
              ? "Processing…"
              : withdraw
                ? "Claim USDC"
                : "Convert earnings"}
          </Button>
        </form>
      </Section>
      <Section title="Payout history">
        {rows.map((row) => (
          <div
            key={row.id}
            className="flex flex-wrap justify-between gap-2 border-t border-white/10 pt-3"
          >
            <div>
              {row.kind === "credit_conversion"
                ? "Research credits"
                : "Solana USDC"}
              <p className="text-foreground/65 text-xs">
                {dateLabel(row.created_at)}
              </p>
            </div>
            <div className="text-right">
              {usdc(row.amount_usd)}
              <p className="text-primary text-xs capitalize">{row.status}</p>
              {row.status === "confirmed" && row.tx_signature && (
                <a
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs underline"
                  href={
                    "https://solscan.io/tx/" +
                    encodeURIComponent(row.tx_signature)
                  }
                >
                  View on Solscan
                </a>
              )}
              {row.status === "failed" && (
                <p className="text-muted-foreground text-xs">
                  Earnings returned
                </p>
              )}
            </div>
          </div>
        ))}
        {footer}
      </Section>
    </>
  );
}
