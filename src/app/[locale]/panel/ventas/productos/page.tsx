import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { isFinanceRole } from "@/lib/auth/current-user";
import { getCurrentUser } from "@/lib/data/queries";
import { isLocale } from "@/i18n/config";
import { DEMO_MODE } from "@/lib/supabase/env";
import { ProductManager } from "@/components/products/product-manager";
import { ArrowLeft, ShoppingBag } from "lucide-react";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return { title: "Venta de productos", robots: { index: false, follow: false } };
}

export default async function VentaProductosPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) redirect("/es");
  const user = await getCurrentUser();
  if (!DEMO_MODE && (!user || !isFinanceRole(user.role) || user.mfa !== "ok")) {
    redirect(`/${locale}/mi-cuenta`);
  }

  return (
    <main className="container-x min-w-0 space-y-5 py-6 sm:py-8">
      <Link href={`/${locale}/panel/ventas`} className="inline-flex min-h-10 items-center gap-2 rounded-full border border-line px-4 text-sm font-semibold text-mist hover:border-brand hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden="true" /> Volver a Ventas
      </Link>
      <header className="flex items-start gap-4 rounded-[1.5rem] border border-brand/25 bg-gradient-to-br from-brand/10 via-card to-card p-5 sm:p-7">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand text-onbrand"><ShoppingBag className="size-5" aria-hidden="true" /></span>
        <div>
          <p className="eyebrow">Ventas · Mostrador</p>
          <h1 className="display-lg mt-2 text-ink">Venta de productos</h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-fog">Elige un producto y registra el cobro. Puedes asociarlo a un cliente existente o hacer una venta particular sin crear una ficha.</p>
        </div>
      </header>
      {DEMO_MODE ? (
        <p className="rounded-2xl border border-brand/30 bg-brand/5 p-4 text-sm text-fog">La demostración no usa inventario real; conecta la base de pruebas para cargar productos y completar ventas.</p>
      ) : (
        <ProductManager initialAction="sale" />
      )}
    </main>
  );
}
