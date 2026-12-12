import { notFound } from "next/navigation";
import { getDictionary } from "@/i18n/dictionaries";
import { isLocale, type Locale } from "@/i18n/config";
import { CartView } from "@/components/cart/cart-view";

export default async function CarritoPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale as Locale);

  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:py-14">
      <header className="mb-6">
        <h1 className="display-lg text-ink">{dict.cart.title}</h1>
      </header>
      <CartView
        labels={dict.cart}
        hrefTienda={`/${locale}/tienda`}
        hrefCheckout={`/${locale}/checkout`}
      />
    </main>
  );
}
