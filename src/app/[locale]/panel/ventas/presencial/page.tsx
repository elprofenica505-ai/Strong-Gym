import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isFinanceRole } from "@/lib/auth/current-user";
import { getCurrentUser } from "@/lib/data/queries";
import { isLocale } from "@/i18n/config";
import { DEMO_MODE } from "@/lib/supabase/env";
import { SectionHeading } from "@/components/ui/section";
import { PanelActionCard } from "@/components/admin/panel-action-card";
import { ArrowLeft, ClipboardCheck, UserPlus, UsersRound } from "lucide-react";
import Link from "next/link";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return { title: "Venta presencial", robots: { index: false, follow: false } };
}

export default async function VentaPresencialPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: rawLocale } = await params;
  const locale = isLocale(rawLocale) ? rawLocale : "es";
  const user = await getCurrentUser();
  if (!DEMO_MODE && (!user || !isFinanceRole(user.role) || user.mfa !== "ok")) {
    redirect(`/${locale}/mi-cuenta`);
  }
  const prefix = `/${locale}/panel`;

  return (
    <>
      <section className="border-b border-brand/20 bg-gradient-to-br from-cloud via-paper to-brand/5 py-8 sm:py-11">
        <div className="container-x">
          <Link href={`${prefix}/ventas`} className="mb-4 inline-flex min-h-10 items-center gap-2 rounded-full border border-line bg-card px-4 text-sm font-semibold text-mist transition hover:border-brand hover:text-ink">
            <ArrowLeft className="size-4" aria-hidden="true" /> Volver a Ventas
          </Link>
          <SectionHeading
            eyebrow="Ventas · Presencial"
            title="Inicia la atención"
            subtitle="Busca primero para evitar fichas duplicadas. Después eliges si vas a cobrar, registrar una entrada o dar de alta a alguien nuevo."
          />
        </div>
      </section>
      <section className="py-7 sm:py-10">
        <div className="container-x">
          <ol className="mb-5 grid gap-3 sm:grid-cols-3" aria-label="Pasos de venta presencial">
            {[
              ["1", "Identificar", "Cliente actual, cliente nuevo o visita."],
              ["2", "Elegir la operación", "Cobro, producto o entrada."],
              ["3", "Confirmar", "Revisar el importe y guardar una sola vez."],
            ].map(([number, title, detail]) => (
              <li key={number} className="flex gap-3 rounded-2xl border border-line bg-card p-4">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand text-sm font-bold text-onbrand">{number}</span>
                <span><strong className="block text-sm text-ink">{title}</strong><span className="mt-1 block text-xs leading-relaxed text-fog">{detail}</span></span>
              </li>
            ))}
          </ol>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            <PanelActionCard
              href={`${prefix}/clientes?intent=sale`}
              title="Buscar cliente y cobrar"
              description="Al elegir una ficha se abre directamente el cobro del servicio. Desde el mismo cobro puedes agregar productos con stock."
              eyebrow="Cliente registrado"
              Icon={UsersRound}
              emphasis="primary"
            />
            <PanelActionCard
              href={`${prefix}/clientes?intent=new-sale`}
              title="Crear cliente y cobrar"
              description="Primero busca para evitar duplicados. Si no existe, crea la ficha y continúa al cobro sin volver a Caja."
              eyebrow="Alta + venta en un recorrido"
              Icon={UserPlus}
            />
            <PanelActionCard
              href={`${prefix}/clientes?intent=checkin`}
              title="Cobrar pase y registrar entrada"
              description="Busca por nombre o usa QR. Puedes confirmar solo la entrada o elegir una tarifa y cobrarla en el mismo paso."
              eyebrow="Recepción rápida"
              Icon={ClipboardCheck}
            />
          </div>
          <p className="mt-5 rounded-2xl border border-line bg-card p-4 text-sm leading-relaxed text-fog">
            ¿Solo vende un producto a alguien sin ficha? Usa <Link className="font-semibold text-brand-300 underline underline-offset-2" href={`${prefix}/ventas/productos`}>Venta de producto</Link>; no se crea un cliente a la fuerza.
          </p>
        </div>
      </section>
    </>
  );
}
