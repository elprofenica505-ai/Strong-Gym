import { readData } from "@/lib/data/read-result";
import { DataUnavailable } from "@/components/ui/data-unavailable";
import { Check, ShieldCheck, Sparkles } from "lucide-react";
import { getDictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/config";
import { formatPrice, whatsappLink } from "@/config/site";
import { getPlans } from "@/lib/data/queries";
import { formatMoney } from "@/lib/finance/format-money";
import { Section, SectionHeading } from "@/components/ui/section";
import { Reveal } from "@/components/ui/reveal";
import { ButtonLink } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  isPlanVisibleForDisciplines,
  publicDisciplineVisibility,
} from "@/lib/public-disciplines";

/**
 * Planes y precios — arquitectura de conversión.
 *
 * Jerarquía clara: el plan más elegido (is_popular) se destaca con
 * glow rojo, escala y badge. Cada tarjeta muestra precio, beneficios
 * y botón WhatsApp. Debemos de confianza debajo. El plan principal
 * se ve de inmediato y conecta sin fricción con la reserva/clase
 * gratis y WhatsApp.
 */
export async function Plans({
  locale,
  activeClassSlugs,
}: {
  locale: Locale;
  activeClassSlugs?: string[];
}) {
  const dict = getDictionary(locale);
  const result = await readData(() => getPlans());
  if (!result.ok)
    return (
      <Section id="planes">
        <DataUnavailable locale={locale} code={result.code} />
      </Section>
    );
  const visibility = publicDisciplineVisibility(activeClassSlugs);
  const plans = result.data.filter((plan) =>
    isPlanVisibleForDisciplines(plan.slug, visibility),
  );
  // Orden fijo del diccionario: el tercer beneficio menciona el área de boxeo.
  const included = dict.plans.included.map((item, index) =>
    !visibility.showBoxing && index === 2 ? dict.plans.changingRoom : item,
  );

  return (
    <Section
      id="planes"
      className="border-b border-line bg-night bg-[radial-gradient(1000px_480px_at_50%_-15%,rgba(216,26,34,0.20),transparent_70%)]"
    >
      <SectionHeading
        light
        eyebrow={dict.plans.eyebrow}
        title={dict.plans.title}
        subtitle={dict.plans.subtitle}
      />

      {plans.length === 0 && (
        <p className="mt-10 text-fog">
          {locale === "es"
            ? "No hay planes publicados por el momento."
            : "No plans are currently published."}
        </p>
      )}
      <div className="mt-10 grid gap-5 sm:mt-14 sm:grid-cols-2 lg:grid-cols-3 lg:items-stretch">
        {plans.map((plan, index) => {
          const name = locale === "es" ? plan.name_es : plan.name_en;
          const tagline = locale === "es" ? plan.tagline_es : plan.tagline_en;
          const features =
            locale === "es" ? plan.features_es : plan.features_en;

          // La tarifa NIO está separada del precio histórico en USD.
          const nioPrice =
            plan.price_nio === null || plan.price_nio === undefined
              ? null
              : Number(plan.price_nio);
          const price =
            nioPrice !== null && Number.isFinite(nioPrice) && nioPrice > 0
              ? formatMoney(nioPrice, "NIO")
              : formatPrice(plan.price);
          const visibleFeatures = price
            ? features.filter(
                (feature) =>
                  feature !== "Consultá el precio por WhatsApp" &&
                  feature !== "Ask for the price on WhatsApp",
              )
            : features;
          const period =
            plan.period === "session"
              ? dict.plans.session
              : plan.period === "week"
                ? dict.plans.week
                : plan.period === "fortnight"
                  ? dict.plans.fortnight
                  : dict.plans.month;
          const isPopular = plan.is_popular;

          return (
            <Reveal
              key={plan.id}
              delay={isPopular ? 0 : index * 70}
              className={cn("h-full", isPopular && "lg:scale-[1.04] lg:-translate-y-2")}
            >
              <article
                className={cn(
                  "relative flex h-full flex-col rounded-3xl border p-6 transition-all duration-300 hover:-translate-y-1 sm:p-7",
                  isPopular
                    ? "glow-brand animate-glow-pulse border-brand/50 bg-gradient-to-b from-brand-soft to-card"
                    : "border-line bg-card hover:border-brand/50 hover:shadow-[0_28px_70px_-30px_rgba(216,26,34,0.6)]",
                )}
              >
                {isPopular ? (
                  <span className="absolute -top-3 left-6 inline-flex items-center gap-1.5 rounded-full bg-brand px-3 py-1 text-[0.625rem] font-bold tracking-[0.12em] text-onbrand uppercase shadow-[0_8px_24px_-8px_rgba(216,26,34,0.8)]">
                    <Sparkles className="size-3" aria-hidden="true" />
                    {dict.plans.popular}
                  </span>
                ) : null}

                <h3 className="display-xl text-[1.5rem] leading-none text-ink">
                  {name}
                </h3>

                <p className="mt-2 min-h-10 text-[0.8125rem] leading-snug text-fog">
                  {tagline}
                </p>

                <p className="mt-6 flex items-baseline gap-1.5">
                  <span
                    className={cn(
                      "display-xl leading-none",
                      price ? "text-[2.75rem]" : "text-[1.75rem]",
                      isPopular ? "text-brand-300" : "text-ink",
                    )}
                  >
                    {price ?? dict.plans.consult}
                  </span>
                  {price ? (
                    <span className="text-[0.75rem] text-fog">{period}</span>
                  ) : null}
                </p>

                <ul className="mt-6 flex flex-1 flex-col gap-3 border-t border-line pt-6">
                  {visibleFeatures.map((feature) => (
                    <li key={feature} className="flex items-start gap-2.5">
                      <Check
                        className="mt-0.5 size-4 shrink-0 text-brand"
                        strokeWidth={2.75}
                        aria-hidden="true"
                      />
                      <span className="text-[0.8125rem] leading-snug text-mist">
                        {feature}
                      </span>
                    </li>
                  ))}
                </ul>

                <ButtonLink
                  href={whatsappLink(
                    locale === "es"
                      ? `Hola, me interesa el plan ${name}.`
                      : `Hi, I am interested in the ${name} plan.`,
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  variant={isPopular ? "primary" : "outline-dark"}
                  size="md"
                  className="mt-7 w-full"
                >
                  {price ? dict.plans.choose : dict.plans.ask}
                </ButtonLink>
              </article>
            </Reveal>
          );
        })}
      </div>

      {/* Qué incluyen todos los planes + señales de confianza */}
      <div className="mt-8 grid gap-5 lg:grid-cols-2">
        <Reveal delay={120}>
          <div className="rounded-2xl border border-line bg-card p-6 sm:p-7">
            <p className="text-[0.8125rem] font-semibold tracking-[0.14em] text-mist uppercase">
              {dict.plans.allIncluded}
            </p>

            <ul className="mt-4 grid gap-x-8 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
              {included.map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <Check
                    className="mt-0.5 size-4 shrink-0 text-brand"
                    strokeWidth={2.75}
                    aria-hidden="true"
                  />
                  <span className="text-[0.8125rem] leading-snug text-fog">
                    {item}
                  </span>
                </li>
              ))}
            </ul>

            <p className="mt-5 border-t border-line pt-4 text-[0.75rem] text-fog">
              {dict.plans.note}
            </p>
          </div>
        </Reveal>

        {/* Señales de confianza */}
        <Reveal delay={160}>
          <div className="flex h-full flex-col gap-3 rounded-2xl border border-line bg-gradient-to-b from-card-2 to-card p-6 sm:p-7">
            <TrustRow
              icon={ShieldCheck}
              title={dict.plans.trustTitle}
              text={dict.plans.trustBody}
            />
            <TrustRow
              icon={Check}
              title={dict.plans.trustNoCommitment}
              text={dict.plans.trustNoCommitmentBody}
            />
            <TrustRow
              icon={Sparkles}
              title={dict.plans.trustWhatsApp}
              text={dict.plans.trustWhatsAppBody}
            />
          </div>
        </Reveal>
      </div>
    </Section>
  );
}

/** Fila de señal de confianza con ícono y texto. */
function TrustRow({
  icon: Icon,
  title,
  text,
}: {
  icon: React.ElementType;
  title: string;
  text: string;
}) {
  return (
    <div className="flex items-start gap-4 rounded-xl border border-line bg-card p-4">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand-300">
        <Icon className="size-5" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="text-[0.9375rem] font-semibold text-ink">{title}</p>
        <p className="mt-0.5 text-[0.8125rem] leading-snug text-fog">{text}</p>
      </div>
    </div>
  );
}
