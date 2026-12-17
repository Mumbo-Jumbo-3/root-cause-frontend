"use client";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import useSWR from "swr";
import { RequireSignIn } from "@/providers/Account";
import { Dashboard, Section, Notice } from "@/components/dashboard";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";

type Consent = { client_name: string; redirect_uri: string; scopes: string[] };

function ConsentForm() {
  const id = useSearchParams().get("request_id");
  const path = id && /^[\w-]+$/.test(id) ? "/oauth/consent/" + id : null;
  const { data, error } = useSWR<Consent>(path);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<unknown>();
  if (!path)
    return (
      <Notice error="This request is invalid or expired. Reconnect from your agent." />
    );
  // The backend explains: expired (404), identity conflict (409), outage (503).
  if (error) return <Notice error={error} />;
  if (!data) return <p role="status">Loading permissions…</p>;

  async function decide(approve: boolean, uri: string) {
    if (!path) return;
    setBusy(true);
    try {
      const result = await api<{ redirect_url: string }>(path, {
        method: "POST",
        body: { approve },
      });
      const url = new URL(result.redirect_url);
      const original = new URL(uri);
      if (
        url.origin !== original.origin ||
        url.pathname !== original.pathname ||
        !(
          url.protocol === "https:" ||
          (url.protocol === "http:" &&
            ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
        )
      )
        throw new Error("Invalid callback URL.");
      window.location.replace(url.href);
    } catch (error) {
      setBusy(false);
      setFailure(error);
    }
  }

  return (
    <Section title="Review permissions">
      <p className="break-words">
        <strong className="text-primary">{data.client_name}</strong> wants
        access to your Root Cause account.
      </p>
      <ul className="list-disc space-y-3 pl-5">
        {data.scopes.map((scope) => (
          <li key={scope}>
            <strong>{scope}</strong> ·{" "}
            {scope === "ask"
              ? "Run research and spend your credits."
              : scope === "balance"
                ? "Read your paid and promotional balances."
                : "Unknown permission"}
          </li>
        ))}
      </ul>
      <p className="text-foreground/75 break-all">
        Return to {data.redirect_uri}
      </p>
      <Notice error={failure} />
      <div className="flex gap-3">
        <Button
          disabled={
            busy ||
            data.scopes.some((scope) => !["ask", "balance"].includes(scope))
          }
          onClick={() => decide(true, data.redirect_uri)}
        >
          Approve
        </Button>
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => decide(false, data.redirect_uri)}
        >
          Deny
        </Button>
      </div>
    </Section>
  );
}
export default function Page() {
  return (
    <Dashboard>
      <h1 className="text-3xl font-semibold tracking-tight">
        Authorize an agent
      </h1>
      <RequireSignIn agent>
        <Suspense>
          <ConsentForm />
        </Suspense>
      </RequireSignIn>
    </Dashboard>
  );
}
