import { notFound } from "next/navigation";
import { getDictionary } from "@/i18n/dictionaries";
import { isLocale } from "@/i18n/config";
import { Store } from "@/components/sections/store";

export const metadata = { title: "Tienda" };

export default async function TiendaPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);

  return (
    <main>
      <div className="mx-auto max-w-6xl px-4 py-10 sm:py-14">
        <header className="mb-8">
          <h1 className="display-lg text-ink">{dict.tienda.title}</h1>
          <p className="mt-2 text-fog">{dict.tienda.subtitle}</p>
        </header>
      </div>
      <Store locale={locale as "es" | "en"} />
    </main>
  );
}
