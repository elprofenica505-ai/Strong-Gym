import { Clock, Users } from "lucide-react";
import { getDictionary } from "@/i18n/dictionaries";
import { getPlans } from "@/lib/data/queries";
import { readData } from "@/lib/data/read-result";
import { formatMoney } from "@/lib/finance/format-money";
import type { Locale } from "@/i18n/config";
import { formatPrice, whatsappLink } from "@/config/site";
import { Section } from "@/components/ui/section";
import { Reveal } from "@/components/ui/reveal";
import { ButtonLink } from "@/components/ui/button";
import { GymPhoto } from "@/components/ui/gym-photo";

/**
 * Boxeo — la clase dirigida del gimnasio, con impacto visual.
 *
 * No es un bloque de texto: un panel rojo a la izquierda con la
 * información (días, precio, horarios) y un sistema de fotos del
 * área de boxeo a la derecha con zoom y glow. Las fotos son del
 * área real (boxeo.jpg y sacos.jpg).
 */
export async function Boxing({ locale }: { locale: Locale }) {
  const dict = getDictionary(locale);
  const plansResult = await readData(() => getPlans());
  const boxingPlan = plansResult.ok
    ? plansResult.data.find((plan) => plan.slug === "boxeo" && plan.is_active)
    : undefined;
  const price =
    boxingPlan && boxingPlan.price_nio != null && Number.isFinite(Number(boxingPlan.price_nio))
      ? formatMoney(Number(boxingPlan.price_nio), "NIO")
      : boxingPlan && boxingPlan.price != null && Number.isFinite(Number(boxingPlan.price))
        ? (formatPrice(Number(boxingPlan.price)) ?? dict.plans.consult)
        : dict.plans.consult;
  const priceWithPeriod = `${price} ${locale === "es" ? "al mes" : "per month"}`;

  const message =
    locale === "es"
      ? "Hola, quiero información de las clases de boxeo."
      : "Hi, I would like information about the boxing classes.";

  return (
    <Section
      id="boxeo"
      className="border-y border-line bg-vitrine"
    >
      <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-14">
        {/* Panel rojo con la información */}
        <div className="lg:col-span-6">
          <Reveal>
            <span className="inline-flex w-fit items-center gap-2 rounded-full border border-brand/40 bg-brand/15 px-3.5 py-1.5 text-[0.6875rem] font-bold tracking-[0.14em] text-brand-300 uppercase">
              <span className="size-1.5 rounded-full bg-brand animate-pulse" aria-hidden="true" />
              {dict.boxing.eyebrow}
            </span>

            <h2 className="display-xl mt-4 max-w-xl text-[2rem] leading-[0.92] text-ink sm:text-[2.75rem] lg:text-[3.25rem]">
              {dict.boxing.title}
            </h2>

            <p className="mt-4 max-w-xl text-[0.9375rem] leading-relaxed text-fog sm:text-base">
              {dict.boxing.subtitle}
            </p>
          </Reveal>

          {/* Días y precio */}
          <Reveal delay={100}>
            <dl className="mt-8 grid gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border border-line bg-card p-5">
                <dt className="flex items-center gap-2 text-[0.6875rem] font-semibold tracking-[0.14em] text-fog uppercase">
                  <Users className="size-3.5 text-brand-300" aria-hidden="true" />
                  {dict.boxing.daysLabel}
                </dt>
                <dd className="mt-2 text-[0.9375rem] font-medium text-ink">
                  {dict.boxing.days}
                </dd>
              </div>

              <div className="rounded-2xl border border-brand/30 bg-brand-soft p-5">
                <dt className="text-[0.6875rem] font-semibold tracking-[0.14em] text-brand-300 uppercase">
                  {dict.boxing.priceLabel}
                </dt>
                <dd className="display-xl mt-1 text-[2rem] leading-none text-brand-300">
                  {priceWithPeriod}
                </dd>
              </div>
            </dl>
          </Reveal>

          {/* Los tres horarios */}
          <Reveal delay={160}>
            <p className="mt-8 flex items-center gap-2 text-[0.6875rem] font-semibold tracking-[0.14em] text-fog uppercase">
              <Clock className="size-3.5 text-brand-300" aria-hidden="true" />
              {dict.boxing.sessionsLabel}
            </p>

            <ul className="mt-3 grid gap-2.5 sm:grid-cols-3">
              {dict.boxing.sessions.map((session) => (
                <li
                  key={session.name}
                  className="rounded-xl border border-line bg-card px-4 py-3 transition-all duration-300 hover:-translate-y-0.5 hover:border-brand/60 hover:bg-card-2"
                >
                  <span className="block text-[0.6875rem] tracking-[0.12em] text-fog uppercase">
                    {session.name}
                  </span>
                  <span className="mt-1 block font-mono text-[0.9375rem] font-semibold text-ink tabular-nums">
                    {session.time}
                  </span>
                </li>
              ))}
            </ul>
          </Reveal>

          <Reveal delay={220}>
            <p className="mt-6 text-[0.8125rem] text-fog">{dict.boxing.note}</p>

            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <ButtonLink href={`/${locale}/horarios`} size="lg">
                {dict.boxing.cta}
              </ButtonLink>
              <ButtonLink
                href={whatsappLink(message)}
                target="_blank"
                rel="noopener noreferrer"
                variant="outline-dark"
                size="lg"
              >
                {dict.cta.whatsapp}
              </ButtonLink>
            </div>
          </Reveal>
        </div>

        {/* Fotos del área de boxeo con glow y zoom */}
        <Reveal delay={120} className="lg:col-span-6">
          <div className="relative">
            <div className="absolute -inset-4 -z-10 rounded-[2.5rem] bg-brand/20 blur-[60px]" aria-hidden="true" />
            <div className="grid grid-cols-5 gap-3">
              <figure className="group relative col-span-3 aspect-[3/4] overflow-hidden rounded-2xl border border-white/12 bg-night-2">
                <GymPhoto
                  src="/images/boxeo.jpg"
                  alt={dict.boxing.title}
                  sizes="(max-width: 1024px) 60vw, 30vw"
                  className="object-cover transition-transform duration-700 group-hover:scale-[1.05]"
                />
              </figure>

              <figure className="group relative col-span-2 mt-10 aspect-[3/4] overflow-hidden rounded-2xl border border-white/12 bg-night-2">
                <GymPhoto
                  src="/images/sacos.jpg"
                  alt={locale === "es" ? "Sacos de boxeo" : "Heavy bags"}
                  sizes="(max-width: 1024px) 40vw, 20vw"
                  className="object-cover transition-transform duration-700 group-hover:scale-[1.05]"
                />
              </figure>
            </div>
          </div>
        </Reveal>
      </div>
    </Section>
  );
}
