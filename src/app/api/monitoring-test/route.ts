import { sameOrigin } from "../../../lib/security/same-origin.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PREVIEW_ONLY_HEADER = "x-strong-gym-monitoring-test";

/**
 * Temporary, intentional 500 used to verify browser-side Sentry capture.
 * It is inert outside Vercel Preview and requires an explicit opt-in header.
 * Remove this route after the end-to-end check.
 */
export async function POST(request: Request) {
  if (process.env.VERCEL_ENV !== "preview") {
    return new Response(null, {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  }

  if (!sameOrigin(request)) {
    return new Response(null, {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  }

  if (request.headers.get(PREVIEW_ONLY_HEADER) !== "confirm") {
    return new Response(null, {
      status: 404,
      headers: { "Cache-Control": "no-store" },
    });
  }

  return Response.json(
    { error: "Intentional Preview-only monitoring test" },
    { status: 500, headers: { "Cache-Control": "no-store" } },
  );
}
