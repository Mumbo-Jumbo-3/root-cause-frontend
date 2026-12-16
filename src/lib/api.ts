import { getAccessToken, getIdentityToken } from "@privy-io/react-auth";

export async function authedFetch(path: string, init?: RequestInit) {
  if (!path.startsWith("/api/")) throw new Error("Invalid API path");
  const [token, identityToken] = await Promise.all([
    getAccessToken(),
    getIdentityToken(),
  ]);
  if (!token) throw new Error("Please sign in again.");
  const headers = new Headers(init?.headers);
  headers.set("Authorization", "Bearer " + token);
  // Signed linked accounts: the backend reads them on first login and creator routes.
  if (identityToken) headers.set("privy-id-token", identityToken);
  return fetch(path, {
    ...init,
    headers,
    cache: "no-store",
    redirect: "error",
  });
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(
  path: string,
  options?: { method?: "POST" | "DELETE"; body?: unknown; key?: string },
): Promise<T> {
  const url = "/api/v1" + path;
  const res = path.startsWith("/creators")
    ? await fetch(url)
    : await authedFetch(url, {
        method: options?.method,
        headers: {
          "Content-Type": "application/json",
          ...(options?.key ? { "Idempotency-Key": options.key } : {}),
        },
        body: JSON.stringify(options?.body),
      });
  if (!res.ok) {
    const detail = (await res.json().catch(() => null))?.detail;
    throw new ApiError(
      res.status,
      typeof detail === "string" ? detail : "Request failed. Please try again.",
    );
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

export type Balance = {
  total_balance_usd: string;
  promo_balance_usd: string;
  paid_balance_usd: string;
};
export const usd = (amount: string) =>
  Number(amount).toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 6,
  });
