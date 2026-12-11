import { Star } from "lucide-react";
import { getDictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/config";
import { Section, SectionHeading } from "@/components/ui/section";
import { Reveal } from "@/components/ui/reveal";

export function Testimonials({ locale }: { locale: Locale }) {
  const dict = getDictionary(locale);

  // El testimonio con foto vive en la sección Comunidad. Esta sección
  // sólo aparece cuando el gimnasio cargue reseñas escritas reales.
  if (dict.testimonials.items.length === 0) return null;

  return (
    <Section
      id="opiniones"
      className="border-b border-white/10 bg-night bg-[radial-gradient(900px_420px_at_50%_115%,rgba(216,26,34,0.16),transparent_70%)]"
    >
      <SectionHeading
        light
        title={dict.testimonials.title}
        subtitle={dict.testimonials.subtitle}
      />

      <div className="mt-10 grid gap-4 sm:mt-14 lg:grid-cols-3">
        {dict.testimonials.items.map((item, index) => (
          <Reveal key={item.name} delay={index * 80} className="h-full">
            <figure className="flex h-full flex-col rounded-2xl border border-white/10 bg-white/[0.04] p-6 transition-all duration-300 hover:-translate-y-1 hover:border-brand/40 backdrop-blur-sm sm:p-7">
              <div className="flex gap-1" aria-label="5/5">
                {Array.from({ length: 5 }).map((_, starIndex) => (
                  <Star
                    key={starIndex}
                    className="size-4 fill-brand text-brand"
                    aria-hidden="true"
                  />
                ))}
              </div>

              <blockquote className="mt-5 flex-1">
                <p className="text-[0.9375rem] leading-relaxed text-white/70">
                  <span className="display-xl mr-1 text-[1.5rem] leading-none text-brand/60" aria-hidden="true">
                    &ldquo;
                  </span>
                  {item.quote}
                </p>
              </blockquote>

              <figcaption className="mt-6 flex items-center gap-3 border-t border-white/10 pt-5">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand/15 text-[0.75rem] font-bold text-brand-300">
                  {item.name.charAt(0)}
                </span>
                <span>
                  <span className="block text-[0.875rem] font-semibold text-white">
                    {item.name}
                  </span>
                  <span className="block text-[0.75rem] text-white/50">{item.role}</span>
                </span>
              </figcaption>
            </figure>
          </Reveal>
        ))}
      </div>
    </Section>
  );
}
