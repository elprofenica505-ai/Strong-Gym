import { Clock, Dumbbell, Music, Package, Sparkles, Zap } from "lucide-react";
import { getDictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/config";
import { Section, SectionHeading } from "@/components/ui/section";
import { Reveal } from "@/components/ui/reveal";
import { GymPhoto } from "@/components/ui/gym-photo";
import { cn } from "@/lib/utils";
import {
  BOXING_CLASS_SLUG,
  ZUMBA_CLASS_SLUG,
  selectPublicDisciplineText,
  type PublicDisciplineVisibility,
} from "@/lib/public-disciplines";

/* Un icono por cada cosa que ofrece el gimnasio, en el mismo orden
   que dict.features.items. */
const icons = [Dumbbell, Zap, Sparkles, Music, Package, Clock];

// En el mismo orden que dict.features.items: Boxeo tercero y Zumba cuarto.
const itemClassSlugs: (string | undefined)[] = [
  undefined,
  undefined,
  BOXING_CLASS_SLUG,
  ZUMBA_CLASS_SLUG,
  undefined,
  undefined,
];

/**
 * Áreas y servicios — presentación con jerarquía tipográfica marcada.
 *
 * No es una lista de tarjetas planas: un encabezado en negro con la
 * foto real de la sala, y debajo un sistema de tarjetas con ícono
 * grande, número de índice, título display y descripción, con resalte
 * rojo y glow al pasar el cursor. El movimiento es con propósito
 * (resalte y elevación), no micro-animaciones sueltas.
 */
export function Features({
  locale,
  showBoxing = true,
  showZumba = true,
}: { locale: Locale } & Partial<PublicDisciplineVisibility>) {
  const dict = getDictionary(locale);
  const visibility = { showBoxing, showZumba };
  const subtitle = selectPublicDisciplineText(visibility, {
    both: dict.features.subtitle,
    boxingOnly: dict.features.subtitleBoxingOnly,
    danceOnly: dict.features.subtitleDanceOnly,
    weightsOnly: dict.features.subtitleWeightsOnly,
  });
  const items = dict.features.items
    .map((item, index) => ({ item, index }))
    .filter(({ index }) => {
      const slug = itemClassSlugs[index];
      if (slug === BOXING_CLASS_SLUG) return showBoxing;
      if (slug === ZUMBA_CLASS_SLUG) return showZumba;
      return true;
    });

  return (
    <Section
      id="por-que"
      className="border-b border-line bg-night bg-[radial-gradient(1000px_480px_at_80%_-10%,rgba(216,26,34,0.16),transparent_70%)]"
    >
      <SectionHeading
        light
        eyebrow={dict.features.eyebrow}
        title={dict.features.title}
        subtitle={subtitle}
      />

      {/* Foto real de la sala, con grilla y glow: rompe la sensación
          de catálogo de texto plano. */}
      <Reveal delay={60} className="mt-10 sm:mt-14">
        <figure className="group relative h-52 overflow-hidden rounded-3xl border border-white/10 sm:h-64 lg:h-80">
          <GymPhoto
            src="/images/sala1.jpg"
            alt=""
            sizes="(max-width: 1024px) 100vw, 1200px"
            className="object-cover object-center saturate-[0.8] transition-all duration-700 group-hover:scale-[1.04] group-hover:saturate-[1.1]"
          />
          <div
            className="absolute inset-0 bg-gradient-to-t from-night/90 via-night/30 to-transparent"
            aria-hidden="true"
          />
          <div
            className="absolute inset-0 bg-grid-dark opacity-40"
            aria-hidden="true"
          />
          <div
            className="absolute inset-0 bg-[radial-gradient(600px_240px_at_15%_100%,rgba(216,26,34,0.4),transparent_70%)]"
            aria-hidden="true"
          />
        </figure>
      </Reveal>

      {/* Sistema de tarjetas con jerarquía marcada */}
      <div className="mt-10 grid gap-px overflow-hidden rounded-3xl border border-line bg-line sm:mt-14 sm:grid-cols-2 lg:grid-cols-3">
        {items.map(({ item, index }) => {
          const Icon = icons[index % icons.length];

          return (
            <Reveal
              key={item.title}
              delay={index * 70}
              className="group bg-card p-6 transition-colors duration-300 hover:bg-card-2 sm:p-7 lg:p-8"
            >
              <div className="flex items-start gap-5">
                <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand-300 ring-1 ring-brand/20 transition-all duration-300 group-hover:bg-brand group-hover:text-onbrand group-hover:shadow-[0_14px_40px_-12px_rgba(216,26,34,0.7)]">
                  <Icon className="size-5.5" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-3">
                    <span className="display-xl text-[0.75rem] leading-none text-brand/50 tabular-nums">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <h3 className="display-xl text-[1.25rem] leading-none text-ink">
                      {item.title}
                    </h3>
                  </div>
                  <p className="mt-3 text-[0.875rem] leading-relaxed text-fog">
                    {item.text}
                  </p>
                </div>
              </div>
              {/* Línea de resalte rojo que crece al pasar el cursor */}
              <span
                className={cn(
                  "mt-5 h-px w-full origin-left scale-x-0 bg-brand transition-transform duration-500 group-hover:scale-x-100",
                )}
                aria-hidden="true"
              />
            </Reveal>
          );
        })}
      </div>
    </Section>
  );
}
