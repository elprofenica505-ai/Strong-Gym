import type { Metadata } from "next";
import { Boxing } from "@/components/sections/boxing";
import { ClassesGrid } from "@/components/sections/classes-grid";
import { Coaches } from "@/components/sections/coaches";
import { Community } from "@/components/sections/community";
import { Contact } from "@/components/sections/contact";
import { CtaBand } from "@/components/sections/cta-band";
import { Faq } from "@/components/sections/faq";
import { Features } from "@/components/sections/features";
import { Gallery } from "@/components/sections/gallery";
import { Hero } from "@/components/sections/hero";
import { Marquee } from "@/components/sections/marquee";
import { Plans } from "@/components/sections/plans";
import { Rules } from "@/components/sections/rules";
import { Store } from "@/components/sections/store";
import { Supplements } from "@/components/sections/supplements";
import { Testimonials } from "@/components/sections/testimonials";
import { TrialForm } from "@/components/sections/trial-form";
import { getDictionary } from "@/i18n/dictionaries";
import { isLocale } from "@/i18n/config";
import { homeJsonLd, serializeJsonLd } from "@/lib/structured-data";
import { fotoDisponible } from "@/components/ui/gym-photo";
import { getPublicDisciplineState } from "@/lib/data/public-discipline-state";
import { selectPublicDisciplineText } from "@/lib/public-disciplines";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const dict = getDictionary(locale);
  const { visibility } = await getPublicDisciplineState();

  return {
    title: { absolute: dict.meta.title },
    description: selectPublicDisciplineText(visibility, {
      both: dict.meta.description,
      boxingOnly: dict.meta.descriptionBoxingOnly,
      danceOnly: dict.meta.descriptionDanceOnly,
      weightsOnly: dict.meta.descriptionWeightsOnly,
    }),
  };
}

/**
 * Portada — arquitectura de conversión.
 *
 * El flujo de lectura está jerarquizado para cerrar ventas:
 *  1. Hero: impacto y primer mensaje.
 *  2. Cinta: ritmo visual de marca.
 *  3. Formulario de clase de prueba: captación de lead (primera conversión).
 *  4. Planes y precios: lectura inmediata, el plan principal destaca.
 *  5. Suplementos (vitrina 3D): segundo ingreso + consulta WhatsApp.
 *  6. Testimonios, áreas, disciplinas, boxeo.
 *  7. Tienda (vitrina 3D), galería, comunidad, equipo, normas.
 *  8. FAQ, contacto y banda final de conversión.
 */
export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const safeLocale = isLocale(locale) ? locale : "es";
  const dict = getDictionary(safeLocale);
  const { activeClassSlugs, visibility } = await getPublicDisciplineState();

  return (
    <>
      <script
        type="application/ld+json"
        // Datos estructurados para Google (negocio local)
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd(homeJsonLd(safeLocale, dict, visibility)),
        }}
      />

      <Hero
        fachada={fotoDisponible("/images/fachada.jpg")}
        showBoxing={visibility.showBoxing}
        showZumba={visibility.showZumba}
      />
      <Marquee
        locale={safeLocale}
        showBoxing={visibility.showBoxing}
        showZumba={visibility.showZumba}
      />
      {/* Captación primero: el formulario de clase de prueba crea el lead. */}
      <TrialForm />
      {/* Venta: planes y precios, con el plan principal destacado. */}
      <Plans locale={safeLocale} activeClassSlugs={activeClassSlugs} />
      {/* Tienda: vitrina 3D interactiva (carrito + WhatsApp) — visible de inmediato. */}
      <Store locale={safeLocale} />
      {/* Segundo ingreso: suplementos en vitrina 3D + consulta WhatsApp. */}
      <Supplements locale={safeLocale} />
      <Testimonials locale={safeLocale} />
      <Features
        locale={safeLocale}
        showBoxing={visibility.showBoxing}
        showZumba={visibility.showZumba}
      />
      <ClassesGrid locale={safeLocale} />
      {visibility.showBoxing ? <Boxing locale={safeLocale} /> : null}
      <Gallery locale={safeLocale} />
      <Community locale={safeLocale} />
      <Coaches locale={safeLocale} showBoxing={visibility.showBoxing} />
      <Rules locale={safeLocale} />
      <Faq
        locale={safeLocale}
        showBoxing={visibility.showBoxing}
        showZumba={visibility.showZumba}
      />
      <Contact
        locale={safeLocale}
        showBoxing={visibility.showBoxing}
        showZumba={visibility.showZumba}
      />
      <CtaBand locale={safeLocale} />
    </>
  );
}
