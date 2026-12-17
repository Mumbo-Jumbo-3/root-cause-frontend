import { NextRequest, NextResponse } from "next/server";

const HOP_BY_HOP = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailers",
  "transfer-encoding",
  "upgrade",
  "host",
  "content-length",
]);

const RESPONSE_HEADER_BLOCKLIST = new Set([...HOP_BY_HOP, "content-encoding"]);

export interface ProxyContext {
  apiUrl: string;
  authToken: string | null;
}

export async function withAuthedProxy(
  handler: (req: NextRequest, ctx: ProxyContext) => Promise<Response>,
  req: NextRequest,
  isPublic = false,
): Promise<Response> {
  const authToken = isPublic ? null : req.headers.get("authorization");
  if (!isPublic && !authToken?.startsWith("Bearer ")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const apiUrl = process.env.LANGGRAPH_API_URL;
  if (!apiUrl) {
    return NextResponse.json(
      { error: "LANGGRAPH_API_URL not configured" },
      { status: 500 },
    );
  }

  return handler(req, { apiUrl, authToken });
}

export function forwardHeaders(req: NextRequest, ctx: ProxyContext): Headers {
  const headers = new Headers();
  for (const name of [
    "content-type",
    "accept",
    "idempotency-key",
  ]) {
    const value = req.headers.get(name);
    if (value) headers.set(name, value);
  }
  // Privy keeps the identity token current in this same-origin cookie. The backend
  // reads its signed linked accounts on first login and on creator routes.
  const identityToken = req.cookies.get("privy-id-token")?.value;
  if (identityToken) headers.set("privy-id-token", identityToken);
  if (ctx.authToken) headers.set("authorization", ctx.authToken);
  return headers;
}

export async function proxyUpstream(
  upstreamUrl: URL,
  method: string,
  headers: Headers,
  body: BodyInit | null,
): Promise<Response> {
  const upstream = await fetch(upstreamUrl, {
    method,
    headers,
    body,
    // @ts-expect-error duplex required for streaming request bodies in Node fetch
    duplex: body && typeof body !== "string" ? "half" : undefined,
    cache: "no-store",
    redirect: "manual",
  });

  const responseHeaders = new Headers();
  upstream.headers.forEach((value, key) => {
    if (!RESPONSE_HEADER_BLOCKLIST.has(key.toLowerCase())) {
      responseHeaders.set(key, value);
    }
  });

  responseHeaders.set("cache-control", "private, no-store");
  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders,
  });
}
