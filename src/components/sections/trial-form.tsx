"use client";

import { useState } from "react";
import {
  CalendarCheck,
  CheckCircle2,
  CreditCard,
  MessageCircle,
  Send,
  ShieldCheck,
  Target,
  UserCheck,
} from "lucide-react";
import { useDictionary } from "@/components/providers/dictionary-provider";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { Reveal } from "@/components/ui/reveal";
import { Section } from "@/components/ui/section";
import Image from "next/image";

type FormState = "idle" | "sending" | "sent" | "error" | "tooFast";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Iconos de los tres beneficios, en el mismo orden que `dict.trial.perks`. */
const perkIcons = [CalendarCheck, UserCheck, Target];

/**
 * «Clase de prueba»: el primer paso del embudo de ventas. Guarda el lead vía
 * POST /api/trial (idempotente por teléfono) y muestra confirmación en el
 * lugar — sin redirigir, sin sacar a la persona de la portada.
 *
 * Diseño cinematográfico (referencia Claude): RESPIROS BLANCO ÚNICO con un
 * corte diagonal en la punta y una palabra fantasma ("GRATIS") para romper
 * el negro continuo y enfocar la captación. Las tarjetas (perks, formulario,
 * confirmación) se mantienen oscuras para mantener la cohesión de la
 * identidad rojo/negro/blanco. El formulario mantiene toda su funcionalidad
 * (validación, perks, trust strip, estados).
 */
export function TrialForm() {
  const { dict, locale } = useDictionary();
  const [state, setState] = useState<FormState>("idle");
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state === "sending") return;

    const form = event.currentTarget;
    const data = new FormData(form);

    const values = {
      name: String(data.get("name") ?? "").trim(),
      phone: String(data.get("phone") ?? "").trim(),
      email: String(data.get("email") ?? "").trim().toLowerCase(),
      interest: String(data.get("interest") ?? "gym"),
      website: String(data.get("website") ?? ""),
      locale: locale === "en" ? "en" : "es",
    };

    // Validación en el cliente (el servidor valida igual con zod)
    const nextErrors: Record<string, string> = {};
    if (values.name.length < 2) nextErrors.name = dict.trial.required;
    if (values.phone.replace(/\D/g, "").length < 6)
      nextErrors.phone = dict.trial.invalidPhone;
    if (!emailPattern.test(values.email) || values.email.length > 180)
      nextErrors.email = dict.trial.invalidEmail;

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setState("sending");
    try {
      const response = await fetch("/api/trial", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });

      if (response.ok) {
        setState("sent");
        form.reset();
      } else if (response.status === 429) {
        setState("tooFast");
      } else {
        setState("error");
      }
    } catch {
      setState("error");
    }
  }

  return (
    <Section
      id="clase-de-prueba"
      className="relative overflow-hidden"
    >
      {/* Respiro blanco único con corte diagonal en la punta */}
      <div
        className="absolute inset-0 -z-10 bg-[#f4f4f6]"
        style={{ clipPath: "polygon(0 28px, 100% 0, 100% 100%, 0 100%)" }}
        aria-hidden="true"
      />
      <div
        className="absolute inset-0 -z-10 bg-[radial-gradient(900px_380px_at_88%_-10%,rgba(216,26,34,0.10),transparent_65%)]"
        aria-hidden="true"
      />

      {/* Palabra fantasma: rompe el negro continuo y enfoca la captación */}
      <span
        className="pointer-events-none absolute -right-[4%] top-10 select-none text-transparent [-webkit-text-stroke:1.5px_rgba(12,12,14,0.12)]"
        style={{
          fontFamily: "var(--font-display)",
          fontSize: "clamp(8rem, 34vw, 24rem)",
          lineHeight: 0.85,
        }}
        aria-hidden="true"
      >
        {locale === "en" ? "FREE" : "GRATIS"}
      </span>

      <div className="grid items-start gap-10 lg:grid-cols-2 lg:gap-14">
        {/* Copy + beneficios */}
        <Reveal>
          <span className="relative inline-flex w-fit items-center gap-2 rounded-full border border-brand/45 bg-brand/[0.07] px-3.5 py-1.5 text-[0.6875rem] font-bold tracking-[0.14em] text-brand uppercase">
            <span className="size-1.5 rounded-full bg-brand" aria-hidden="true" />
            {dict.trial.eyebrow}
          </span>

          <h2 className="display-xl relative mt-4 text-[2rem] leading-[0.92] text-night sm:text-[2.75rem] lg:text-[3.25rem]">
            <span className="block">{dict.trial.titleTop}</span>
            <span className="block text-brand">{dict.trial.titleAccent}</span>
          </h2>

          <p className="relative mt-4 max-w-xl text-[0.9375rem] leading-relaxed text-night/60 sm:text-base">
            {dict.trial.subtitle}
          </p>

          <ul className="relative mt-8 grid gap-3">
            {dict.trial.perks.map((perk, index) => {
              const Icon = perkIcons[index] ?? Target;
              return (
                <li
                  key={perk.title}
                  className="flex items-start gap-4 rounded-2xl border border-line bg-card px-4 py-4 transition-all duration-300 hover:-translate-y-0.5 hover:border-brand/35 hover:shadow-[0_16px_40px_-28px_rgba(216,26,34,0.45)]"
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-brand/35 bg-brand-soft text-brand-300">
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                  <span>
                    <b className="block text-[0.9375rem] text-ink">
                      {perk.title}
                    </b>
                    <span className="mt-0.5 block text-[0.8125rem] leading-relaxed text-fog">
                      {perk.desc}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>

          {/* Banda de señales de confianza: claridad en el flujo de conversión */}
          <Reveal delay={150} className="relative mt-5">
            <ul className="flex flex-wrap gap-2.5">
              {dict.trial.trustStrip.map((item) => {
                const Icon =
                  item.icon === "ShieldCheck"
                    ? ShieldCheck
                    : item.icon === "MessageCircle"
                      ? MessageCircle
                      : CreditCard;
                return (
                  <li
                    key={item.label}
                    className="inline-flex items-center gap-2 rounded-full border border-line bg-card px-3.5 py-2 text-[0.75rem] font-medium text-mist"
                  >
                    <Icon className="size-3.5 text-brand" aria-hidden="true" />
                    {item.label}
                  </li>
                );
              })}
            </ul>
          </Reveal>

          {/* Vida real del gimnasio: tres fotos con color que despierta
              al pasar el mouse */}
          <div className="relative mt-6 grid grid-cols-3 gap-3">
            {["/images/sala2.jpg", "/images/cambio.jpg", "/images/abs.jpg"].map(
              (src) => (
                <figure
                  key={src}
                  className="group relative aspect-[4/3] overflow-hidden rounded-xl border border-night-line"
                >
                  <Image
                    src={src}
                    alt=""
                    fill
                    sizes="(max-width: 1024px) 33vw, 15vw"
                    className="object-cover saturate-[0.85] transition-all duration-500 group-hover:scale-110 group-hover:saturate-[1.1]"
                  />
                </figure>
              ),
            )}
          </div>
        </Reveal>

        {/* Formulario */}
        <Reveal delay={120}>
          {state === "sent" ? (
            <div
              role="status"
              className="flex min-h-80 flex-col items-center justify-center gap-4 rounded-3xl border border-brand/35 bg-card p-10 text-center"
            >
              <span className="grid size-14 place-items-center rounded-full bg-brand text-onbrand">
                <CheckCircle2 className="size-7" aria-hidden="true" />
              </span>
              <h3 className="display-xl text-[1.5rem] leading-none text-ink">
                {dict.trial.sentTitle}
              </h3>
              <p className="max-w-sm text-[0.9375rem] leading-relaxed text-fog">
                {dict.trial.sentBody}
              </p>
              <Button variant="outline" size="sm" onClick={() => setState("idle")}>
                {dict.cta.back}
              </Button>
            </div>
          ) : (
            <form
              onSubmit={onSubmit}
              noValidate
              className="rounded-3xl border border-line bg-card p-6 shadow-[0_28px_80px_-32px_rgba(216,26,34,0.30)] sm:p-8"
            >
              <header className="mb-6">
                <h3 className="display-xl text-[1.5rem] leading-none text-ink">
                  {dict.trial.formTitle}
                </h3>
                <p className="mt-2 text-[0.8125rem] text-fog">
                  {dict.trial.formHint}
                </p>
              </header>

              <div className="grid gap-4">
                <Input
                  name="name"
                  label={dict.trial.name}
                  placeholder={dict.trial.namePh}
                  autoComplete="name"
                  required
                  error={errors.name}
                />

                <Input
                  name="phone"
                  type="tel"
                  label={dict.trial.phone}
                  placeholder={dict.trial.phonePh}
                  autoComplete="tel"
                  required
                  error={errors.phone}
                />

                <Input
                  name="email"
                  type="email"
                  label={dict.trial.email}
                  placeholder={dict.trial.emailPh}
                  autoComplete="email"
                  maxLength={180}
                  required
                  error={errors.email}
                />

                <Select name="interest" label={dict.trial.interest} defaultValue="gym">
                  {Object.entries(dict.trial.interests).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>

                {/* Honeypot anti-bots: invisible para personas */}
                <div className="hidden" aria-hidden="true">
                  <label htmlFor="trial-website">Website</label>
                  <input
                    id="trial-website"
                    name="website"
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                  />
                </div>
              </div>

              {state === "tooFast" ? (
                <p
                  role="alert"
                  className="mt-4 rounded-xl border border-alert/40 bg-alert/10 px-4 py-3 text-[0.8125rem] text-alert"
                >
                  {dict.trial.tooFast}
                </p>
              ) : null}

              {state === "error" ? (
                <p
                  role="alert"
                  className="mt-4 rounded-xl border border-alert/40 bg-alert/10 px-4 py-3 text-[0.8125rem] text-alert"
                >
                  {dict.trial.errorBody}
                </p>
              ) : null}

              <div className="mt-6 border-t border-line pt-6">
                <Button
                  type="submit"
                  size="lg"
                  disabled={state === "sending"}
                  className="w-full"
                >
                  <Send className="size-4" aria-hidden="true" />
                  {state === "sending" ? dict.trial.sending : dict.trial.submit}
                </Button>
                <p className="mt-4 flex items-start gap-2 text-[0.75rem] leading-snug text-fog">
                  <span aria-hidden="true">🔒</span>
                  {dict.trial.privacy}
                </p>
              </div>
            </form>
          )}
        </Reveal>
      </div>
    </Section>
  );
}
