import { ShieldCheck } from "lucide-react";
import { getDictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/config";
import { Section, SectionHeading } from "@/components/ui/section";
import { Reveal } from "@/components/ui/reveal";
import { cn } from "@/lib/utils";

/**
 * Normas generales — trato visual con carácter.
 *
 * No es una lista rígida de texto plano: un bloque izquierdo con el
 * ícono y el encabezado, y a la derecha una lista numerada con
 * resalte rojo al pasar el cursor y separación marcada. El número
 * display grande y el resalte dan jerarquía.
 */
export function Rules({ locale }: { locale: Locale }) {
  const dict = getDictionary(locale);

  return (
    <Section
      id="normas"
      className="border-b border-line bg-cloud bg-[radial-gradient(800px_400px_at_0%_0%,rgba(216,26,34,0.10),transparent_70%)]"
    >
      <div className="grid gap-10 lg:grid-cols-12 lg:gap-12">
        <div className="lg:col-span-4">
          <SectionHeading
            light={false}
            eyebrow={dict.rules.eyebrow}
            title={dict.rules.title}
            subtitle={dict.rules.subtitle}
          />

          <Reveal delay={120} className="mt-8 hidden lg:block">
            <span className="grid size-14 place-items-center rounded-2xl bg-brand-soft text-brand-300 ring-1 ring-brand/20">
              <ShieldCheck className="size-7" aria-hidden="true" />
            </span>
          </Reveal>
        </div>

        <Reveal delay={80} className="lg:col-span-8">
          <ol className="flex flex-col gap-3">
            {dict.rules.items.map((rule, index) => (
              <li
                key={rule}
                className="group relative flex gap-4 overflow-hidden rounded-2xl border border-line bg-card p-5 transition-colors duration-300 hover:border-brand/50 sm:p-6"
              >
                <span className="display-xl mt-0.5 shrink-0 text-[1.5rem] leading-none text-brand/40 tabular-nums transition-colors duration-300 group-hover:text-brand-300">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className="pt-1.5 text-[0.9375rem] leading-relaxed text-mist">
                  {rule}
                </span>
                {/* Resalte rojo lateral al pasar el cursor */}
                <span
                  className={cn(
                    "absolute inset-y-0 left-0 w-0.5 origin-top scale-y-0 bg-brand transition-transform duration-500 group-hover:scale-y-100",
                  )}
                  aria-hidden="true"
                />
              </li>
            ))}
          </ol>
        </Reveal>
      </div>
    </Section>
  );
}
