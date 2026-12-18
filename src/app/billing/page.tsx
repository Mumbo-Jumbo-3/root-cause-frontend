"use client";
import { Suspense, useState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { Wallet } from "lucide-react";
import { RequireSignIn, useBalance } from "@/providers/Account";
import {
  Dashboard,
  Section,
  Stats,
  Notice,
  usePages,
  dateLabel,
} from "@/components/dashboard";
import { Button } from "@/components/ui/button";
import { api, usd } from "@/lib/api";

const labels = {
  starter_grant: "Starter grant",
  stripe_topup: "Credit purchase",
  query: "Research",
  credit_conversion: "Creator conversion",
};
type Entry = {
  id: string;
  created_at: string;
  kind: keyof typeof labels;
  paid_delta_usd: string;
  promo_delta_usd: string;
};

function Billing() {
  const { data, error, mutate: refresh } = useBalance();
  const {
    rows,
    footer,
    mutate: refreshLedger,
  } = usePages<Entry>("/billing/ledger");
  const checkout = useSearchParams().get("checkout");
  const [pending, setPending] = useState<number>();
  const [failure, setFailure] = useState<unknown>();
  const hasPromo = !!data && Number(data.promo_balance_usd) > 0;
  useEffect(() => {
    if (checkout !== "success") return;
    const timers = [0, 2000, 5000, 10000, 20000].map((delay) =>
      setTimeout(() => {
        void refresh();
        void refreshLedger();
      }, delay),
    );
    return () => timers.forEach(clearTimeout);
  }, [checkout, refresh, refreshLedger]);

  async function buy(pack: number) {
    setPending(pack);
    setFailure(undefined);
    try {
      const { url } = await api<{ url: string }>("/billing/checkout", {
        method: "POST",
        body: { pack_usd: pack },
      });
      if (new URL(url).origin !== "https://checkout.stripe.com")
        throw new Error("Invalid checkout link.");
      window.location.assign(url);
    } catch (error) {
      setFailure(error);
      setPending(undefined);
    }
  }
  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">Billing</h1>
      {checkout === "success" && (
        <p role="status">
          Your balance updates once Stripe confirms payment. Check recent
          activity below for your purchase.
        </p>
      )}
      {checkout === "cancel" && <p role="status">Checkout canceled.</p>}
      <Section title="Research credits">
        {data ? (
          <Stats
            items={{
              Available: usd(data.total_balance_usd),
              ...(hasPromo && {
                Paid: usd(data.paid_balance_usd),
                Promotional: usd(data.promo_balance_usd),
              }),
            }}
          />
        ) : error ? (
          <Notice error={error} />
        ) : (
          <p>Loading balance…</p>
        )}
        <p className="text-foreground/75">
          Chat and connected agents share this balance. Each question requires
          at least $0.25 to start.
        </p>
        <div className="grid grid-cols-3 gap-2">
          {[10, 25, 50].map((pack) => (
            <Button
              className="h-12 px-1"
              key={pack}
              disabled={!!pending}
              onClick={() => buy(pack)}
            >
              {pending === pack ? "Opening…" : "Buy $" + pack}
            </Button>
          ))}
        </div>
        <p className="text-foreground/70 flex items-center gap-2 text-xs">
          <Wallet /> via Stripe
        </p>
        <Notice error={failure} />
      </Section>
      <Section title="Recent activity">
        <ul className="divide-y divide-white/10">
          {rows.map((row) => (
            <li
              key={row.id}
              className="flex flex-wrap items-center justify-between gap-2 py-3"
            >
              <div>
                {labels[row.kind] ?? row.kind}
                <div className="text-foreground/65 text-xs">
                  {dateLabel(row.created_at)}
                </div>
              </div>
              <div className="text-right tabular-nums">
                {Number(row.paid_delta_usd) !== 0 && (
                  <p>{usd(row.paid_delta_usd)}</p>
                )}
                {(Number(row.promo_delta_usd) !== 0 ||
                  !Number(row.paid_delta_usd)) && (
                  <p className="text-muted-foreground">
                    {usd(row.promo_delta_usd)} promo
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>
        {footer}
      </Section>
    </>
  );
}

export default function Page() {
  return (
    <Dashboard>
      <RequireSignIn>
        <Suspense>
          <Billing />
        </Suspense>
      </RequireSignIn>
    </Dashboard>
  );
}
