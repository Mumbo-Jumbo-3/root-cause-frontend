"use client";
import Link from "next/link";
import { useParams } from "next/navigation";
import useSWR from "swr";
import { ArrowLeft } from "lucide-react";
import { Dashboard, Section, Stats, Notice } from "@/components/dashboard";
import { type Profile, usdc } from "@/hooks/use-creator";
import { CreatorAccess } from "@/components/creators";
import { ApiError } from "@/lib/api";
import { X_HANDLE } from "@/lib/public-routes";

export default function Page() {
  return (
    <Dashboard>
      <Creator />
    </Dashboard>
  );
}
function Creator() {
  const raw = useParams<{ handle: string }>().handle;
  const handle = raw.replace(/^(?:@|%40)/, "").toLowerCase();
  const valid = new RegExp(`^${X_HANDLE}$`).test(handle);
  const { data, error, mutate } = useSWR<Profile, ApiError>(
    valid ? "/creators/" + handle : null,
  );
  return (
    <>
      <Link
        href="/creators"
        className="text-primary flex items-center gap-2 text-sm hover:underline"
      >
        <ArrowLeft className="size-4" />
        All creators
      </Link>
      <h1 className="text-3xl font-semibold tracking-tight break-all">
        @{data?.handle ?? handle}
      </h1>
      {!valid || error?.status === 404 ? (
        <p>No earnings found for this handle.</p>
      ) : error ? (
        <Notice error={error} />
      ) : data ? (
        <Section title="Creator earnings">
          <Stats
            items={{
              "Total earned": usdc(data.lifetime_earned_usd),
              Unclaimed: usdc(data.claimable_balance_usd),
              Citations: data.citation_count,
            }}
          />
        </Section>
      ) : (
        <p>Loading earnings…</p>
      )}
      <CreatorAccess
        handle={handle}
        refreshPublic={mutate}
      />
    </>
  );
}
