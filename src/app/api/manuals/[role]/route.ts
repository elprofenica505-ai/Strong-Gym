import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/data/queries";
import { canReadManual, getManualDeck, isManualRole } from "@/lib/manuals";
import { DEMO_MODE } from "@/lib/supabase/env";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PPTX_MIME =
  "application/vnd.openxmlformats-officedocument.presentationml.presentation";

export async function GET(
  _request: Request,
  context: { params: Promise<{ role: string }> },
) {
  const { role } = await context.params;
  if (!isManualRole(role)) {
    return NextResponse.json({ error: "Manual no encontrado" }, { status: 404 });
  }

  const user = DEMO_MODE ? null : await getCurrentUser();
  if (!DEMO_MODE && !user) {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }
  if (!canReadManual(user, role, DEMO_MODE)) {
    return NextResponse.json({ error: "Sin permiso" }, { status: 403 });
  }

  const deck = getManualDeck(role);
  if (!deck) {
    return NextResponse.json({ error: "Manual aún no disponible" }, { status: 404 });
  }

  const safeName = path.basename(deck.pptxFilename);
  const filePath = path.join(process.cwd(), "docs", safeName);

  try {
    const buffer = await readFile(filePath);
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": PPTX_MIME,
        "Content-Disposition": `attachment; filename="${safeName}"`,
        "Content-Length": String(buffer.byteLength),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Archivo del manual no disponible" },
      { status: 404 },
    );
  }
}
