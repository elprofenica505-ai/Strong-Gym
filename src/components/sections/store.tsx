import { PackageOpen, CircleCheck, CircleX } from "lucide-react";
import { getDictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/config";
import { getTiendaCatalogo } from "@/lib/data/tienda";
import { Section } from "@/components/ui/section";
import { Reveal } from "@/components/ui/reveal";
import { AddToCartButton } from "@/components/cart/add-to-cart-button";

/**
 * Tienda pública: productos activos con nombre, precio, imagen y
 * disponibilidad. El precio y el stock se confirman en la base al crear
 * la orden; acá sólo se muestra el catálogo.
 */
export async function Store({ locale }: { locale: Locale }) {
  const dict = getDictionary(locale);
  const productos = await getTiendaCatalogo();

  const formatMoney = (value: number) =>
    new Intl.NumberFormat(locale === "es" ? "es-NI" : "en-US", {
      style: "currency",
      currency: "NIO",
    }).format(value);

  return (
    <Section id="tienda" className="border-b border-line bg-cloud">
      <Reveal>
        <span className="eyebrow">
          <span className="h-px w-6 bg-brand" aria-hidden="true" />
          {dict.tienda.title}
        </span>
        <h2 className="display-xl mt-4 max-w-xl text-[2rem] leading-[0.92] text-ink sm:text-[2.75rem] lg:text-[3.25rem]">
          {dict.tienda.title}
        </h2>
        <p className="mt-4 max-w-xl text-[0.9375rem] leading-relaxed text-fog sm:text-base">
          {dict.tienda.subtitle}
        </p>
      </Reveal>

      {productos.length === 0 ? (
        <div className="mt-10 rounded-3xl border border-line bg-card p-8 text-center text-fog">
          <PackageOpen className="mx-auto size-8" aria-hidden="true" />
          <p className="mt-3 text-sm">{dict.tienda.pendiente}</p>
        </div>
      ) : (
        <ul className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {productos.map((p, idx) => (
            <Reveal key={p.id} delay={idx * 60}>
              <li className="flex h-full flex-col rounded-3xl border border-line bg-card p-5">
                {p.image ? (
                  // image_data puede ser data URL; origen controlado por la base.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={p.image}
                    alt={p.name}
                    className="aspect-square w-full rounded-2xl border border-line object-cover"
                  />
                ) : (
                  <span className="grid aspect-square w-full place-items-center rounded-2xl border border-line bg-cloud text-fog">
                    <PackageOpen className="size-8" aria-hidden="true" />
                  </span>
                )}

                <p className="mt-4 text-[0.6875rem] font-semibold uppercase tracking-[0.08em] text-fog">
                  {p.category}
                </p>
                <h3 className="mt-1 font-semibold text-ink">{p.name}</h3>

                <div className="mt-3 flex items-center justify-between">
                  <span className="text-lg font-bold tabular-nums text-ink">
                    {formatMoney(p.price)}
                  </span>
                  {p.disponible ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-ok">
                      <CircleCheck className="size-4" aria-hidden="true" />
                      {dict.tienda.disponible}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-danger">
                      <CircleX className="size-4" aria-hidden="true" />
                      {dict.tienda.agotado}
                    </span>
                  )}
                </div>

                <div className="mt-4 mt-auto">
                  {p.disponible ? (
                    <AddToCartButton
                      product={{
                        product_id: p.id,
                        name: p.name,
                        price: p.price,
                        category: p.category,
                        image: p.image,
                      }}
                      label={dict.tienda.agregar}
                      className="w-full"
                    />
                  ) : (
                    <span className="block w-full rounded-full border border-line bg-cloud px-4 py-2.5 text-center text-sm font-semibold text-fog opacity-70">
                      {dict.tienda.agotado}
                    </span>
                  )}
                </div>
              </li>
            </Reveal>
          ))}
        </ul>
      )}

      <p className="mt-8 text-[0.8125rem] text-fog">{dict.tienda.pendiente}</p>
    </Section>
  );
}
