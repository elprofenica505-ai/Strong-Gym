"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Download,
  Info,
  List,
  Maximize2,
  ShieldCheck,
  X,
} from "lucide-react";
import type {
  ManualCalloutTone,
  ManualDeck,
  ManualSlide,
} from "@/lib/manuals/types";
import { cn } from "@/lib/utils";

function slideLabel(slide: ManualSlide): string {
  if (slide.kind === "cover") return `${slide.title} · ${slide.accent}`;
  return slide.title;
}

function slideSection(slide: ManualSlide): string {
  if (slide.kind === "cover") return "Portada";
  return slide.section;
}

const CALLOUT_STYLES: Record<
  ManualCalloutTone,
  { box: string; icon: typeof Info; label: string }
> = {
  brand: {
    box: "border-brand/35 bg-brand/[0.08] text-mist",
    icon: ShieldCheck,
    label: "text-brand",
  },
  info: {
    box: "border-line bg-paper/80 text-mist",
    icon: Info,
    label: "text-ink",
  },
  warn: {
    box: "border-brand-300/45 bg-brand/[0.12] text-ink",
    icon: AlertTriangle,
    label: "text-brand-300",
  },
};

export function ManualDeckViewer({
  deck,
  downloadHref,
}: {
  deck: ManualDeck;
  downloadHref: string;
}) {
  const [index, setIndex] = useState(0);
  const [indexOpen, setIndexOpen] = useState(false);
  const [zoomed, setZoomed] = useState<{ src: string; alt: string; caption: string } | null>(null);

  const total = deck.slides.length;
  const slide = deck.slides[index] ?? deck.slides[0];
  const progress = Math.round(((index + 1) / total) * 100);

  const prev = useCallback(() => {
    setIndex((current) => Math.max(0, current - 1));
  }, []);

  const next = useCallback(() => {
    setIndex((current) => Math.min(total - 1, current + 1));
  }, [total]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.key === "Escape") {
        if (zoomed) setZoomed(null);
        else if (indexOpen) setIndexOpen(false);
        return;
      }
      if (zoomed) return;
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        prev();
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        next();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [indexOpen, next, prev, zoomed]);

  if (!slide) return null;

  return (
    <section
      aria-label={deck.title}
      className="min-w-0 space-y-4"
    >
      {/* Barra superior del visor */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-card px-4 py-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand/15 text-brand">
            <BookOpen className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-[0.95rem] font-semibold text-ink">
              {deck.title}
            </p>
            <p className="text-[0.75rem] text-fog">
              Diapositiva {index + 1} de {total} · {slideSection(slide)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setIndexOpen((open) => !open)}
            aria-expanded={indexOpen}
            className={cn(
              "inline-flex min-h-10 items-center gap-2 rounded-full border px-4 text-[0.8125rem] font-semibold transition-colors",
              indexOpen
                ? "border-brand bg-brand/10 text-ink"
                : "border-line bg-paper text-mist hover:border-brand/60 hover:text-ink",
            )}
          >
            <List className="size-4" aria-hidden="true" />
            Índice
          </button>

          <a
            href={downloadHref}
            download={deck.pptxFilename}
            className="inline-flex min-h-10 items-center gap-2 rounded-full bg-brand px-4 text-[0.8125rem] font-semibold text-onbrand transition-opacity hover:opacity-90"
          >
            <Download className="size-4" aria-hidden="true" />
            Descargar .pptx
          </a>
        </div>
      </div>

      {/* Barra de progreso */}
      <div
        className="h-1.5 w-full overflow-hidden rounded-full bg-card"
        role="progressbar"
        aria-valuemin={1}
        aria-valuemax={total}
        aria-valuenow={index + 1}
        aria-label="Progreso del manual"
      >
        <div
          className="h-full rounded-full bg-brand transition-[width] duration-200"
          style={{ width: `${progress}%` }}
        />
      </div>

      {/* Índice desplegable */}
      {indexOpen ? (
        <nav
          aria-label="Índice de diapositivas"
          className="rounded-2xl border border-line bg-card p-3 sm:p-4"
        >
          <ol className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
            {deck.slides.map((item, itemIdx) => {
              const active = itemIdx === index;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setIndex(itemIdx);
                      setIndexOpen(false);
                    }}
                    aria-current={active ? "step" : undefined}
                    className={cn(
                      "flex w-full items-start gap-2.5 rounded-xl border px-3 py-2 text-left text-[0.8125rem] transition-colors",
                      active
                        ? "border-brand bg-brand/10 font-semibold text-ink"
                        : "border-transparent bg-paper/50 text-mist hover:border-line hover:text-ink",
                    )}
                  >
                    <span
                      className={cn(
                        "mt-0.5 grid size-5 shrink-0 place-items-center rounded-md text-[0.6875rem] font-bold",
                        active ? "bg-brand text-onbrand" : "bg-card text-fog",
                      )}
                    >
                      {itemIdx + 1}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate">{slideLabel(item)}</span>
                      <span className="block truncate text-[0.6875rem] font-normal text-fog">
                        {slideSection(item)}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>
      ) : null}

      {/* Lienzo de la diapositiva activa */}
      <article className="overflow-hidden rounded-[1.5rem] border border-line bg-card shadow-sm">
        {slide.kind === "cover" ? (
          <div className="relative flex min-h-[28rem] flex-col justify-between gap-8 overflow-hidden bg-gradient-to-br from-paper via-night-2 to-paper p-7 sm:p-12">
            <div
              className="pointer-events-none absolute -right-24 -top-24 size-80 rounded-full bg-brand/15 blur-3xl"
              aria-hidden="true"
            />
            <div className="relative flex items-center justify-between gap-4">
              <span className="inline-flex items-center gap-2 rounded-full border border-brand/40 bg-brand/10 px-3.5 py-1 text-[0.75rem] font-semibold tracking-[0.06em] text-ink uppercase">
                <span className="size-1.5 rounded-full bg-brand" aria-hidden="true" />
                {slide.kicker}
              </span>
              <span className="text-[0.75rem] text-fog">v{deck.version}</span>
            </div>

            <div className="relative max-w-2xl space-y-4">
              <h2 className="display-xl text-[2.25rem] leading-[1.04] text-ink sm:text-[3.5rem]">
                {slide.title}{" "}
                <span className="text-brand">{slide.accent}</span>
              </h2>
              <p className="text-[0.95rem] leading-relaxed text-mist sm:text-[1.0625rem]">
                {slide.subtitle}
              </p>
            </div>

            <div className="relative space-y-4">
              <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {slide.meta.map((item) => (
                  <div
                    key={item.label}
                    className="rounded-xl border border-line bg-paper/70 px-3.5 py-2.5"
                  >
                    <dt className="text-[0.6875rem] font-semibold tracking-[0.08em] text-fog uppercase">
                      {item.label}
                    </dt>
                    <dd className="mt-0.5 text-[0.875rem] font-semibold text-ink">
                      {item.value}
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="text-[0.75rem] text-fog">{slide.audience}</p>
            </div>
          </div>
        ) : null}

        {slide.kind === "overview" ? (
          <div className="space-y-6 p-6 sm:p-10">
            <header className="max-w-3xl space-y-2">
              <p className="eyebrow">{slide.section}</p>
              <h2 className="display-lg text-[1.75rem] text-ink sm:text-[2.25rem]">
                {slide.title}
              </h2>
              <p className="text-[0.9rem] leading-relaxed text-fog">
                {slide.subtitle}
              </p>
            </header>

            <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
              {slide.phases.map((phase) => (
                <div
                  key={phase.number}
                  className="flex flex-col justify-between gap-3 rounded-2xl border border-line bg-paper/70 p-4"
                >
                  <div className="space-y-2">
                    <span className="inline-block rounded-lg bg-brand px-2.5 py-0.5 text-[0.75rem] font-bold text-onbrand">
                      {phase.number}
                    </span>
                    <h3 className="text-[1rem] font-semibold text-ink">
                      {phase.title}
                    </h3>
                    <p className="text-[0.8125rem] leading-relaxed text-mist">
                      {phase.summary}
                    </p>
                  </div>
                  <p className="text-[0.7rem] font-semibold tracking-[0.06em] text-fog uppercase">
                    {phase.slides}
                  </p>
                </div>
              ))}
            </div>

            <div className="rounded-2xl border border-brand/30 bg-brand/[0.06] p-5">
              <h3 className="text-[0.75rem] font-bold tracking-[0.08em] text-brand uppercase">
                Reglas esenciales
              </h3>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {slide.rules.map((rule) => (
                  <div
                    key={rule.title}
                    className="rounded-xl border border-line/80 bg-card/80 p-3.5"
                  >
                    <p className="text-[0.875rem] font-semibold text-ink">
                      {rule.title}
                    </p>
                    <p className="mt-1 text-[0.8rem] leading-relaxed text-fog">
                      {rule.detail}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}

        {slide.kind === "screen" ? (
          <div className="grid min-w-0 lg:grid-cols-[minmax(0,1.28fr),minmax(0,1fr)]">
            {/* Captura real */}
            <div className="flex flex-col justify-between gap-3 border-b border-line bg-paper p-4 sm:p-6 lg:border-b-0 lg:border-r">
              <button
                type="button"
                onClick={() =>
                  setZoomed({
                    src: slide.image,
                    alt: slide.imageAlt,
                    caption: slide.caption,
                  })
                }
                className="group relative block w-full overflow-hidden rounded-xl border border-line bg-night-2 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                aria-label="Ampliar captura de pantalla"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={slide.image}
                  alt={slide.imageAlt}
                  className={cn(
                    "aspect-[16/10] w-full bg-paper",
                    slide.imageFit === "contain" ? "object-contain" : "object-cover",
                    slide.imagePosition === "center" ? "object-center" : "object-top",
                  )}
                />
                <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1.5 rounded-full border border-line bg-paper/90 px-3 py-1 text-[0.7rem] font-semibold text-ink opacity-90 transition-opacity group-hover:opacity-100">
                  <Maximize2 className="size-3" aria-hidden="true" />
                  Ampliar
                </span>
              </button>
              <p className="text-[0.75rem] text-fog">{slide.caption}</p>
            </div>

            {/* Explicación paso a paso */}
            <div className="flex min-w-0 flex-col justify-between gap-5 p-6 sm:p-7">
              <div className="space-y-4">
                <header className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-brand px-2.5 py-0.5 text-[0.7rem] font-bold tracking-[0.06em] text-onbrand uppercase">
                      {slide.stepTag}
                    </span>
                    <span className="text-[0.75rem] font-medium text-fog">
                      {slide.section}
                    </span>
                  </div>
                  <h2 className="display-lg text-[1.45rem] leading-tight text-ink sm:text-[1.7rem]">
                    {slide.title}
                  </h2>
                  <p className="text-[0.875rem] leading-relaxed text-mist">
                    {slide.lead}
                  </p>
                </header>

                <ol className="space-y-3">
                  {slide.steps.map((step, stepIdx) => (
                    <li
                      key={step.title}
                      className="flex items-start gap-3 rounded-xl border border-line/80 bg-paper/60 p-3.5"
                    >
                      <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-brand/15 text-[0.75rem] font-bold text-brand">
                        {stepIdx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="text-[0.875rem] font-semibold text-ink">
                          {step.title}
                        </p>
                        <p className="mt-0.5 text-[0.8125rem] leading-relaxed text-fog">
                          {step.detail}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>

              {slide.callout ? (() => {
                const style = CALLOUT_STYLES[slide.callout.tone];
                const Icon = style.icon;
                return (
                  <div className={cn("rounded-xl border p-3.5 text-[0.8125rem]", style.box)}>
                    <p className="flex items-start gap-2.5">
                      <Icon className={cn("mt-0.5 size-4 shrink-0", style.label)} aria-hidden="true" />
                      <span>
                        <strong className={cn("font-semibold", style.label)}>
                          {slide.callout.label}:{" "}
                        </strong>
                        {slide.callout.text}
                      </span>
                    </p>
                  </div>
                );
              })() : null}
            </div>
          </div>
        ) : null}

        {slide.kind === "reference" ? (
          <div className="space-y-6 p-6 sm:p-10">
            <header className="max-w-3xl space-y-2">
              <p className="eyebrow">{slide.section}</p>
              <h2 className="display-lg text-[1.75rem] text-ink sm:text-[2.25rem]">
                {slide.title}
              </h2>
              <p className="text-[0.9rem] text-fog">{slide.subtitle}</p>
            </header>

            <div className="grid gap-6 lg:grid-cols-2">
              <div className="space-y-3 rounded-2xl border border-line bg-paper/70 p-5">
                <h3 className="text-[0.8rem] font-bold tracking-[0.08em] text-brand uppercase">
                  {slide.refHeading}
                </h3>
                <dl className="divide-y divide-line">
                  {slide.rows.map((row) => (
                    <div
                      key={row.label}
                      className="flex items-baseline justify-between gap-4 py-2.5"
                    >
                      <dt className="min-w-0">
                        <span className="block text-[0.875rem] font-semibold text-ink">
                          {row.label}
                        </span>
                        {row.note ? (
                          <span className="block text-[0.75rem] text-fog">
                            {row.note}
                          </span>
                        ) : null}
                      </dt>
                      <dd className="shrink-0 text-[0.95rem] font-bold text-ink">
                        {row.value}
                      </dd>
                    </div>
                  ))}
                </dl>
                {slide.refFootnote ? (
                  <p className="text-[0.75rem] leading-relaxed text-fog">
                    {slide.refFootnote}
                  </p>
                ) : null}
              </div>

              <div className="space-y-3 rounded-2xl border border-line bg-paper/70 p-5">
                <h3 className="text-[0.8rem] font-bold tracking-[0.08em] text-brand uppercase">
                  {slide.faqHeading}
                </h3>
                <div className="space-y-3">
                  {slide.faqs.map((faq) => (
                    <div
                      key={faq.question}
                      className="rounded-xl border border-line/80 bg-card/80 p-3.5"
                    >
                      <p className="text-[0.875rem] font-semibold text-ink">
                        {faq.question}
                      </p>
                      <p className="mt-1 text-[0.8125rem] leading-relaxed text-fog">
                        {faq.answer}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <p className="rounded-xl border border-brand/30 bg-brand/[0.06] px-4 py-3 text-[0.8125rem] font-medium text-mist">
              {slide.closing}
            </p>
          </div>
        ) : null}
      </article>

      {/* Controles inferior de navegación */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={prev}
          disabled={index === 0}
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-card px-5 text-[0.875rem] font-semibold text-ink transition-colors hover:border-brand disabled:pointer-events-none disabled:opacity-40"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          Anterior
        </button>

        <p className="text-[0.75rem] text-fog">
          Usá los botones o las flechas del teclado (← →) · Actualizado {deck.updatedAt}
        </p>

        <button
          type="button"
          onClick={next}
          disabled={index === total - 1}
          className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand px-5 text-[0.875rem] font-semibold text-onbrand transition-opacity hover:opacity-90 disabled:pointer-events-none disabled:opacity-40"
        >
          Siguiente
          <ChevronRight className="size-4" aria-hidden="true" />
        </button>
      </div>

      {/* Modal de ampliación de captura */}
      {zoomed ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={zoomed.alt}
          onClick={() => setZoomed(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm sm:p-8"
        >
          <div
            onClick={(event) => event.stopPropagation()}
            className="relative flex max-h-[92dvh] w-full max-w-6xl flex-col gap-3 rounded-2xl border border-line bg-paper p-3 sm:p-4"
          >
            <div className="flex items-center justify-between gap-3 px-1">
              <p className="truncate text-[0.8125rem] text-mist">{zoomed.caption}</p>
              <button
                type="button"
                onClick={() => setZoomed(null)}
                aria-label="Cerrar imagen ampliada"
                className="grid size-9 shrink-0 place-items-center rounded-full border border-line bg-card text-ink transition-colors hover:border-brand"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>
            <div className="overflow-auto rounded-xl border border-line bg-paper">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={zoomed.src}
                alt={zoomed.alt}
                className="h-auto w-full object-contain"
              />
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
