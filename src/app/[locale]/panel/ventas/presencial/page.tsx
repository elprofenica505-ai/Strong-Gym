import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isFinanceRole } from "@/lib/auth/current-user";
import { getCurrentUser } from "@/lib/data/queries";
import { isLocale } from "@/i18n/config";
import { DEMO_MODE } from "@/lib/supabase/env";
import { SectionHeading } from "@/components/ui/section";
import { PanelActionCard } from "@/components/admin/panel-action-card";
import { ArrowLeft, ArrowRight, ClipboardCheck, ShoppingBag, Ticket, UserPlus, UsersRound } from "lucide-react";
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
            subtitle="Cada acceso tiene un propósito distinto: cobrar a un cliente registrado, dar de alta a alguien nuevo o emitir un pase del día a un visitante sin crear ficha."
          />
        </div>
      </section>
      <section className="py-7 sm:py-10">
        <div className="container-x">
          <ol className="mb-5 grid gap-3 sm:grid-cols-3" aria-label="Pasos de venta presencial">
            {[
              ["1", "Identificar", "Cliente actual, nuevo o visitante de paso."],
              ["2", "Elegir la operación", "Plan con ficha, pase rápido o producto."],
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
              description="Busca por nombre o QR para abrir sus vigencias y calendarios, cobrar un pase o plan y sumar productos. Puedes marcar su entrada ahí mismo."
              eyebrow="Cliente registrado"
              Icon={UsersRound}
              emphasis="primary"
            />
            <PanelActionCard
              href={`${prefix}/clientes?intent=new-sale`}
              title="Crear cliente y cobrar"
              description="Primero busca para evitar duplicados. Si es socio nuevo, crea su ficha y pasa directo a cobrar su plan o pase."
              eyebrow="Alta + venta en un recorrido"
              Icon={UserPlus}
            />
            <PanelActionCard
              href={`${prefix}/ventas/pase-rapido`}
              title="Pase del día sin ficha"
              description="Para alguien de la calle que solo quiere entrenar hoy o probar las máquinas sin registrar datos. Suma a tu turno y emite comprobante."
              eyebrow="Visitante de paso"
              Icon={Ticket}
            />
          </div>
          <div className="mt-6 grid gap-3 sm:grid-cols-2" aria-label="Otros accesos rápidos de recepción">
            <Link
              href={`${prefix}/ventas/productos`}
              className="group flex items-center justify-between gap-3 rounded-2xl border border-line bg-card p-4 transition hover:border-brand/50"
            >
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand-300">
                  <ShoppingBag className="size-4" aria-hidden="true" />
                </span>
                <div>
                  <strong className="block text-sm text-ink">Solo vender un producto (con o sin ficha)</strong>
                  <span className="mt-0.5 block text-xs leading-relaxed text-fog">
                    Agua, bebidas o suplementos. Elegí «Venta particular» si compra alguien sin ficha.
                  </span>
                </div>
              </div>
              <ArrowRight className="size-4 shrink-0 text-fog transition group-hover:translate-x-0.5 group-hover:text-brand-300" aria-hidden="true" />
            </Link>
            <Link
              href={`${prefix}/clientes?intent=checkin`}
              className="group flex items-center justify-between gap-3 rounded-2xl border border-line bg-card p-4 transition hover:border-brand/50"
            >
              <div className="flex items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand/10 text-brand-300">
                  <ClipboardCheck className="size-4" aria-hidden="true" />
                </span>
                <div>
                  <strong className="block text-sm text-ink">Solo registrar entrada (QR o nombre)</strong>
                  <span className="mt-0.5 block text-xs leading-relaxed text-fog">
                    Para socios que ya tienen plan vigente y solo pasan a marcar su asistencia.
                  </span>
                </div>
              </div>
              <ArrowRight className="size-4 shrink-0 text-fog transition group-hover:translate-x-0.5 group-hover:text-brand-300" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
