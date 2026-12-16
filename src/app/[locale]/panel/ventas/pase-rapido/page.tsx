import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Ticket } from "lucide-react";
import { isLocale } from "@/i18n/config";
import { isFinanceRole } from "@/lib/auth/current-user";
import { getCurrentUser } from "@/lib/data/queries";
import { DEMO_MODE } from "@/lib/supabase/env";
import { WalkInPassForm } from "@/components/admin/walk-in-pass-form";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return {
    title: "Pase del día sin ficha",
    robots: { index: false, follow: false },
  };
}

export default async function PaseRapidoPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) redirect("/es");
  const user = await getCurrentUser();
  if (!DEMO_MODE && (!user || !isFinanceRole(user.role) || user.mfa !== "ok")) {
    redirect(`/${locale}/mi-cuenta`);
  }

  return (
    <main className="container-x min-w-0 space-y-5 py-6 sm:py-8">
      <div className="flex flex-wrap gap-2">
        <Link
          href={`/${locale}/panel/ventas/presencial`}
          className="inline-flex min-h-10 items-center gap-2 rounded-full border border-line bg-card px-4 text-sm font-semibold text-mist transition hover:border-brand hover:text-ink"
        >
          <ArrowLeft className="size-4" aria-hidden="true" /> Volver a Venta presencial
        </Link>
        <Link
          href={`/${locale}/panel/ventas`}
          className="inline-flex min-h-10 items-center rounded-full border border-line bg-card px-4 text-sm font-semibold text-mist transition hover:border-brand hover:text-ink"
        >
          Ir a Ventas
        </Link>
      </div>

      <header className="flex items-start gap-4 rounded-[1.5rem] border border-brand/25 bg-gradient-to-br from-brand/10 via-card to-card p-5 sm:p-7">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand text-onbrand">
          <Ticket className="size-5" aria-hidden="true" />
        </span>
        <div>
          <p className="eyebrow">Ventas · Visitante de paso</p>
          <h1 className="display-lg mt-2 text-ink">Pase del día sin ficha</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-fog">
            Para personas que solo quieren probar las máquinas o entrenar hoy sin registrar sus datos personales. El cobro queda ligado a tu turno abierto.
          </p>
        </div>
      </header>

      {DEMO_MODE ? (
        <p className="rounded-2xl border border-brand/30 bg-brand/5 p-4 text-sm text-fog">
          La demostración no registra cobros reales; conecta la base de datos para emitir pases del día sin ficha.
        </p>
      ) : (
        <WalkInPassForm locale={locale} />
      )}
    </main>
  );
}
