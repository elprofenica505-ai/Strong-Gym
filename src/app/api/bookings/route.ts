import { readData } from "@/lib/data/read-result";
import { NextResponse } from "next/server";
import { siteConfig } from "@/config/site";
import { getCurrentUser, getMyBookings } from "@/lib/data/queries";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { sameOrigin } from "@/lib/security/same-origin";
import { checkRateLimit, rateLimited, WRITE_RULES } from "@/lib/security/rate-limit";
import { captureBusinessFailure } from "@/lib/monitoring/business-failure";
import { notifyCajaBookingNew } from "@/lib/alerts/dispatch";

export const dynamic = "force-dynamic";

type ErrorCode =
  | "AUTH"
  | "DEMO"
  | "FULL"
  | "ALREADY_BOOKED"
  | "LIMIT"
  | "PAST"
  | "CLASS_INACTIVE"
  | "PLAN_REQUIRED"
  | "CANCELLED"
  | "NOT_FOUND"
  | "TOO_LATE"
  | "UNCONFIRMED"
  | "UNKNOWN";

function fail(code: ErrorCode, status: number) {
  return NextResponse.json({ error: code }, { status, headers: { "Cache-Control": "private, no-store" } });
}

/** GET /api/bookings → reservas del usuario logueado. */
export async function GET() {
  if (!isSupabaseConfigured)
    return NextResponse.json({ bookings: [], mode: "demo" });

  const user = await getCurrentUser();
  if (!user)
    return NextResponse.json(
      { error: "AUTH" },
      { status: 401, headers: { "Cache-Control": "private, no-store" } },
    );

  const result = await readData(() => getMyBookings(user.id));
  if (!result.ok) {
    captureBusinessFailure("bookings", "list", "data_unavailable");
    return NextResponse.json(
      { error: "DATA_UNAVAILABLE", code: result.code },
      { status: 503, headers: { "Cache-Control": "private, no-store" } },
    );
  }
  return NextResponse.json(
    { bookings: result.data, mode: "supabase" },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

/** POST /api/bookings  { sessionId } → reserva un lugar en la clase. */
export async function POST(request: Request) {
  if (!sameOrigin(request))
    return NextResponse.json(
      { error: "ORIGIN" },
      { status: 403, headers: { "Cache-Control": "private, no-store" } },
    );
  if (!isSupabaseConfigured) return fail("DEMO", 503);

  const user = await getCurrentUser();
  if (!user) return fail("AUTH", 401);

  // Freno por cuenta: martillar «Reservar» ya no llega a la base.
  const limit = await checkRateLimit({ scope: "booking", raw: user.id, rule: WRITE_RULES.booking });
  if (!limit.allowed) return rateLimited(limit.retryAfterSeconds);

  let sessionId: string | undefined;
  try {
    const body = (await request.json()) as { sessionId?: string };
    sessionId = body.sessionId;
  } catch {
    return fail("UNKNOWN", 400);
  }

  if (typeof sessionId !== "string" || !sessionId.trim() || sessionId.length > 160) return fail("UNKNOWN", 400);

  const supabase = await getSupabaseServerClient();
  if (!supabase) return fail("DEMO", 503);

  // La validación de cupo y de duplicados vive en Postgres
  // (función book_session), así no hay condiciones de carrera.
  const { data, error } = await supabase.rpc("book_session", {
    p_session_id: sessionId,
  });

  if (error) {
    const message = `${error.message} ${error.details ?? ""}`.toUpperCase();
    if (message.includes("FULL")) return fail("FULL", 409);
    if (message.includes("ALREADY")) return fail("ALREADY_BOOKED", 409);
    if (message.includes("LIMIT")) return fail("LIMIT", 409);
    if (message.includes("PAST")) return fail("PAST", 409);
    if (message.includes("CLASS_INACTIVE")) return fail("CLASS_INACTIVE", 409);
    if (message.includes("PLAN_REQUIRED")) return fail("PLAN_REQUIRED", 409);
    if (message.includes("CANCELLED")) return fail("CANCELLED", 409);
    if (message.includes("NOT_FOUND")) return fail("NOT_FOUND", 404);
    captureBusinessFailure("bookings", "create", "unexpected_rpc_failure");
    return fail("UNKNOWN", 500);
  }

  // Un HTTP 200 con resultado vacío no demuestra una reserva guardada.
  if (!data || typeof data.id !== "string" || !data.id ||
      data.session_id !== sessionId || data.status !== "confirmed") {
    captureBusinessFailure("bookings", "create", "unconfirmed_result");
    return fail("UNCONFIRMED", 503);
  }
  await notifyCajaBookingNew({
    bookingId: data.id,
    sessionId,
    memberName: user.fullName || user.email || null,
    memberPhone: user.phone ?? null,
  });
  return NextResponse.json({ ok: true, booking: data }, {
    headers: { "Cache-Control": "private, no-store" },
  });
}

/** DELETE /api/bookings?id=... → cancela una reserva. */
export async function DELETE(request: Request) {
  if (!sameOrigin(request))
    return NextResponse.json(
      { error: "ORIGIN" },
      { status: 403, headers: { "Cache-Control": "private, no-store" } },
    );
  if (!isSupabaseConfigured) return fail("DEMO", 503);

  const user = await getCurrentUser();
  if (!user) return fail("AUTH", 401);

  const bookingId = new URL(request.url).searchParams.get("id");
  if (!bookingId) return fail("UNKNOWN", 400);

  const supabase = await getSupabaseServerClient();
  if (!supabase) return fail("DEMO", 503);

  const { error } = await supabase.rpc("cancel_booking", {
    p_booking_id: bookingId,
  });

  if (error) {
    const message = `${error.message} ${error.details ?? ""}`.toUpperCase();
    if (message.includes("NOT_FOUND")) return fail("NOT_FOUND", 404);
    if (message.includes("TOO_LATE")) return fail("TOO_LATE", 409);
    captureBusinessFailure("bookings", "cancel", "unexpected_rpc_failure");
    return fail("UNKNOWN", 500);
  }

  return NextResponse.json({
    ok: true,
    cancellationWindowHours: siteConfig.cancellationWindowHours,
  });
}
