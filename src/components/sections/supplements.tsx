import { getDictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/config";
import { demoSupplements } from "@/lib/data/demo-content";
import { Section, SectionHeading } from "@/components/ui/section";
import { Reveal } from "@/components/ui/reveal";
import { ProductShowcase, type ShowcaseProduct } from "./product-showcase";

/**
 * Suplementos y ropa deportiva — vitrina 3D interactiva.
 *
 * Los suplementos no tienen precio fijo (cambia seguido), así que se
 * muestran en la misma vitrina 3D que la tienda, pero la acción por
 * cada producto es consultar precio y disponibilidad por WhatsApp con
 * el suplemento ya escrito en el mensaje.
 */
export function Supplements({ locale }: { locale: Locale }) {
  const dict = getDictionary(locale);

  const products: ShowcaseProduct[] = demoSupplements.map((key) => ({
    id: `sup-${key}`,
    name: dict.supplements.items[key],
    category: dict.supplements.eyebrow,
    price: 0,
    disponible: true,
    image: undefined,
  }));

  const text = {
    rotate: dict.supplements.rotate,
    price: dict.supplements.priceLabel,
    available: dict.supplements.available,
    soldOut: dict.supplements.soldOut,
    buy: dict.supplements.buy,
    consult: dict.supplements.consult,
    drag: dict.supplements.drag,
    hint: dict.supplements.note,
  };

  // Plantilla con {name} (string serializable: una función cruzando la
  // frontera Server → Client causaba "error del servidor" al cargar).
  const whatsappMsg =
    locale === "es"
      ? "Hola, quiero consultar precio y disponibilidad de {name}."
      : "Hi, I would like to ask about the price and availability of {name}.";

  return (
    <Section
      id="suplementos"
      className="border-b border-line bg-vitrine"
    >
      <SectionHeading
        eyebrow={dict.supplements.eyebrow}
        title={dict.supplements.title}
        subtitle={dict.supplements.subtitle}
      />

      <Reveal delay={80} className="mt-12 sm:mt-16">
        <ProductShowcase
          products={products}
          locale={locale}
          text={text}
          mode="whatsapp"
          whatsappMsg={whatsappMsg}
        />
      </Reveal>
    </Section>
  );
}
