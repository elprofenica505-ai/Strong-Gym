import { notFound } from "next/navigation";
import { getDictionary } from "@/i18n/dictionaries";
import { isLocale } from "@/i18n/config";
import { CheckoutFlow } from "@/components/checkout/checkout-flow";
import { getTiendaMetodosPago } from "@/lib/data/tienda";
import { getPlansVenta } from "@/lib/data/planes-venta";

export default async function CheckoutPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  const metodos = await getTiendaMetodosPago();
  const plans = await getPlansVenta(locale);

  return (
    <main className="mx-auto max-w-xl px-4 py-10 sm:py-14">
      <header className="mb-6">
        <h1 className="display-lg text-ink">{dict.checkout.title}</h1>
        <p className="mt-2 text-fog">{dict.checkout.subtitle}</p>
      </header>
      <CheckoutFlow
        labels={dict.checkout}
        metodos={metodos}
        plans={plans}
        locale={locale}
        hrefCarrito={`/${locale}/carrito`}
      />
    </main>
  );
}
