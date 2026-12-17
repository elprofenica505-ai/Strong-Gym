import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ManualDeckViewer } from "@/components/manuals/manual-deck-viewer";
import { isLocale } from "@/i18n/config";
import { isStaffRole } from "@/lib/auth/current-user";
import { getCurrentUser } from "@/lib/data/queries";
import { canReadManual, getManualDeck } from "@/lib/manuals";
import { DEMO_MODE } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: "Ayuda · Manual de cliente",
    robots: { index: false, follow: false },
  };
}

export default async function MiCuentaAyudaPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) redirect("/es");

  const user = DEMO_MODE ? null : await getCurrentUser();
  if (!DEMO_MODE) {
    if (!user) redirect(`/${locale}/ingresar`);
    // El personal usa su propia pantalla en /panel/ayuda según su rol.
    if (isStaffRole(user.role)) redirect(`/${locale}/panel/ayuda`);
    if (!canReadManual(user, "cliente", false)) redirect(`/${locale}/mi-cuenta`);
  }

  const deck = getManualDeck("cliente");
  if (!deck) redirect(`/${locale}/mi-cuenta`);

  return (
    <main className="container-x min-w-0 space-y-6 py-8 sm:py-10">
      <header className="space-y-2">
        <Link
          href={`/${locale}/mi-cuenta`}
          className="inline-flex items-center gap-2 text-[0.75rem] text-fog transition-colors hover:text-ink"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          {locale === "en" ? "Back to My account" : "Volver a Mi cuenta"}
        </Link>
        <h1 className="display-xl text-[1.75rem] sm:text-[2.25rem]">
          {deck.shortTitle}
        </h1>
        <p className="max-w-2xl text-[0.875rem] leading-relaxed text-fog">
          Consultá paso a paso cómo usar tu cuenta, tu carnet digital, las reservas y tus ejercicios, o descargá la presentación.
        </p>
      </header>

      <ManualDeckViewer
        deck={deck}
        downloadHref="/api/manuals/cliente"
      />
    </main>
  );
}
