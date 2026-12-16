import { NextResponse } from "next/server";
import { isAdminRole, isFinanceRole, isStaffRole } from "@/lib/auth/current-user";
import {
  getAccountsReceivable,
  getCashierPermissions,
  getContactMessages,
  getCurrentUser,
  getTrainerAccessAdmin,
} from "@/lib/data/queries";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, max-age=30" };

/**
 * Conteos ligeros para los badges de la barra inferior. Mejor esfuerzo: si
 * una lectura falla, ese badge simplemente no se muestra (null). Cada rol
 * sólo recibe los conteos de lo que su menú permite ver.
 */
export async function GET() {
  const user = await getCurrentUser();
  if (!user || !isStaffRole(user.role)) {
    return NextResponse.json({ error: "AUTH" }, { status: 403, headers });
  }

  const admin = isAdminRole(user.role);
  const finance = isFinanceRole(user.role);

  const canViewReceivables =
    admin ||
    (finance &&
      user.mfa === "ok" &&
      (await getCashierPermissions()
        .then((permissions) => permissions.receivables)
        .catch(() => false)));

  const [trainerRequests, unreadMessages, receivables] = await Promise.all([
    admin
      ? getTrainerAccessAdmin()
          .then((access) => access.requests.filter((r) => r.status === "pending").length)
          .catch(() => null)
      : Promise.resolve(null),
    finance
      ? getContactMessages()
          .then((rows) => rows.filter((m) => !m.is_read).length)
          .catch(() => null)
      : Promise.resolve(null),
    canViewReceivables
      ? getAccountsReceivable()
          .then((rows) => rows.length)
          .catch(() => null)
      : Promise.resolve(null),
  ]);

  return NextResponse.json({ trainerRequests, unreadMessages, receivables }, { headers });
}
