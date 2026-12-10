import { MessageCircle, FlaskConical } from "lucide-react";
import { getDictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/config";
import { demoSupplements } from "@/lib/data/demo-content";
import { Reveal } from "@/components/ui/reveal";
import { Vitrine3D } from "./store-vitrine-3d";
import type { ShowcaseProduct } from "./product-showcase";

/**
 * Suplementos y ropa deportiva — vitrina 3D REAL (WebGL / Three.js).
 *
 * Los suplementos no tienen precio fijo (cambia seguido), así que se
 * muestran en la misma vitrina 3D que la tienda, pero la acción por
 * cada producto es consultar precio y disponibilidad por WhatsApp con el
 * suplemento ya escrito en el mensaje.
 */
export function Supplements({ locale }: { locale: Locale }) {
  const dict = getDictionary(locale);

  const productImages: Record<string, string> = {
    proteina: "/images/productos/proteina.jpg",
    creatina: "/images/productos/creatina.jpg",
    preentreno: "/images/productos/preentreno.jpg",
    aminoacidos: "/images/productos/aminoacidos.jpg",
    ganador: "/images/productos/ganador.jpg",
    ropa: "/images/productos/ropa.jpg",
  };

  const products: ShowcaseProduct[] = demoSupplements.map((key) => ({
    id: `sup-${key}`,
    name: dict.supplements.items[key],
    category: dict.supplements.eyebrow,
    price: 0,
    disponible: true,
    image: productImages[key],
  }));

  // Plantilla con {name} (string serializable: una función cruzando la
  // frontera Server → Client causaba "error del servidor" al cargar).
  const whatsappMsg =
    locale === "es"
      ? "Hola, quiero consultar precio y disponibilidad de {name}."
      : "Hi, I would like to ask about the price and availability of {name}.";

  return (
    <section
      id="suplementos"
      className="relative overflow-hidden border-b border-line bg-vitrine"
    >
      {/* Luz roja inferior para profundidad */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-[radial-gradient(60%_100%_at_50%_100%,rgba(216,26,34,0.22),transparent_70%)]"
      />
      <div className="container-x relative py-16 sm:py-20 lg:py-24">
        {/* Encabezado editorial */}
        <Reveal className="max-w-3xl">
          <div className="flex items-center gap-3">
            <span className="h-px w-10 bg-brand" aria-hidden="true" />
            <span className="eyebrow">{dict.supplements.eyebrow}</span>
          </div>
          <h2 className="display-xl mt-4 text-[2.5rem] leading-[0.9] text-ink sm:text-[3.5rem] lg:text-[4.25rem]">
            {dict.supplements.title}
          </h2>
          <p className="mt-5 max-w-xl text-[0.9375rem] leading-relaxed text-fog sm:text-base">
            {dict.supplements.subtitle}
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3">
            <span className="inline-flex items-center gap-2 text-[0.8125rem] font-semibold text-mist">
              <MessageCircle className="size-4 text-brand-300" aria-hidden="true" />
              {dict.supplements.consult}
            </span>
            <span className="inline-flex items-center gap-2 text-[0.8125rem] font-semibold text-mist">
              <FlaskConical className="size-4 text-brand-300" aria-hidden="true" />
              {dict.supplements.note}
            </span>
          </div>
        </Reveal>

        <Reveal delay={80} className="mt-12 sm:mt-16">
          <Vitrine3D
            products={products}
            mode="whatsapp"
            whatsappMsg={whatsappMsg}
          />
        </Reveal>
      </div>
    </section>
  );
}
