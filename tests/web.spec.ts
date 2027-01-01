import { test, expect } from "@playwright/test";
import { createServer } from "node:http";

type Request = {
  path: string;
  method: string;
  body: Record<string, unknown>;
  idempotency?: string;
};
type Mock = (
  request: Request,
) => { status?: number; json?: unknown; stream?: string } | undefined;
let backend: Mock;
const server = createServer(async (req, res) => {
  const path = req.url!;
  const method = req.method!;
  const isPublic = /^\/(featured|nutrients|share|v1\/creators)/.test(path);
  if (
    !isPublic &&
    (req.headers.authorization !== "Bearer browser-session" ||
      req.headers["privy-id-token"] !== "browser-identity")
  ) {
    res.writeHead(401).end();
    return;
  }
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const result = backend?.({
    path,
    method,
    body: JSON.parse(raw || "{}"),
    idempotency: req.headers["idempotency-key"] as string,
  });
  if (result?.stream) {
    res
      .writeHead(200, { "Content-Type": "text/event-stream" })
      .end(result.stream);
    return;
  }
  const defaults: Record<string, unknown> = {
    "/info": {},
    "/threads/search": [],
    "/featured": [
      { slug: "demo", query: "Browse this guide", description: "Demo" },
    ],
    "/nutrients": [],
    "/v1/balance": balance("3.500000"),
  };
  res.writeHead(result?.status ?? (result || path in defaults ? 200 : 404), {
    "Content-Type": "application/json",
  });
  res.end(JSON.stringify(result?.json ?? defaults[path] ?? {}));
});
function balance(total: string) {
  return {
    paid_balance_usd: total,
    promo_balance_usd: "0.000000",
    total_balance_usd: total,
    billing_url: "https://app.example.test/billing",
  };
}
test.beforeAll(async () => {
  await new Promise<void>((resolve) =>
    server.listen(3577, "127.0.0.1", resolve),
  );
});
test.afterAll(() => {
  server.close();
});
test.beforeEach(() => {
  backend = () => undefined;
});

test("guests can browse guides and write a question, but asking and account history require sign-in", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  await page.goto("/register");
  await expect(page).toHaveURL(/\/chat$/);
  await expect(page.getByText("Browse this guide").first()).toBeVisible();
  await expect(
    page.getByRole("heading", {
      name: "Health knowledge from trusted sources",
    }),
  ).toBeVisible();
  await page.getByRole("textbox").fill("Why am I tired?");
  await page.getByRole("button", { name: "Ask" }).click();
  // Signing in keeps the question and sends nothing until they ask again.
  await expect(page.getByText("$3.50").first()).toBeVisible();
  await expect(page.getByRole("textbox")).toHaveValue("Why am I tired?");
  await expect(page).toHaveURL(/\/chat$/);
  await page.getByRole("button", { name: "Account menu" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  expect(errors).toEqual([]);
  await page.goto("/chat/history");
  await expect(page.getByText("Sign in to continue")).toBeVisible();
  await expect(page.getByRole("searchbox")).toHaveCount(0);
});
test("the signed-in session survives page changes without refetching", async ({
  page,
}) => {
  let searches = 0;
  backend = (req) => {
    if (req.path === "/threads/search") searches++;
    return undefined;
  };
  await page.addInitScript(() => {
    sessionStorage.user = "user";
  });
  await page.goto("/chat");
  await expect(page.getByRole("textbox")).toBeVisible();
  await expect.poll(() => searches).toBe(1);
  await page.getByRole("link", { name: "Nutrients" }).first().click();
  await expect(page).toHaveURL(/\/nutrients$/);
  await page.getByRole("link", { name: "About" }).first().click();
  await expect(page).toHaveURL(/\/about$/);
  await expect(page.getByText("$3.50").first()).toBeVisible();
  expect(searches).toBe(1);
});
test("chat shows the exact charge and creator share then prompts for a top-up on 402", async ({
  page,
}) => {
  await page.addInitScript(() => {
    sessionStorage.user = "user";
  });
  let settled = false;
  backend = ({ path }) => {
    if (path === "/v1/balance" && settled) return { json: balance("0.210000") };
    if (path === "/runs/stream") {
      if (settled)
        return {
          status: 402,
          json: {
            detail: {
              code: "insufficient_credits",
              minimum_balance_usd: "0.250000",
              total_balance_usd: "0.210000",
              billing_url: "https://app.example.test/billing",
            },
          },
        };
      settled = true;
      const messages = [
        { type: "human", content: "Test" },
        {
          type: "ai",
          content: "Example answer",
          usage: {
            cost_usd: "0.080002",
            creator_share_usd: "0.040001",
            remaining_balance_usd: "0.210000",
          },
        },
      ];
      return {
        stream:
          "event: values\ndata: " +
          JSON.stringify({ messages }) +
          "\n\nevent: done\ndata: {}\n\n",
      };
    }
    if (path === "/v1/balance") return { json: balance("0.290002") };
  };
  await page.goto("/chat");
  await page.getByRole("textbox").fill("Test");
  await page.getByRole("button", { name: "Ask" }).click();
  await expect(
    page.getByText("$0.080002 · $0.040001 to creators"),
  ).toBeVisible();
  await expect(page.getByText("$0.21").first()).toBeVisible();
  await page.getByRole("textbox").fill("More");
  await page.getByRole("button", { name: "Ask" }).click();
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "$0.25" })
      .getByRole("link", { name: "Add credits" }),
  ).toHaveAttribute("href", "/billing");
});
test("billing shows both buckets, pages ledger and opens the selected Stripe pack", async ({
  page,
}) => {
  await page.addInitScript(() => {
    sessionStorage.user = "user";
  });
  const row = {
    created_at: "2026-01-01T00:00:00Z",
    paid_delta_usd: "-0.002100",
    promo_delta_usd: "0.000000",
    id: "1",
    kind: "query",
  };
  backend = ({ path, body }) => {
    if (path === "/v1/balance")
      return {
        json: {
          ...balance("3.500000"),
          paid_balance_usd: "2.900000",
          promo_balance_usd: "0.600000",
        },
      };
    if (path === "/v1/billing/ledger")
      return { json: { items: [row], next_cursor: "older" } };
    if (path === "/v1/billing/ledger?cursor=older")
      return {
        json: {
          items: [
            {
              ...row,
              id: "2",
              kind: "starter_grant",
              paid_delta_usd: "0.000000",
              promo_delta_usd: "1.000000",
            },
          ],
        },
      };
    if (path === "/v1/billing/checkout" && body.pack_usd === 25)
      return { json: { url: "https://checkout.stripe.com/example" } };
  };
  await page.route("https://checkout.stripe.com/example", (route) =>
    route.fulfill({ body: "Stripe test" }),
  );
  await page.goto("/billing");
  for (const text of ["$2.90", "$0.60", "-$0.0021"])
    await expect(page.getByText(text)).toBeVisible();
  await page.getByRole("button", { name: "Load more" }).click();
  await expect(page.getByText("Starter grant")).toBeVisible();
  await page.getByRole("button", { name: "Buy $25" }).click();
  await expect(page).toHaveURL("https://checkout.stripe.com/example");
});
test("connect has public snippets, then shows a key once and revokes credentials", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const keys: {
    label: string;
    id: string;
    prefix: string;
    created_at: string;
  }[] = [];
  const grants = [
    {
      id: "1",
      client_name: "My editor",
      scopes: ["balance"],
      created_at: "2026-01-01T00:00:00Z",
    },
  ];
  backend = ({ path, method, body }) => {
    if (path === "/v1/api-keys" && method === "POST" && body.label === "Lab") {
      const key = {
        label: "Lab",
        id: "demo",
        prefix: "bmx_live_pre",
        created_at: "2026-01-01T00:00:00Z",
      };
      keys.push(key);
      return { json: { ...key, key: "bmx_live_prefix_test_secret" } };
    }
    if (path === "/v1/api-keys/demo" && method === "DELETE") {
      keys.pop();
      return { status: 204 };
    }
    if (path === "/v1/oauth/grants/1" && method === "DELETE") {
      grants.pop();
      return { status: 204 };
    }
    if (path === "/v1/api-keys") return { json: { items: keys } };
    if (path === "/v1/oauth/grants") return { json: { items: grants } };
  };
  await page.goto("/connect");
  await expect(
    page.getByRole("link", { name: "Add to Claude" }),
  ).toHaveAttribute(
    "href",
    "https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Biomaxx&connectorUrl=https%3A%2F%2Fapi.example.test%2Fmcp",
  );
  await expect(page.getByRole("link", { name: /SKILL.md/ })).toHaveCount(0);
  for (const client of [
    "Claude",
    "Antigravity",
    "ChatGPT",
    "Cursor",
    "Hermes",
    "Grok Bot",
    "Muse",
    "REST",
  ]) {
    await page.getByRole("button", { name: client, exact: true }).click();
    await expect(page.locator("pre").first()).toContainText(
      ["Hermes", "Grok Bot", "Muse", "REST"].includes(client)
        ? "https://api.example.test/v1/ask"
        : "https://api.example.test/mcp",
    );
  }
  await expect(page.getByRole("link", { name: /SKILL.md/ })).toHaveAttribute(
    "href",
    "https://api.example.test/skill.md",
  );
  await page
    .getByRole("main")
    .getByRole("listitem")
    .getByRole("button", { name: "Sign in", exact: true })
    .click();
  await page.getByLabel("Key label").fill("Lab");
  await page
    .locator("form")
    .getByRole("button", { name: "Create key" })
    .click();
  await page.getByRole("button", { name: "Copy key" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    "bmx_live_prefix_test_secret",
  );
  await page.reload();
  await expect(page.getByText("bmx_live_pre", { exact: false })).toBeVisible();
  await expect(page.getByText("bmx_live_prefix_test_secret")).toHaveCount(0);
  for (const name of ["Lab", "My editor"]) {
    const revoke = page.getByRole("button", { name: "Revoke " + name });
    await revoke.click();
    await expect(revoke).toHaveCount(0);
  }
});
test("consent shows verified request details and uses only the backend redirect", async ({
  page,
}) => {
  await page.addInitScript(() => {
    sessionStorage.user = "user";
  });
  backend = ({ path, method, body }) => {
    if (path !== "/v1/oauth/consent/short_token") return;
    if (method === "GET")
      return {
        json: {
          client_name: "Research bot",
          redirect_uri: "https://example.test/cb",
          scopes: ["ask", "balance"],
        },
      };
    return {
      json: {
        redirect_url:
          "https://example.test/cb?" +
          (body.approve ? "code=opaque" : "error=access_denied"),
      },
    };
  };
  await page.route("https://example.test/**", (route) =>
    route.fulfill({ body: "Agent callback" }),
  );
  for (const approve of [false, true]) {
    await page.goto(
      "/oauth/authorize?request_id=short_token&redirect_uri=https://other.test",
    );
    await expect(
      page.getByText("Research bot", { exact: false }),
    ).toBeVisible();
    await expect(page.getByText(/spend your credits/i)).toBeVisible();
    await page
      .getByRole("button", { name: approve ? "Approve" : "Deny" })
      .click();
    await expect(page).toHaveURL(
      "https://example.test/cb?" +
        (approve ? "code=opaque" : "error=access_denied"),
    );
  }
});
test("consent invites new visitors to sign up before approving", async ({
  page,
}) => {
  await page.goto("/oauth/authorize?request_id=short_token");
  await expect(
    page.getByRole("heading", { name: "Sign in or sign up to connect" }),
  ).toBeVisible();
  await expect(page.getByText(/\$1 in research credits/)).toBeVisible();
});
test("consent shows the backend's reason when a request cannot be used", async ({
  page,
}) => {
  await page.addInitScript(() => {
    sessionStorage.user = "user";
  });
  backend = ({ path }) =>
    path === "/v1/oauth/consent/short_token"
      ? { status: 409, json: { detail: "Identity conflict" } }
      : undefined;
  await page.goto("/oauth/authorize?request_id=short_token");
  await expect(page.getByText("Identity conflict")).toBeVisible();
});
const profile = {
  handle: "river",
  lifetime_earned_usd: "29.000000",
  claimable_balance_usd: "28.111111",
  citation_count: 13,
};
const me = {
  ...profile,
  x_user_id: "42",
  lifetime_withdrawn_usd: "0.000000",
  lifetime_converted_usd: "0.888889",
  withdrawable_balance_usd: "28.111111",
  earnings_hold_days: 60,
};
test("public leaderboard and shareable lookup keep payouts private on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 780 });
  backend = ({ path }) => {
    if (path === "/v1/creators")
      return { json: { items: [profile], next_cursor: "older" } };
    if (path === "/v1/creators?cursor=older")
      return { json: { items: [{ ...profile, handle: "lake" }] } };
    if (path === "/v1/creators/river") return { json: profile };
  };
  await page.goto("/creators");
  await expect(page.getByRole("link", { name: /@river/ })).toBeVisible();
  await page.getByRole("button", { name: "Load more" }).click();
  await expect(page.getByRole("link", { name: /@lake/ })).toBeVisible();
  await page.getByLabel("X handle").fill("@RiVer");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page).toHaveURL(/\/creators\/@river$/);
  await expect(page.getByText("28.111111 USDC")).toBeVisible();
  await expect(page.getByText("13", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Sign in with X to claim" }),
  ).toBeVisible();
  await expect(page.getByText("Payout history")).toHaveCount(0);
  expect(
    await page
      .locator("main")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
});
const conversion = {
  id: "conversion",
  kind: "credit_conversion",
  amount_usd: "0.000001",
  status: "confirmed",
  created_at: "2026-01-01T00:00:00Z",
};
test("link X and convert one micro-dollar to research credits", async ({
  page,
}) => {
  let converted = false;
  await page.addInitScript(() => {
    sessionStorage.user = "user";
  });
  backend = ({ path, body, idempotency }) => {
    if (path === "/v1/creator/me")
      return {
        json: converted
          ? {
              ...me,
              claimable_balance_usd: "28.111110",
              lifetime_converted_usd: "0.888890",
            }
          : me,
      };
    if (path === "/v1/creators")
      return {
        json: {
          items: [
            converted
              ? { ...profile, claimable_balance_usd: "28.111110" }
              : profile,
          ],
        },
      };
    if (path === "/v1/creator/payouts")
      return { json: { items: converted ? [conversion] : [] } };
    if (
      path === "/v1/creator/convert" &&
      body.amount_micro_usd === 1 &&
      idempotency
    ) {
      converted = true;
      return { json: conversion };
    }
    if (path === "/v1/balance" && converted)
      return { json: balance("3.500001") };
  };
  await page.goto("/creators");
  await page.getByRole("button", { name: "Link X to claim" }).click();
  await page.getByRole("button", { name: "Convert to credits" }).click();
  await page.getByLabel("Amount in USD").fill("0.000001");
  await page.getByRole("button", { name: "Convert earnings" }).click();
  await expect(page.getByText("$3.500001")).toBeVisible();
  await expect(page.getByText("0.88889 USDC")).toBeVisible();
  await expect(page.getByText(/28.11111 USDC unclaimed/)).toBeVisible();
  await expect(page.getByText(/confirmed/i)).toBeVisible();
  await page.getByRole("button", { name: "Account menu" }).click();
  await expect(
    page.getByRole("link", { name: "@river · 28.11111 USDC" }),
  ).toBeVisible();
});
test("earnings inside the hold convert to credits but not USDC", async ({
  page,
}) => {
  backend = ({ path }) => {
    if (path === "/v1/creator/me")
      return { json: { ...me, withdrawable_balance_usd: "5.000000" } };
    if (path === "/v1/creators/river") return { json: profile };
    if (path === "/v1/creator/payouts") return { json: { items: [] } };
  };
  await page.goto("/creators/@river");
  await page.getByRole("button", { name: "Sign in with X to claim" }).click();
  await expect(page.getByText("5.00 USDC")).toBeVisible();
  await expect(page.getByText(/withdrawn 60 days after/)).toBeVisible();
  await page.getByLabel("Amount in USD").fill("10.000001");
  await expect(page.getByRole("button", { name: "Claim USDC" })).toBeDisabled();
  await expect(page.getByText(/up to your withdrawable balance/)).toBeVisible();
  await page.getByRole("button", { name: "Convert to credits" }).click();
  await expect(
    page.getByRole("button", { name: "Convert earnings" }),
  ).toBeEnabled();
});
test("USDC validates destinations, keeps the same intent on retry and follows finality", async ({
  page,
}) => {
  const submitted = {
    ...conversion,
    kind: "usdc_solana",
    amount_usd: "10.000001",
    status: "submitted",
    tx_signature: "example",
    destination_address: "So11111111111111111111111111111111111111112",
  };
  const requests: Request[] = [];
  let status = "submitted";
  backend = (req) => {
    if (req.path === "/v1/creator/me") return { json: me };
    if (req.path === "/v1/creators/river") return { json: profile };
    if (req.path === "/v1/creator/payouts")
      return {
        json: { items: requests.length >= 2 ? [{ ...submitted, status }] : [] },
      };
    if (req.path === "/v1/creator/withdraw") {
      requests.push(req);
      return requests.length === 1
        ? { status: 502, json: { detail: "Connection lost" } }
        : { json: submitted };
    }
  };
  await page.goto("/creators/@river");
  await page.getByRole("button", { name: "Sign in with X to claim" }).click();
  const amount = page.getByLabel("Amount in USD");
  const claim = page.getByRole("button", { name: "Claim USDC" });
  await amount.fill("9.999999");
  await expect(claim).toBeDisabled();
  await amount.fill("10.000001");
  await expect(page.getByLabel("Privy wallet")).toBeChecked();
  await page.getByLabel("Another wallet").click();
  const address = page.getByLabel("Solana address");
  await address.fill("invalid");
  await expect(claim).toBeDisabled();
  await address.fill("11111111111111111111111111111111");
  await expect(claim).toBeEnabled();
  await page.getByLabel("Privy wallet").click();
  await claim.click();
  await expect(page.getByText(/Connection lost/)).toBeVisible();
  await claim.dblclick();
  await expect(page.getByText("submitted", { exact: true })).toBeVisible();
  expect(requests).toHaveLength(2);
  expect(requests[0].body).toEqual({
    destination_address: submitted.destination_address,
    amount_micro_usd: 10000001,
  });
  expect(requests[0].idempotency).toMatch(/^[a-f0-9-]{36}$/);
  expect(requests[0].idempotency).toBe(requests[1].idempotency);
  status = "confirmed";
  await expect(page.getByRole("link", { name: /Solscan/ })).toHaveAttribute(
    "href",
    "https://solscan.io/tx/example",
    { timeout: 15000 },
  );
});
test("a USDC transfer that fails before broadcast says so and keeps the amount", async ({
  page,
}) => {
  backend = (req) => {
    if (req.path === "/v1/creator/me") return { json: me };
    if (req.path === "/v1/creators/river") return { json: profile };
    if (req.path === "/v1/creator/payouts") return { json: { items: [] } };
    if (req.path === "/v1/creator/withdraw")
      return {
        json: {
          ...conversion,
          kind: "usdc_solana",
          amount_usd: "10.000000",
          status: "failed",
          tx_signature: null,
          destination_address: "So11111111111111111111111111111111111111112",
        },
      };
  };
  await page.goto("/creators/@river");
  await page.getByRole("button", { name: "Sign in with X to claim" }).click();
  const amount = page.getByLabel("Amount in USD");
  await amount.fill("10");
  await page.getByRole("button", { name: "Claim USDC" }).click();
  await expect(
    page.getByText(/could not be sent\. Your earnings were returned/),
  ).toBeVisible();
  await expect(amount).toHaveValue("10");
});
const research_trace = {
  version: 1,
  elapsed_ms: 1000,
  events: [
    {
      phase: "trusted_search",
      status: "completed",
      detail: {
        findings: [
          {
            id: "x1",
            claim: "Oysters are rich in zinc",
            relevance: "",
            source_urls: ["https://x.com/river/status/1"],
            handles: ["river"],
          },
        ],
      },
    },
  ],
};

test("an answer's sources start collapsed and can be expanded and collapsed", async ({
  page,
}) => {
  await page.addInitScript(() => {
    sessionStorage.user = "user";
  });
  backend = ({ path }) => {
    if (path !== "/runs/stream") return;
    const messages = [
      { type: "human", content: "Test" },
      {
        type: "ai",
        content: "Example answer.",
        citations: [{ offset: 15, evidence_id: "x1" }],
        research_trace,
      },
    ];
    return {
      stream:
        "event: values\ndata: " +
        JSON.stringify({ messages }) +
        "\n\nevent: done\ndata: {}\n\n",
    };
  };
  await page.goto("/chat");
  await page.getByRole("textbox").fill("Test");
  await page.getByRole("button", { name: "Ask" }).click();
  const toggle = page.getByRole("button", { name: "Sources (1)" });
  const source = page.getByRole("link", { name: "Open post on X" });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(source).toBeHidden();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(source).toBeVisible();
  await toggle.click();
  await expect(source).toBeHidden();
});

test("a featured page shows its prompt and cites sources like a thread", async ({
  page,
}) => {
  backend = ({ path }) =>
    path === "/featured/demo"
      ? {
          json: {
            slug: "demo",
            query: "Demo",
            description: "How to get more zinc",
            shareLinks: {},
            answer: {
              type: "ai",
              content: "Example answer.",
              citations: [{ offset: 15, evidence_id: "x1" }],
              research_trace,
            },
          },
        }
      : undefined;
  await page.goto("/featured/demo");
  await expect(page.getByText("How to get more zinc")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Source 1: @river" }),
  ).toBeVisible();
  const source = page.getByRole("link", { name: "Open post on X" });
  await expect(source).toBeHidden();
  await page.getByRole("button", { name: "Sources (1)" }).click();
  await expect(source).toBeVisible();
});

test("answer prose links each creator @handle to their X account", async ({
  page,
}) => {
  backend = ({ path }) =>
    path === "/featured/demo"
      ? {
          json: {
            slug: "demo",
            query: "Demo",
            description: "Handles",
            shareLinks: {},
            answer: {
              type: "ai",
              content:
                "**@Outdoctrination** says eat liver; @AJA_Cortes agrees. Mail me@example.com.",
              citations: [],
              research_trace,
            },
          },
        }
      : undefined;
  await page.goto("/featured/demo");
  for (const handle of ["Outdoctrination", "AJA_Cortes"]) {
    const link = page.getByRole("link", { name: `@${handle}` });
    await expect(link).toHaveAttribute("href", `https://x.com/${handle}`);
    await expect(link).toHaveAttribute("target", "_blank");
  }
  await expect(page.locator('a[href="https://x.com/example"]')).toHaveCount(0);
});

test("a paid archive source shows a lock and a link to buy it instead of its text", async ({
  page,
}) => {
  const patreon = "https://www.patreon.com/cw/grimmsapothecary";
  backend = ({ path }) =>
    path === "/featured/demo"
      ? {
          json: {
            slug: "demo",
            query: "Demo",
            description: "Bulking",
            shareLinks: {},
            answer: {
              type: "ai",
              content: "Drink a shake.",
              citations: [{ offset: 14, evidence_id: "doc-1", quote: "" }],
              research_trace: {
                version: 1,
                elapsed_ms: 1000,
                events: [
                  {
                    phase: "rag_base",
                    status: "completed",
                    detail: {
                      hits: [{ id: "doc-1", score: 0.9 }],
                      docs: {
                        "doc-1": {
                          id: "doc-1",
                          title: "Bulk Protocol",
                          author: "Grimhood",
                          section: ["Bulking Shake"],
                          text: "",
                          locked: { url: patreon, label: "Patreon" },
                        },
                      },
                    },
                  },
                ],
              },
            },
          },
        }
      : undefined;
  await page.goto("/featured/demo");
  const chip = page.getByRole("button", { name: "Source 1: Bulk Protocol" });
  await chip.hover();
  const lock = page.getByRole("link", { name: "Available on Patreon" });
  await expect(lock).toBeVisible();
  await expect(lock).toHaveAttribute("href", patreon);
  await expect(page.locator("blockquote")).toHaveCount(0);
});

test("a share link shows what it leaves out, updates on request and can be revoked", async ({
  page,
}) => {
  await page.addInitScript(() => {
    sessionStorage.user = "user";
  });
  const messages = [
    { id: "1", type: "human", content: "Is zinc safe?" },
    { id: "2", type: "ai", content: "Mostly." },
  ];
  let link: { share_id: string; new_questions: number } | null = null;
  const calls: string[] = [];
  backend = ({ path, method }) => {
    if (path === "/threads/t1/state") return { json: { values: { messages } } };
    if (path !== "/threads/t1/share") return;
    calls.push(method);
    if (method === "POST") link = { share_id: "s1", new_questions: 0 };
    if (method === "DELETE") link = null;
    if (method === "DELETE") return { status: 204 };
    return link ? { json: link } : { status: 404 };
  };
  await page.goto("/chat?threadId=t1");
  await expect(page.getByText("Mostly.")).toBeVisible();
  const share = page.getByRole("button", { name: "Share" }).first();
  const sheet = page.getByRole("dialog");

  // The first share makes the link.
  await share.click();
  await expect(sheet.getByRole("textbox")).toHaveValue(/\/share\/s1$/);
  await expect(sheet.getByText("at the point you shared it")).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Update link" })).toBeHidden();
  expect(calls).toEqual(["GET", "POST"]);
  await page.keyboard.press("Escape");

  // Later questions stay out until the owner updates the link.
  link!.new_questions = 2;
  await share.click();
  await expect(
    sheet.getByText("Your 2 newest questions aren't in this link."),
  ).toBeVisible();
  await sheet.getByRole("button", { name: "Update link" }).click();
  await expect(page.getByText("Link updated")).toBeVisible();
  await expect(sheet.getByRole("button", { name: "Update link" })).toBeHidden();

  await page.keyboard.press("Escape");

  // The Share button under an answer opens the same modal.
  await page.getByText("Mostly.").hover();
  await page.getByRole("button", { name: "Share" }).nth(1).click();
  await expect(sheet.getByRole("textbox")).toHaveValue(/\/share\/s1$/);
  await sheet.getByRole("button", { name: "Stop sharing" }).click();
  await expect(page.getByText("Stopped sharing")).toBeVisible();
  await expect(sheet).toBeHidden();
  expect(calls).toEqual(["GET", "POST", "GET", "POST", "GET", "DELETE"]);
});

test("a thread opens on its last question and asking pins the new one instead of following the answer", async ({
  page,
}) => {
  await page.addInitScript(() => {
    sessionStorage.user = "user";
  });
  const history = [
    { id: "1", type: "human", content: "First question" },
    { id: "2", type: "ai", content: "Old answer.\n\n".repeat(60) },
    { id: "3", type: "human", content: "Last question" },
    { id: "4", type: "ai", content: "Last answer.\n\n".repeat(60) },
  ];
  backend = ({ path }) => {
    if (path === "/threads/t1/state")
      return { json: { values: { messages: history } } };
    if (path === "/runs/stream") {
      const messages = [
        ...history,
        { id: "5", type: "human", content: "New question" },
        { id: "6", type: "ai", content: "New answer.\n\n".repeat(60) },
      ];
      return {
        stream:
          "event: values\ndata: " +
          JSON.stringify({ messages }) +
          "\n\nevent: done\ndata: {}\n\n",
      };
    }
  };
  // Distance from the top of the thread's view to a question.
  const topOf = (text: string) =>
    page.evaluate((text) => {
      const view = document.querySelector(".overflow-y-scroll")!;
      const question = [...document.querySelectorAll("[data-question]")].find(
        (el) => el.textContent?.includes(text),
      )!;
      return (
        question.getBoundingClientRect().top - view.getBoundingClientRect().top
      );
    }, text);
  await page.goto("/chat?threadId=t1");
  await expect(page.getByText("Last answer.").last()).toBeAttached();
  await expect.poll(() => topOf("Last question")).toBeLessThan(40);
  await page.getByPlaceholder("Your health question...").fill("New question");
  await page.getByRole("button", { name: "Ask" }).click();
  await expect(page.getByText("New answer.").last()).toBeAttached();
  await expect.poll(() => topOf("New question")).toBeLessThan(40);
  expect(await topOf("New question")).toBeGreaterThanOrEqual(0);
  await expect(
    page.getByRole("button", { name: "Scroll to bottom" }),
  ).toBeVisible();
});

test("on phones the header stays on top while scrolling and opens the menu", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 700 });
  await page.addInitScript(() => {
    sessionStorage.user = "user";
  });
  const messages = [
    { id: "1", type: "human", content: "Test" },
    { id: "2", type: "ai", content: "Long answer.\n\n".repeat(80) },
  ];
  backend = ({ path }) => {
    if (path === "/share/demo")
      return { json: { share_id: "demo", title: "Demo", first_message: "Hi" } };
    if (path === "/share/demo/state" || path === "/threads/t1/state")
      return { json: { values: { messages } } };
  };
  const header = page.getByRole("banner");
  for (const path of ["/about", "/chat?threadId=t1", "/share/demo"]) {
    await page.goto(path);
    if (path !== "/about")
      await expect(page.getByText("Long answer.").last()).toBeAttached();
    await page.mouse.move(180, 400);
    for (const distance of [-20000, 20000, -900]) {
      await page.mouse.wheel(0, distance);
      await page.waitForTimeout(200);
      expect(await header.boundingBox()).toMatchObject({ y: 0, height: 56 });
      // Nothing from the page is painted over the bar.
      expect(
        await header.evaluate((el) =>
          el.contains(document.elementFromPoint(220, 28)),
        ),
      ).toBe(true);
    }
    if (path.startsWith("/chat"))
      await page
        .getByRole("button", { name: "Share" })
        .first()
        .click({ trial: true });
    await page.getByRole("button", { name: "Open navigation" }).click();
    await expect(
      page.getByRole("dialog").getByRole("link", { name: "Nutrients" }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  await page.setViewportSize({ width: 1280, height: 700 });
  await expect(header).toBeVisible();
  await page.goto("/chat?threadId=t1");
  await expect(
    page.getByRole("button", { name: "Share" }).first(),
  ).toBeVisible();
  await expect(header).toBeHidden();
});
