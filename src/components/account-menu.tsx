"use client";
import { usePrivy } from "@privy-io/react-auth";
import Link from "next/link";
import { CircleUserRound } from "lucide-react";
import { Button } from "./ui/button";
import { Popover, PopoverTrigger, PopoverContent } from "./ui/popover";
import { useBalance } from "@/providers/Account";
import { useCreator, usdc } from "@/hooks/use-creator";
import { usd } from "@/lib/api";

export function AccountMenu({ collapsed }: { collapsed: boolean }) {
  const { ready, authenticated, user, login, logout, linkTwitter, linkEmail } =
    usePrivy();
  const { data, error } = useBalance();
  const { data: creator } = useCreator();
  if (!authenticated)
    return (
      <Button
        aria-label="Sign in"
        className="w-full"
        disabled={!ready}
        onClick={() => login()}
      >
        {collapsed ? <CircleUserRound /> : "Sign in"}
      </Button>
    );
  const label =
    user?.email?.address ??
    user?.google?.email ??
    user?.apple?.email ??
    (user?.twitter?.username ? "@" + user.twitter.username : null) ??
    (user?.wallet?.address
      ? `${user.wallet.address.slice(0, 4)}…${user.wallet.address.slice(-4)}`
      : "My account");
  const total = data
    ? usd(data.total_balance_usd)
    : error
      ? "Unavailable"
      : "…";
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          className="h-auto w-full justify-start px-2"
          aria-label="Account menu"
        >
          <CircleUserRound className="size-6" />
          {!collapsed && (
            <span className="flex min-w-0 flex-col text-left">
              <span className="truncate">{label}</span>
              <span className="text-primary tabular-nums">{total}</span>
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        className="flex flex-col gap-1"
      >
        <p className="truncate p-2 font-semibold">{label}</p>
        <Button
          variant="ghost"
          asChild
        >
          <Link href="/billing">Billing · {total}</Link>
        </Button>
        <Button
          variant="ghost"
          asChild
        >
          <Link href="/connect">Connect agents</Link>
        </Button>
        {creator && (
          <Link
            className="text-primary p-2 text-center text-sm"
            href={"/creators/@" + creator.handle}
          >
            @{creator.handle} · {usdc(creator.claimable_balance_usd)}
          </Link>
        )}
        {!user?.twitter && (
          <Button
            variant="ghost"
            onClick={() => linkTwitter()}
          >
            Link X account
          </Button>
        )}
        {!user?.email && (
          <Button
            variant="ghost"
            onClick={() => linkEmail()}
          >
            Link email
          </Button>
        )}
        <Button
          variant="outline"
          onClick={() => logout()}
        >
          Sign out
        </Button>
      </PopoverContent>
    </Popover>
  );
}
