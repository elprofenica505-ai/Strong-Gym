import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { isFinanceRole } from "@/lib/auth/current-user";
import { getCurrentUser } from "@/lib/data/queries";
import { isLocale } from "@/i18n/config";
import { DEMO_MODE } from "@/lib/supabase/env";
import { SectionHeading } from "@/components/ui/section";
import { PanelActionCard } from "@/components/admin/panel-action-card";
import { BadgeDollarSign, ContactRound, Package, ShoppingBag, Ticket, UsersRound } from "lucide-react";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return { title: "Ventas", robots: { index: false, follow: false } };
}

export default async function VentasPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: rawLocale } = await params;
  const locale = isLocale(rawLocale) ? rawLocale : "es";
  const user = await getCurrentUser();
  if (!DEMO_MODE && (!user || !isFinanceRole(user.role) || user.mfa !== "ok")) {
    redirect(`/${locale}/mi-cuenta`);
  }
  const prefix = `/${locale}/panel`;

  return (
    <>
      <section className="border-b border-brand/20 bg-gradient-to-br from-cloud via-paper to-brand/5 py-9 sm:py-12">
        <div className="container-x">
          <SectionHeading
            eyebrow="Área de trabajo · Ventas"
            title="¿Qué tipo de venta vas a atender?"
            subtitle="Cada opción abre el flujo que le corresponde. No hace falta pasar por el panel general de Caja para iniciar una venta."
          />
        </div>
      </section>
      <section className="py-7 sm:py-10">
        <div className="container-x space-y-8">
          <div>
            <p className="mb-3 text-sm font-bold text-ink">Atención presencial</p>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              <PanelActionCard
                href={`${prefix}/ventas/presencial`}
                title="Venta presencial"
                description="Busca a un cliente, crea su ficha si hace falta y cobra un plan o servicio. Desde la ficha también puedes registrar la entrada."
                eyebrow="Flujo guiado · cliente y cobro"
                Icon={BadgeDollarSign}
                emphasis="primary"
              />
              <PanelActionCard
                href={`${prefix}/ventas/pase-rapido`}
                title="Pase del día sin ficha"
                description="Cobra un pase de prueba o visita única sin registrar datos del cliente. Suma a tu turno abierto y emite comprobante."
                eyebrow="Visitante de paso · sin ficha"
                Icon={Ticket}
              />
              <PanelActionCard
                href={`${prefix}/ventas/productos`}
                title="Venta de producto"
                description="Elige productos con stock, indica si compra un cliente del gimnasio o una persona sin ficha y cobra en el mismo flujo."
                eyebrow="Mostrador · con o sin ficha"
                Icon={ShoppingBag}
              />
            </div>
          </div>
          <div>
            <p className="mb-3 text-sm font-bold text-ink">Seguimiento comercial</p>
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              <PanelActionCard
                href={`${prefix}/ventas/online`}
                title="Pedidos online"
                description="Revisa pagos pendientes de verificar y confirma o rechaza pedidos de la tienda."
                eyebrow="Tienda web"
                Icon={Package}
              />
              <PanelActionCard
                href={`${prefix}/operacion?tab=leads`}
                title="Prospectos"
                description="Da seguimiento a personas interesadas, registra el próximo contacto y conviértelas en clientes."
                eyebrow="Embudo de ventas"
                Icon={UsersRound}
              />
              <PanelActionCard
                href={`${prefix}/operacion?tab=messages`}
                title="Mensajes de contacto"
                description="Lee y responde consultas generales del gimnasio, separadas de las reservas de clases."
                eyebrow="Bandeja de consultas"
                Icon={ContactRound}
              />
            </div>
          </div>
          <p className="rounded-2xl border border-line bg-card px-4 py-3 text-xs leading-relaxed text-fog">
            Los cobros se confirman con las reglas y permisos actuales. Si una operación queda pendiente de confirmar, revisa primero el comprobante antes de volver a enviarla.
          </p>
        </div>
      </section>
    </>
  );
}
