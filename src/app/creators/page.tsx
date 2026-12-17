"use client";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Search } from "lucide-react";
import { Dashboard, Section, usePages } from "@/components/dashboard";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { type Profile, usdc } from "@/hooks/use-creator";
import { CreatorAccess } from "@/components/creators";
import { X_HANDLE } from "@/lib/public-routes";

export default function Page() {
  return (
    <Dashboard>
      <Creators />
    </Dashboard>
  );
}
function Creators() {
  const { rows, footer, mutate } = usePages<Profile>("/creators");
  const router = useRouter();
  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">
        Creator earnings
      </h1>
      <p>
        When a paid answer cites X creators, they share half of the paid charge.
        Each creator’s share depends on how much of the answer their work
        supports.
      </p>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          const name = String(new FormData(event.currentTarget).get("handle"))
            .replace(/^@/, "")
            .toLowerCase();
          router.push("/creators/@" + name);
        }}
      >
        <Input
          name="handle"
          required
          pattern={"@?" + X_HANDLE}
          title="Enter an X username with up to 15 letters, digits or underscores"
          aria-label="X handle"
          placeholder="Find an @handle"
          className="bg-card/60 border-white/25"
        />
        <Button>
          <Search />
          Search
        </Button>
      </form>
      <CreatorAccess refreshPublic={mutate} />
      <Section title="Top creators">
        <ol className="divide-y divide-white/10">
          {rows.map((creator, index) => (
            <li key={creator.handle}>
              <Link
                className="hover:text-primary flex flex-wrap items-center gap-2 py-4"
                href={"/creators/@" + creator.handle}
              >
                <span className="text-foreground/60 w-5 text-xs tabular-nums">
                  {index + 1}
                </span>
                <span className="font-medium">@{creator.handle}</span>
                <span className="ml-auto text-right tabular-nums">
                  <span className="text-primary">
                    {usdc(creator.lifetime_earned_usd)}
                  </span>
                  <span className="text-foreground/70 block text-xs">
                    {usdc(creator.claimable_balance_usd)} unclaimed ·{" "}
                    {creator.citation_count} citations
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
        {footer}
      </Section>
    </>
  );
}
