import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { isFinanceRole } from "@/lib/auth/current-user";
import { getCurrentUser } from "@/lib/data/queries";
import { getDictionary } from "@/i18n/dictionaries";
import { isLocale } from "@/i18n/config";
import { DEMO_MODE } from "@/lib/supabase/env";
import { VentasPanel } from "@/components/admin/ventas-panel";
import { ArrowLeft } from "lucide-react";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return { title: "Pedidos online", robots: { index: false, follow: false } };
}

export default async function PedidosOnlinePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) redirect("/es");
  const user = await getCurrentUser();
  if (!DEMO_MODE && (!user || !isFinanceRole(user.role) || user.mfa !== "ok")) {
    redirect(`/${locale}/mi-cuenta`);
  }
  const dict = getDictionary(locale);

  return (
    <main className="container-x space-y-5 py-7 sm:py-9">
      <Link href={`/${locale}/panel/ventas`} className="inline-flex min-h-10 items-center gap-2 rounded-full border border-line px-4 text-sm font-semibold text-mist hover:border-brand hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden="true" /> Volver a Ventas
      </Link>
      <header>
        <p className="eyebrow">Ventas · Tienda</p>
        <h1 className="display-lg mt-2 text-ink">Pedidos online</h1>
        <p className="mt-2 max-w-2xl text-fog">Confirma el pago y el pedido en una operación; revisa los datos antes de aprobar.</p>
      </header>
      <VentasPanel labels={dict.ventas} />
    </main>
  );
}
