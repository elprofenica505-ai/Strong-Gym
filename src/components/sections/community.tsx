import { getDictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/config";
import { Section, SectionHeading } from "@/components/ui/section";
import { Reveal } from "@/components/ui/reveal";
import { GymPhoto } from "@/components/ui/gym-photo";

/**
 * Comunidad — trato dinámico y con carácter.
 *
 * No son tres fotos con leyenda plana: un sistema layered con la foto
 * grande de clase grupal, el testimonio de resultados con el badge
 * rojo y una banda horizontal de clientes. Las leyendas entran con
 * el barrido de Reveal y las fotos tienen zoom al pasar el cursor.
 */
export function Community({ locale }: { locale: Locale }) {
  const dict = getDictionary(locale);

  return (
    <Section
      id="comunidad"
      className="border-b border-line bg-cloud bg-[radial-gradient(900px_420px_at_50%_-10%,rgba(216,26,34,0.12),transparent_70%)]"
    >
      <SectionHeading
        eyebrow={dict.community.eyebrow}
        title={dict.community.title}
        subtitle={dict.community.subtitle}
      />

      <div className="mt-10 grid gap-4 sm:mt-14 lg:grid-cols-12">
        {/* Clases grupales / bailoterapia — foto grande con zoom */}
        <Reveal className="lg:col-span-7">
          <figure className="group relative h-full overflow-hidden rounded-3xl border border-line bg-card">
            <div className="relative aspect-[4/3] w-full">
              <GymPhoto
                src="/images/grupo.jpg"
                alt={dict.community.groupCaption}
                sizes="(max-width: 1024px) 100vw, 55vw"
                className="object-cover transition-transform duration-700 group-hover:scale-[1.04]"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-night/70 via-transparent to-transparent" />
            </div>
            <figcaption className="px-5 py-4 text-[0.8125rem] text-fog">
              {dict.community.groupCaption}
            </figcaption>
          </figure>
        </Reveal>

        {/* Testimonio de resultados — bloque rojo destacado */}
        <Reveal delay={90} className="lg:col-span-5">
          <figure className="flex h-full flex-col overflow-hidden rounded-3xl border border-brand/40 bg-gradient-to-b from-brand-soft to-card p-6 shadow-[0_28px_70px_-32px_rgba(216,26,34,0.55)] sm:p-7">
            <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-brand px-3 py-1 text-[0.625rem] font-bold tracking-[0.12em] text-onbrand uppercase">
              {dict.community.changeTitle}
            </span>
            <div className="mt-4 aspect-[4/3] w-full overflow-hidden rounded-2xl border border-line">
              <GymPhoto
                src="/images/cambio.jpg"
                alt={dict.community.changeCaption}
                sizes="(max-width: 1024px) 100vw, 40vw"
                className="object-cover"
              />
            </div>
            <figcaption className="flex-1 pt-4 text-[0.9375rem] leading-relaxed text-ink/70">
              {dict.community.changeCaption}
            </figcaption>
          </figure>
        </Reveal>

        {/* Clientes — banda horizontal con zoom */}
        <Reveal delay={150} className="lg:col-span-12">
          <figure className="group relative overflow-hidden rounded-3xl border border-line bg-card">
            <div className="relative aspect-[16/10] w-full sm:aspect-[21/9]">
              <GymPhoto
                src="/images/pareja1.jpg"
                alt={dict.community.membersCaption}
                sizes="100vw"
                className="object-cover object-top transition-transform duration-700 group-hover:scale-[1.03]"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-night/80 to-transparent" />
            </div>
            <figcaption className="px-5 py-4 text-[0.8125rem] text-fog">
              {dict.community.membersCaption}
            </figcaption>
          </figure>
        </Reveal>
      </div>
    </Section>
  );
}
