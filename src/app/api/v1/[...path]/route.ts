import { NextRequest, NextResponse } from "next/server";
import { forwardHeaders, proxyUpstream, withAuthedProxy } from "@/lib/backend";
import { isPublicPath } from "@/lib/public-routes";

async function route(req: NextRequest) {
  const path = req.nextUrl.pathname.slice("/api/v1/".length);
  const isPublic = req.method === "GET" && isPublicPath("/" + path);
  const allowed: Record<string, RegExp> = {
    GET: /^(balance|billing\/ledger|api-keys|oauth\/grants|oauth\/consent\/[\w-]+|creator\/(me|payouts))$/,
    POST: /^(billing\/checkout|api-keys|oauth\/consent\/[\w-]+|creator\/(convert|withdraw))$/,
    DELETE: /^(api-keys|oauth\/grants)\/[\w-]+$/,
  };
  if (!isPublic && !allowed[req.method]?.test(path))
    return NextResponse.json({ detail: "Not found" }, { status: 404 });
  return withAuthedProxy(
    async (req, ctx) => {
      const url = new URL("/v1/" + path, ctx.apiUrl);
      url.search = req.nextUrl.search;
      return proxyUpstream(url, req.method, forwardHeaders(req, ctx), req.body);
    },
    req,
    isPublic,
  );
}

export { route as GET, route as POST, route as DELETE };
