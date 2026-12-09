import { PackageOpen, ShoppingBag, ShieldCheck, Truck } from "lucide-react";
import { getDictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/config";
import { getTiendaCatalogo } from "@/lib/data/tienda";
import { Reveal } from "@/components/ui/reveal";
import { ProductShowcase, type ShowcaseProduct } from "./product-showcase";

/**
 * Tienda del gimnasio — vitrina 3D interactiva.
 *
 * Los productos se muestran en un carrusel 3D con perspectiva: se rotan
 * con el cursor o el tacto, el del centro se enfoca con su precio y
 * disponibilidad, y cada uno lleva a compra (carrito) o a consulta por
 * WhatsApp. El precio y el stock se confirman en la base al crear la
 * orden; acá sólo se muestra el catálogo.
 */
export async function Store({ locale }: { locale: Locale }) {
  const dict = getDictionary(locale);
  const productos = await getTiendaCatalogo();

  const showcaseText = {
    rotate: dict.tienda.rotate,
    price: dict.tienda.priceUnit,
    available: dict.tienda.disponible,
    soldOut: dict.tienda.agotado,
    buy: dict.tienda.agregar,
    consult: dict.tienda.consult,
    drag: dict.tienda.drag,
    hint: dict.tienda.hint,
  };

  const showcaseProducts: ShowcaseProduct[] = productos.map((p) => ({
    id: p.id,
    name: p.name,
    category: p.category,
    price: p.price,
    image: p.image,
    disponible: p.disponible,
  }));

  return (
    <section
      id="tienda"
      className="relative overflow-hidden border-b border-line bg-vitrine"
    >
      {/* Luz roja superior + textura para profundidad (no infográfica) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-[radial-gradient(60%_100%_at_50%_0%,rgba(216,26,34,0.22),transparent_70%)]"
      />
      <div className="container-x relative py-16 sm:py-20 lg:py-24">
        {/* Encabezado editorial: barra roja + título grande + bajada */}
        <Reveal className="max-w-3xl">
          <div className="flex items-center gap-3">
            <span className="h-px w-10 bg-brand" aria-hidden="true" />
            <span className="eyebrow">{dict.tienda.eyebrow}</span>
          </div>
          <h2 className="display-xl mt-4 text-[2.5rem] leading-[0.9] text-ink sm:text-[3.5rem] lg:text-[4.25rem]">
            {dict.tienda.title}
          </h2>
          <p className="mt-5 max-w-xl text-[0.9375rem] leading-relaxed text-fog sm:text-base">
            {dict.tienda.subtitle}
          </p>

          {/* Señales de confianza (comercial, no infografía) */}
          <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3">
            {[
              { Icon: ShieldCheck, label: dict.tienda.disponible },
              { Icon: Truck, label: dict.tienda.pendiente },
            ].map(({ Icon, label }) => (
              <span
                key={label}
                className="inline-flex items-center gap-2 text-[0.8125rem] font-semibold text-mist"
              >
                <Icon className="size-4 text-brand-300" aria-hidden="true" />
                {label}
              </span>
            ))}
          </div>
        </Reveal>

        {productos.length === 0 ? (
          <Reveal className="mt-12">
            <div className="flex flex-col items-center gap-4 rounded-3xl border border-line bg-card/60 p-12 text-center">
              <span className="grid size-16 place-items-center rounded-2xl bg-brand-soft text-brand-300">
                <PackageOpen className="size-8" aria-hidden="true" />
              </span>
              <p className="max-w-sm text-[0.9375rem] text-fog">
                {dict.tienda.pendiente}
              </p>
            </div>
          </Reveal>
        ) : (
          <Reveal delay={80} className="mt-12 sm:mt-16">
            <ProductShowcase
              products={showcaseProducts}
              locale={locale}
              text={showcaseText}
            />
          </Reveal>
        )}

        <Reveal delay={140} className="mt-10 flex items-center justify-center gap-2 text-[0.8125rem] text-fog">
          <ShoppingBag className="size-4 text-brand-300" aria-hidden="true" />
          {dict.tienda.pendiente}
        </Reveal>
      </div>
    </section>
  );
}
