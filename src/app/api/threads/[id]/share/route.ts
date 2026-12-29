import { NextRequest } from "next/server";
import { forwardHeaders, proxyUpstream, withAuthedProxy } from "@/lib/backend";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ id: string }> };

// GET reads the thread's link, POST shares the thread as it is now, DELETE revokes every link.
async function proxy(req: NextRequest, routeCtx: RouteContext) {
  const { id } = await routeCtx.params;
  if (!/^[\w-]+$/.test(id)) return new Response(null, { status: 404 });
  return withAuthedProxy(async (req, ctx) => {
    const upstreamUrl = new URL(`/threads/${id}/share`, ctx.apiUrl);
    return proxyUpstream(
      upstreamUrl,
      req.method,
      forwardHeaders(req, ctx),
      null,
    );
  }, req);
}

export { proxy as GET, proxy as POST, proxy as DELETE };
