import { readData } from "@/lib/data/read-result";
import { DataUnavailable } from "@/components/ui/data-unavailable";
import { Dumbbell, Hand, Users } from "lucide-react";
import { InstagramIcon } from "@/components/ui/social-icons";
import { getDictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/config";
import { getCoaches } from "@/lib/data/queries";
import { siteConfig } from "@/config/site";
import { Section, SectionHeading } from "@/components/ui/section";
import { Reveal } from "@/components/ui/reveal";
import { cn } from "@/lib/utils";
import type { PublicDisciplineVisibility } from "@/lib/public-disciplines";

const factIcons = [Users, Dumbbell, Hand];

/**
 * Sección Equipo (#equipo) — tarjetas con presencia.
 *
 * Cuando hay entrenadores cargados muestra sus tarjetas con avatar,
 * rol, bio y redes. Sin nombres confirmados, muestra sólo lo ya
 * confirmado (entrenador en cada clase de boxeo y orientación del
 * personal). No se inventan personas, fotos ni títulos.
 */
export async function Coaches({
  locale,
  showBoxing = true,
}: { locale: Locale } & Partial<
  Pick<PublicDisciplineVisibility, "showBoxing">
>) {
  const dict = getDictionary(locale);
  const result = await readData(() => getCoaches());
  if (!result.ok)
    return (
      <Section id="equipo">
        <DataUnavailable locale={locale} code={result.code} />
      </Section>
    );
  const coaches = result.data;
  // Orden fijo del diccionario: el primer dato confirmado es el de boxeo.
  const facts = dict.coaches.facts
    .map((fact, index) => ({ fact, index }))
    .filter(({ index }) => showBoxing || index !== 0);

  return (
    <Section
      id="equipo"
      className="border-b border-line bg-night bg-[radial-gradient(900px_420px_at_50%_-10%,rgba(216,26,34,0.14),transparent_70%)]"
    >
      <SectionHeading
        light
        eyebrow={dict.coaches.eyebrow}
        title={dict.coaches.title}
        subtitle={
          showBoxing ? dict.coaches.subtitle : dict.coaches.subtitleGeneral
        }
      />

      {coaches.length === 0 ? (
        <div className="mt-10 grid gap-4 sm:mt-14 sm:grid-cols-3">
          {facts.map(({ fact, index }) => {
            const Icon = factIcons[index % factIcons.length];
            return (
              <Reveal key={fact.title} delay={index * 70} className="h-full">
                <article className="group flex h-full flex-col overflow-hidden rounded-3xl border border-line bg-card p-6 transition-all duration-300 hover:-translate-y-1 hover:border-brand/50 hover:shadow-[0_24px_60px_-32px_rgba(216,26,34,0.55)] sm:p-7">
                  <span className="grid size-12 place-items-center rounded-2xl bg-brand-soft text-brand-300 ring-1 ring-brand/20 transition-all duration-300 group-hover:bg-brand group-hover:text-onbrand">
                    <Icon className="size-5.5" aria-hidden="true" />
                  </span>
                  <h3 className="display-xl mt-5 text-[1.25rem] leading-none text-ink">
                    {fact.title}
                  </h3>
                  <p className="mt-3 text-[0.875rem] leading-relaxed text-fog">
                    {fact.text}
                  </p>
                  <span
                    className={cn(
                      "mt-5 h-px w-full origin-left scale-x-0 bg-brand transition-transform duration-500 group-hover:scale-x-100",
                    )}
                    aria-hidden="true"
                  />
                </article>
              </Reveal>
            );
          })}
        </div>
      ) : (
        <div className="mt-10 grid gap-4 sm:mt-14 sm:grid-cols-2 lg:grid-cols-3">
          {coaches.map((coach, index) => {
            const role = locale === "es" ? coach.role_es : coach.role_en;
            const bio = locale === "es" ? coach.bio_es : coach.bio_en;

            return (
              <Reveal key={coach.id} delay={index * 70} className="h-full">
                <article className="group flex h-full flex-col overflow-hidden rounded-3xl border border-line bg-card p-6 transition-all duration-300 hover:-translate-y-1 hover:border-brand/50 hover:shadow-[0_24px_60px_-32px_rgba(216,26,34,0.55)] sm:p-7">
                  <div className="flex items-center gap-4">
                    {/* Avatar con iniciales */}
                    <span
                      className="display-xl grid size-16 shrink-0 place-items-center rounded-2xl text-[1.25rem] transition-transform duration-300 group-hover:scale-105"
                      style={{
                        color: coach.color,
                        backgroundColor: `${coach.color}1a`,
                        boxShadow: `inset 0 0 0 1px ${coach.color}45`,
                      }}
                      aria-hidden="true"
                    >
                      {coach.initials}
                    </span>

                    <div className="min-w-0">
                      <h3 className="truncate text-[1.0625rem] font-semibold text-ink">
                        {coach.name}
                      </h3>
                      <p
                        className="mt-0.5 text-[0.75rem] leading-snug"
                        style={{ color: coach.color }}
                      >
                        {role}
                      </p>
                    </div>
                  </div>

                  {bio ? (
                    <p className="mt-5 flex-1 text-[0.875rem] leading-relaxed text-fog">
                      {bio}
                    </p>
                  ) : (
                    <div className="flex-1" />
                  )}

                  <div className="mt-5 flex items-center justify-between border-t border-line pt-4">
                    <div className="flex flex-wrap gap-1.5">
                      {coach.specialties.slice(0, 2).map((specialty) => (
                        <span
                          key={specialty}
                          className="rounded-full border border-line px-2.5 py-1 text-[0.625rem] font-medium tracking-wide text-fog capitalize"
                        >
                          {specialty.replace("-", " ")}
                        </span>
                      ))}
                    </div>

                    {siteConfig.social.instagram ? (
                      <a
                        href={siteConfig.social.instagram}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Instagram de ${coach.name}`}
                        className="grid size-9 shrink-0 place-items-center rounded-full border border-line text-fog transition-colors hover:border-brand/60 hover:text-brand"
                      >
                        <InstagramIcon className="size-4" />
                      </a>
                    ) : null}
                  </div>
                </article>
              </Reveal>
            );
          })}
        </div>
      )}
    </Section>
  );
}
