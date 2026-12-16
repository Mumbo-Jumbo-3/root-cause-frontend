import { usePrivy } from "@privy-io/react-auth";
import useSWR from "swr";
import { api } from "@/lib/api";

export type Profile = {
  handle: string;
  lifetime_earned_usd: string;
  claimable_balance_usd: string;
  citation_count: number;
};
export type Creator = Profile & {
  x_user_id: string;
  lifetime_withdrawn_usd: string;
  lifetime_converted_usd: string;
  /** Unclaimed earnings past the hold, so payable as USDC. */
  withdrawable_balance_usd: string;
  earnings_hold_days: number;
};
export function usdc(value: string) {
  return (
    Number(value).toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 6,
    }) + " USDC"
  );
}
export function useCreator() {
  const { user } = usePrivy();
  const subject = user?.twitter?.subject;
  return useSWR<Creator>(
    subject ? ["/creator/me", subject] : null,
    async () => {
      const result = await api<Creator>("/creator/me");
      if (result.x_user_id !== subject)
        throw new Error("Could not verify your linked X account.");
      return result;
    },
  );
}
