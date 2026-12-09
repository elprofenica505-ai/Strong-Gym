import { PackageOpen } from "lucide-react";
import { getDictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/config";
import { getTiendaCatalogo } from "@/lib/data/tienda";
import { Section, SectionHeading } from "@/components/ui/section";
import { Reveal } from "@/components/ui/reveal";
import { ProductShowcase, type ShowcaseProduct } from "./product-showcase";

/**
 * Tienda del gimnasio — vitrina 3D interactiva.
 *
 * Los productos se muestran en un carrusel 3D con perspectiva: se
 * rotan con el cursor o el tacto, el del centro se enfoca con su
 * precio y disponibilidad, y cada uno lleva a compra (carrito) o a
 * consulta por WhatsApp. El precio y el stock se confirman en la base
 * al crear la orden; acá sólo se muestra el catálogo.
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
    <Section
      id="tienda"
      className="border-b border-line bg-vitrine"
    >
      <SectionHeading
        eyebrow={dict.tienda.eyebrow}
        title={dict.tienda.title}
        subtitle={dict.tienda.subtitle}
      />

      {productos.length === 0 ? (
        <Reveal className="mt-10">
          <div className="rounded-3xl border border-line bg-card p-10 text-center">
            <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-brand-soft text-brand-300">
              <PackageOpen className="size-7" aria-hidden="true" />
            </span>
            <p className="mt-4 text-[0.9375rem] text-fog">{dict.tienda.pendiente}</p>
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

      <Reveal delay={120} className="mt-8">
        <p className="text-[0.8125rem] text-fog">{dict.tienda.pendiente}</p>
      </Reveal>
    </Section>
  );
}
