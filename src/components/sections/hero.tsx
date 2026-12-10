"use client";

import Image from "next/image";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { CalendarCheck, ChevronDown, MapPin } from "lucide-react";
import { useDictionary } from "@/components/providers/dictionary-provider";
import { ButtonLink } from "@/components/ui/button";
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
 * Cuenta desde 0 hasta el valor real cuando el dato entra en pantalla.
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

/** Una palabra del título: sube desde abajo (word-rise) dentro de una
 *  línea con overflow hidden. El índice i se usa para el retardo. */
function TitleWord({
  children,
  i,
  className,
}: {
  children: string;
  i: number;
  className?: string;
}) {
  return (
    <span
      className={`inline-block animate-word-rise ${className ?? ""}`}
      style={{ animationDelay: `${0.25 + i * 0.13}s` }}
    >
      {children}
    </span>
  );
}

/**
 * Portada — diseño cinematográfico (referencia Claude, integrada al
 * proyecto): la foto real de la fachada con Ken Burns + parallax, título
 * que entra palabra por palabra, CTA rojo con pulso y barrido de brillo,
 * contadores animados y veil más ligero para que la foto se vea.
 *
 * Mantenimiento: se usa la misma foto de fachada (`/images/fachada.jpg`)
 * y la misma identidad rojo/negro/blanco. El robot asistente y el carrito
 * no viven aquí (son globales) y no se tocan.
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

  // Palabras del título para el reveal palabra por palabra.
  const titleTopWords = dict.hero.titleTop.split(" ");
  const titleAccentWords = dict.hero.titleAccent.split(" ");
  const titleBottomWords = dict.hero.titleBottom.split(" ");

  return (
    <section className="relative isolate overflow-hidden bg-night">
      {/* Fondo */}
      <div className="absolute inset-0 -z-10">
        {/* Glow rojo central superior + radial inferior: impacto al entrar */}
        <div className="absolute inset-0 bg-[radial-gradient(60%_45%_at_88%_10%,rgba(216,26,34,0.55),transparent_70%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(70%_50%_at_0%_100%,rgba(216,26,34,0.30),transparent_70%)]" />
        <div className="absolute -top-40 left-1/2 size-[80rem] -translate-x-1/2 rounded-full bg-brand/15 blur-[140px]" aria-hidden="true" />

        {/* Foto de la fachada: Ken Burns (zoom lento) + parallax */}
        {fachada ? (
          <div
            className="absolute inset-[-10%_0_0] animate-ken-burns will-change-transform"
            style={{ transform: `translate3d(0, ${parallax * 0.28}px, 0)` }}
          >
            <Image
              src="/images/fachada.jpg"
              alt=""
              fill
              priority
              sizes="100vw"
              className="object-cover object-center opacity-70"
            />
          </div>
        ) : null}

        {/* Veil más ligero: deja ver la foto, pero mantiene el texto legible */}
        <div className="absolute inset-0 bg-gradient-to-b from-night/70 via-night/20 to-night" />
        <div className="absolute inset-0 bg-grid-dark opacity-30" />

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
            {/* Dónde estamos — chip con anillo de pulso */}
            <span className="inline-flex items-center gap-2 rounded-full border border-brand/70 bg-brand/14 py-1.5 pr-4 pl-1.5 text-[0.8rem] font-semibold text-white animate-rise sm:text-[0.95rem]">
              <span className="relative grid size-7 place-items-center rounded-full bg-brand">
                <MapPin className="size-3.5 text-onbrand" aria-hidden="true" />
                <span className="absolute inset-0 rounded-full border-2 border-brand-300 animate-pulse-ring" aria-hidden="true" />
              </span>
              {dict.hero.badge}
            </span>

            {/* Título — reveal palabra por palabra */}
            <h1
              className="display-xl mt-6 text-[3.25rem] leading-[0.92] sm:text-[4.5rem] lg:text-[6.5rem] xl:text-[7.5rem]"
              aria-label={`${dict.hero.titleTop} ${dict.hero.titleAccent} ${dict.hero.titleBottom}`}
            >
              <span className="block overflow-hidden pb-[0.14em]">
                {titleTopWords.map((w, i) => (
                  <TitleWord key={`t-${i}`} i={i}>
                    {w}
                  </TitleWord>
                ))}
              </span>
              <span className="block overflow-hidden pb-[0.14em] text-shimmer-brand">
                {titleAccentWords.map((w, i) => (
                  <TitleWord key={`a-${i}`} i={titleTopWords.length + i}>
                    {w}
                  </TitleWord>
                ))}
              </span>
              <span className="block overflow-hidden pb-[0.14em] text-white/35">
                {titleBottomWords.map((w, i) => (
                  <TitleWord key={`b-${i}`} i={titleTopWords.length + titleAccentWords.length + i}>
                    {w}
                  </TitleWord>
                ))}
              </span>
            </h1>

            {/* Bajada */}
            <p
              className="mt-6 max-w-xl text-[0.9375rem] leading-relaxed text-white/75 animate-rise sm:mt-8 sm:text-base"
              style={{ animationDelay: "0.95s" }}
            >
              {subtitle}
            </p>

            {/* Botones — CTA con sheen + pulso, y botón secundario */}
            <div
              className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center"
              style={{ animation: "rise 0.8s 1.1s both cubic-bezier(0.2,0.8,0.2,1)" }}
            >
              <ButtonLink
                href={`/${locale}#clase-de-prueba`}
                size="lg"
                className="group relative w-full overflow-hidden sm:w-auto"
              >
                {/* Barrido de brillo */}
                <span
                  className="pointer-events-none absolute inset-0 overflow-hidden"
                  aria-hidden="true"
                >
                  <span className="animate-sheen-sweep absolute inset-y-0 left-0 w-[36%] bg-gradient-to-r from-transparent via-white/50 to-transparent" />
                </span>
                <CalendarCheck className="size-4.5 relative" aria-hidden="true" />
                <span className="relative">{dict.hero.primary}</span>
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

            {/* Datos reales del gimnasio, en tarjetas de vidrio */}
            <dl
              className="mt-12 grid max-w-2xl grid-cols-2 gap-3 sm:grid-cols-4"
              style={{ animation: "rise 0.8s 1.25s both cubic-bezier(0.2,0.8,0.2,1)" }}
            >
              {stats.map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-2xl border border-white/12 bg-white/[0.06] px-5 py-4 backdrop-blur-md transition-colors duration-300 hover:border-brand/45 hover:bg-white/[0.09]"
                >
                  <dt className="sr-only">{stat.label}</dt>
                  <dd>
                    <span className="display-xl block text-[1.75rem] text-brand-300 sm:text-[2rem]">
                      <StatValue value={stat.value} />
                    </span>
                    <span className="mt-1 block text-[0.75rem] leading-snug text-white/55">
                      {stat.label}
                    </span>
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </div>

      {/* Indicador de scroll */}
      <div
        className="hidden justify-center pb-6 lg:flex"
        style={{ animation: "rise 0.8s 1.9s both cubic-bezier(0.2,0.8,0.2,1)" }}
      >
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
