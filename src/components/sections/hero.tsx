"use client";

import Image from "next/image";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { CalendarCheck, ChevronDown, MapPin } from "lucide-react";
import { useDictionary } from "@/components/providers/dictionary-provider";
import { ButtonLink } from "@/components/ui/button";
import { Reveal } from "@/components/ui/reveal";
import {
  selectPublicDisciplineText,
  type PublicDisciplineVisibility,
} from "@/lib/public-disciplines";

function subscribeReduceMotion(callback: () => void) {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}

/**
 * Cuenta desde0 hasta el valor real cuando el dato entra en pantalla.
 * El HTML inicial (SSR) ya trae el valor final: sin JS, o con «reducir
 * movimiento», se ve correcto de entrada.
 */
function StatValue({ value }: { value: string }) {
  const reduceMotion = useSyncExternalStore(
    subscribeReduceMotion,
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
  const [shown, setShown] = useState(value);
  const ref = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const match = /^(\$?)(\d+)$/.exec(value);
    if (!match || reduceMotion) return;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;

    const prefix = match[1];
    const target = Number(match[2]);
    let frame = 0;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        const start = performance.now();
        const duration = 700;
        setShown(`${prefix}0`);
        const tick = (now: number) => {
          const progress = Math.min(1, (now - start) / duration);
          const eased = 1 - Math.pow(1 - progress, 3);
          setShown(`${prefix}${Math.round(target * eased)}`);
          if (progress < 1) frame = requestAnimationFrame(tick);
        };
        frame = requestAnimationFrame(tick);
      },
      { threshold: 0.4 },
    );
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [value, reduceMotion]);

  return <span ref={ref}>{shown}</span>;
}

/**
 * Portada: la foto real de la fachada de noche, con la banderola roja
 * encendida. Es el único bloque "negro" junto con la cinta y el pie,
 * igual que el cartel del local.
 *
 * Si la foto todavía no está subida, el degradado rojo/negro de abajo
 * sostiene el diseño solo: nunca se ve un hueco blanco.
 */
export function Hero({
  fachada = false,
  showBoxing = true,
  showZumba = true,
}: { fachada?: boolean } & Partial<PublicDisciplineVisibility>) {
  const { dict, locale } = useDictionary();
  const visibility = { showBoxing, showZumba };
  const subtitle = selectPublicDisciplineText(visibility, {
    both: dict.hero.subtitle,
    boxingOnly: dict.hero.subtitleBoxingOnly,
    danceOnly: dict.hero.subtitleDanceOnly,
    weightsOnly: dict.hero.subtitleWeightsOnly,
  });
  // El orden del diccionario es: días, clases de boxeo, apertura y boxeo/mes.
  const stats = dict.hero.stats.filter(
    (_, index) => showBoxing || (index !== 1 && index !== 3),
  );

  /* Parallax suave de la foto: al hacer scroll la imagen se desplaza
     más lento que la página (profundidad). Sin JS ni con «reducir
     movimiento» la foto queda fija. */
  const [parallax, setParallax] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      return;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() =>
        setParallax(Math.min(window.scrollY, 700)),
      );
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <section className="relative isolate overflow-hidden bg-night">
      {/* Fondo */}
      <div className="absolute inset-0 -z-10">
        <div className="absolute inset-0 bg-[radial-gradient(1100px_600px_at_15%_100%,#7a0f14_0%,transparent_62%)]" />
        {/* Glow rojo central superior: impacto al entrar */}
        <div className="absolute -top-40 left-1/2 size-[80rem] -translate-x-1/2 rounded-full bg-brand/15 blur-[140px]" aria-hidden="true" />

        {fachada ? (
          <Image
            src="/images/fachada.jpg"
            alt=""
            fill
            priority
            sizes="100vw"
            className="object-cover object-center opacity-70"
            style={{
              transform: `translateY(${parallax * 0.06}px) scale(1.12)`,
            }}
          />
        ) : null}

        <div className="absolute inset-0 bg-gradient-to-b from-night/85 via-night/60 to-night" />
        <div className="absolute inset-0 bg-gradient-to-r from-night via-night/75 to-transparent" />
        <div className="absolute inset-0 bg-grid-dark opacity-50" />

        {/* Esferas de luz en flotación: dan movimiento sutil al fondo */}
        <div
          className="absolute -top-40 -right-32 size-[26rem] animate-float rounded-full bg-brand/25 blur-[110px]"
          aria-hidden="true"
        />
        <div
          className="absolute -bottom-32 left-1/3 size-72 animate-float-slow rounded-full bg-brand/15 blur-[90px]"
          style={{ animationDelay: "-3.5s" }}
          aria-hidden="true"
        />
      </div>

      <div className="container-x">
        <div className="flex min-h-[calc(100svh-4rem)] flex-col justify-center py-14 sm:py-20 lg:min-h-[44rem] lg:py-24">
          <div className="max-w-3xl">
            {/* Dónde estamos */}
            <Reveal>
              <span className="inline-flex items-center gap-2 rounded-full border border-brand/45 bg-brand/15 py-1.5 pr-4 pl-1.5 text-[0.75rem] font-semibold text-white backdrop-blur-sm sm:text-[0.8125rem]">
                <span className="grid size-6 place-items-center rounded-full bg-brand text-onbrand">
                  <MapPin className="size-3.5" aria-hidden="true" />
                </span>
                {dict.hero.badge}
              </span>
            </Reveal>

            {/* Título */}
            <Reveal delay={80}>
              <h1 className="display-xl mt-6 text-[3.25rem] leading-[0.86] sm:text-[4.5rem] lg:text-[6.5rem] xl:text-[7.5rem]">
                <span className="block text-white">{dict.hero.titleTop}</span>
                <span className="block text-shimmer-brand">{dict.hero.titleAccent}</span>
                <span className="block text-white/35">{dict.hero.titleBottom}</span>
              </h1>
            </Reveal>

            {/* Bajada */}
            <Reveal delay={160}>
              <p className="mt-6 max-w-xl text-[0.9375rem] leading-relaxed text-white/75 sm:mt-8 sm:text-base">
                {subtitle}
              </p>
            </Reveal>

            {/* Botones */}
            <Reveal delay={240}>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
                <ButtonLink
                  href={`/${locale}#clase-de-prueba`}
                  size="lg"
                  className="w-full animate-pulse-ring sm:w-auto"
                >
                  <CalendarCheck className="size-4.5" aria-hidden="true" />
                  {dict.hero.primary}
                </ButtonLink>

                <ButtonLink
                  href={`/${locale}#suplementos`}
                  variant="outline-dark"
                  size="lg"
                  className="w-full sm:w-auto"
                >
                  {dict.hero.secondary}
                </ButtonLink>
              </div>
            </Reveal>

            {/* Datos reales del gimnasio, en tarjetas de vidrio */}
            <Reveal delay={320}>
              <dl className="mt-12 flex max-w-2xl flex-wrap gap-3">
                {stats.map((stat) => (
                  <div
                    key={stat.label}
                    className="min-w-[9.5rem] flex-1 rounded-2xl border border-white/12 bg-white/[0.06] px-5 py-4 backdrop-blur-md transition-colors duration-300 hover:border-brand/45 hover:bg-white/[0.09]"
                  >
                    <dt className="sr-only">{stat.label}</dt>
                    <dd>
                      <span className="display-xl block text-[1.75rem] text-brand sm:text-[2rem]">
                        <StatValue value={stat.value} />
                      </span>
                      <span className="mt-1 block text-[0.75rem] leading-snug text-white/55">
                        {stat.label}
                      </span>
                    </dd>
                  </div>
                ))}
              </dl>
            </Reveal>
          </div>
        </div>
      </div>

      {/* Indicador de scroll */}
      <div className="hidden justify-center pb-6 lg:flex">
        <a
          href="#clase-de-prueba"
          className="flex flex-col items-center gap-2 text-[0.6875rem] tracking-[0.2em] text-white/50 uppercase transition-colors hover:text-brand"
        >
          {dict.hero.scroll}
          <ChevronDown className="size-4 animate-bounce" aria-hidden="true" />
        </a>
      </div>
    </section>
  );
}
