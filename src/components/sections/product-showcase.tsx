"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { MessageCircle, ShoppingBag, RotateCw, Hand } from "lucide-react";
import type { Locale } from "@/i18n/config";
import { whatsappLink } from "@/config/site";
import { cn } from "@/lib/utils";
import { AddToCartButton } from "@/components/cart/add-to-cart-button";
import { playSelect } from "@/lib/sound";

/** Producto para la vitrina 3D. */
export interface ShowcaseProduct {
  id: string;
  name: string;
  category: string;
  brand?: string;
  price: number;
  image?: string;
  disponible: boolean;
}

interface ShowcaseText {
  rotate: string;
  price: string;
  available: string;
  soldOut: string;
  buy: string;
  consult: string;
  drag: string;
  hint: string;
}

/**
 * Plantilla del mensaje WhatsApp con un marcador `{name}` que se
 * reemplaza por el nombre del producto. Se pasa como **string** (no
 * como función) porque cruza la frontera Server → Client y Next.js no
 * puede serializar funciones en el payload RSC: pasar una función
 * disparaba "error del servidor" al cargar la página.
 */

/**
 * Vitrina 3D interactiva de la tienda.
 *
 * Los productos se colocan en una circunferencia 3D con perspectiva CSS.
 * Se rota con cursor o tacto (drag), el producto del centro se enfoca y
 * muestra precio, disponibilidad y botón de compra/consulta por WhatsApp.
 *
 * Sin WebGL ni librerías externas: es transform 3D (GPU). Respeta
 * prefers-reduced-motion. El contenido se renderiza en SSR con el primer
 * producto al frente, así que sin JS se ve completo.
 *
 * `mode`:
 *  - "cart":   tienda con precio y "Agregar al carrito" + WhatsApp.
 *  - "whatsapp": suplementos sin precio fijo; la acción es consultar por
 *              WhatsApp con el producto ya escrito en el mensaje.
 */
export function ProductShowcase({
  products,
  locale,
  text,
  mode = "cart",
  whatsappMsg,
}: {
  products: ShowcaseProduct[];
  locale: Locale;
  text: ShowcaseText;
  mode?: "cart" | "whatsapp";
  whatsappMsg?: string;
}) {
  const count = products.length;
  const angleStep = count > 0 ? 360 / count : 0;

  const [rotation, setRotation] = useState(0);
  const [dragging, setDragging] = useState(false);

  /* "Reducir movimiento": consultado como dato externo (useSyncExternalStore)
     para no llamar setState dentro de un effect. */
  function subscribeReduceMotion(callback: () => void) {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    mq.addEventListener("change", callback);
    return () => mq.removeEventListener("change", callback);
  }
  const reduceMotion = useSyncExternalStore(
    subscribeReduceMotion,
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );

  /* Producto activo: derivado del rotation actual (sin effect ni setState).
     El producto i queda al frente cuando rotación == -angleStep * i (mod 360). */
  let active = 0;
  if (count > 0) {
    let bestDelta = Infinity;
    for (let i = 0; i < count; i++) {
      const delta = Math.abs(((rotation + angleStep * i) % 360 + 360) % 360);
      const d = Math.min(delta, 360 - delta);
      if (d < bestDelta) {
        bestDelta = d;
        active = i;
      }
    }
  }

  const dragStart = useRef({ x: 0, rotation: 0, lastX: 0, lastT: 0 });
  const stageRef = useRef<HTMLDivElement>(null);
  /** Verdadero si el gesto actual superó el umbral de arrastre (para
   *  no disparar un click en el botón "Agregar" después de arrastrar). */
  const dragMovedRef = useRef(false);
  /** Velocidad de rotación (deg/frame) para la inercia al soltar. */
  const velocityRef = useRef(0);

  /* Radio de la circunferencia. Se mide el ancho real del stage
     (aspect-square) con ResizeObserver para que la distribución 3D se
     adapte a cualquier tamaño. */
  const [stageWidth, setStageWidth] = useState(0);
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) setStageWidth(entry.contentRect.width);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const radius = stageWidth > 0 ? stageWidth * 0.46 : 0;

  /*
   * Rotación CONTINUA con INERCIA (modelo OrbitControls):
   *  · Mientras no se arrastra, hay un movimiento ambiente constante
   *    (velocidad base) que nunca se detiene por un tap.
   *  · Al soltar un arrastre, la velocidad reciente se conserva y se
   *    aplica con fricción (inercia): el carrusel sigue girando y se
   *    apagará suavemente hasta retomar el movimiento ambiente.
   *  · Los taps (botón WhatsApp, Agregar, dots, info) NO tocan la
   *    velocidad: no detienen el movimiento continuo, solo accionan.
   */
  const AUTO_VEL = 0.12; // deg/frame del movimiento ambiente
  /** Sensibilidad del arrastre (deg por px). Mayor = más "agarre": con
   *  un arrastre breve se avanza fácilmente al siguiente producto. */
  const DRAG_SENS = 0.7;
  useEffect(() => {
    if (count <= 1 || reduceMotion || dragging) return;
    let raf = 0;
    const tick = () => {
      const v = velocityRef.current;
      if (Math.abs(v) > 0.02) {
        // Inercia: aplica la velocidad y la disipa con fricción.
        setRotation((r) => (r + v + 360) % 360);
        velocityRef.current = v * 0.95;
      } else {
        // Movimiento ambiente continuo.
        velocityRef.current = 0;
        setRotation((r) => (r + AUTO_VEL + 360) % 360);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [count, reduceMotion, dragging]);

  const goTo = useCallback(
    (index: number) => {
      const next = ((index % count) + count) % count;
      // Navegación (dots/flechas): solo pone el producto al frente.
      // NO toca la velocidad: el movimiento continuo sigue (separación
      // de eventos: la navegación no detiene la rotación).
      playSelect();
      setRotation(-angleStep * next);
    },
    [angleStep, count],
  );

  // Umbral (px) para distinguir toque de arrastre.
  const TAP_UMBRAL = 10;

  // ---- Drag con inercia ----
  // Se captura el puntero en el STAGE (no en el hijo anidado, que
  // re-renderiza al cambiar el producto activo y rompía el seguimiento).
  const onPointerDown = (e: React.PointerEvent) => {
    if (count <= 1) return;
    dragMovedRef.current = false;
    velocityRef.current = 0;
    dragStart.current = {
      x: e.clientX,
      rotation,
      lastX: e.clientX,
      lastT: performance.now(),
    };
    setDragging(true);
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragging) return;
    const dx = e.clientX - dragStart.current.x;
    if (!dragMovedRef.current && Math.abs(dx) < TAP_UMBRAL) return;
    dragMovedRef.current = true;
    const next = dragStart.current.rotation + dx * DRAG_SENS;
    setRotation(next);
    // VELOCIDAD para la inercia al soltar: deg/frame (normalizado a 16ms).
    const now = performance.now();
    const ddt = now - dragStart.current.lastT;
    if (ddt > 0) {
      const ddx = e.clientX - dragStart.current.lastX;
      velocityRef.current = (ddx * DRAG_SENS * 16) / ddt;
      dragStart.current.lastX = e.clientX;
      dragStart.current.lastT = now;
    }
  };
  const endDrag = (e: React.PointerEvent) => {
    if (!dragging) return;
    setDragging(false);
    (e.currentTarget as Element).releasePointerCapture?.(e.pointerId);
    // INERCIA: conservar la velocidad del último movimiento (limitada)
    // para que el carrusel siga girando y se apague con fricción. No
    // hay snap ni pausa: el movimiento continuo no se detiene.
    velocityRef.current = Math.max(-9, Math.min(9, velocityRef.current));
  };

  /* Evita que, tras un arrastre, el click posterior active el botón
     "Agregar" del producto. En fase capture se ejecuta ANTES del onClick
     del botón, así que stopPropagation lo cancela. */
  const onStageClickCapture = (e: React.MouseEvent) => {
    if (dragMovedRef.current) {
      e.preventDefault();
      e.stopPropagation();
      dragMovedRef.current = false;
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (count === 0) return;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      goTo(active - 1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      goTo(active + 1);
    }
  };

  const formatMoney = (value: number) =>
    new Intl.NumberFormat(locale === "es" ? "es-NI" : "en-US", {
      style: "currency",
      currency: "NIO",
    }).format(value);

  if (count === 0) return null;

  const current = products[active];
  const msg = whatsappMsg
    ? whatsappMsg.replace("{name}", current.name)
    : locale === "es"
      ? `Hola, me interesa "${current.name}". ¿Lo tienen disponible?`
      : `Hi, I am interested in "${current.name}". Is it available?`;

  return (
    <div className="grid items-center gap-8 lg:grid-cols-2 lg:gap-12">
      {/* Stage 3D */}
      <div
        ref={stageRef}
        role="group"
        aria-roledescription="carrusel 3D"
        aria-label={text.rotate}
        className="stage-3d relative aspect-square w-full max-w-xl select-none touch-action-none lg:max-w-none"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onClickCapture={onStageClickCapture}
        onKeyDown={onKeyDown}
        tabIndex={0}
      >
        <div
          className={cn(
            "carousel-3d absolute inset-0",
            (reduceMotion || dragging) && "transition-none",
          )}
          style={{ transform: `rotateY(${rotation}deg)` }}
        >
          {products.map((product, index) => {
            const angle = angleStep * index;
            const isActive = index === active;
            const dist = Math.abs(((rotation + angle) % 360 + 360) % 360);
            const frontDist = Math.min(dist, 360 - dist);
            const scale = isActive ? 1 : Math.max(0.5, 1 - frontDist / 150);
            const opacity = isActive ? 1 : Math.max(0.18, 1 - frontDist / 90);
            const blur = isActive ? 0 : Math.min(3, frontDist / 38);
            // Cada producto va a su posición en la circunferencia; el
            // activo se acerca hacia el espectador.
            const translateZ = isActive ? `${radius + 30}px` : `${radius}px`;

            return (
              <div
                key={product.id}
                className={cn(
                  "product-3d grid place-items-center",
                  (reduceMotion || dragging) && "transition-none",
                  isActive && "product-3d-active",
                )}
                style={{
                  transform: `rotateY(${angle}deg) translateZ(${translateZ}) scale(${scale})`,
                  opacity,
                  filter: blur ? `blur(${blur}px)` : undefined,
                }}
              >
                <ProductCard
                  product={product}
                  active={isActive}
                  mode={mode}
                  formatMoney={formatMoney}
                  text={text}
                />
              </div>
            );
          })}
        </div>

        {/* Glow central detrás del producto enfocado */}
        <div
          className="pointer-events-none absolute left-1/2 top-1/2 size-[62%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand/25 blur-[70px]"
          aria-hidden="true"
        />
        {/* Guide ring */}
        <div
          className="pointer-events-none absolute inset-6 rounded-[2.5rem] ring-1 ring-white/10"
          aria-hidden="true"
        />

        {/* Indicador de rotación + hint de drag */}
        <div className="pointer-events-none absolute inset-x-0 top-3 flex items-center justify-center gap-2">
          {!reduceMotion && count > 1 ? (
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-night/60 px-3 py-1.5 text-[0.6875rem] font-semibold tracking-[0.12em] uppercase text-white/70 backdrop-blur-sm",
                dragging && "text-brand-300",
              )}
            >
              <RotateCw className={cn("size-3.5", dragging && "animate-spin")} />
              {text.drag}
            </span>
          ) : null}
        </div>

        {/* Dots de navegación: cada uno va a un producto (cliqueables) */}
        <div
          className="track-3d inset-x-6 bottom-6 flex items-center justify-center gap-2"
          role="group"
          aria-label={text.rotate}
        >
          {products.map((product, i) => (
            <button
              key={product.id}
              type="button"
              onClick={() => goTo(i)}
              aria-label={`${i + 1}`}
              aria-current={i === active}
              className={cn(
                "size-2.5 rounded-full transition-all duration-300",
                i === active
                  ? "scale-150 bg-brand"
                  : "bg-white/25 hover:bg-white/50",
              )}
            />
          ))}
        </div>
      </div>

      {/* Panel de detalles del producto enfocado */}
      <div className="flex flex-col">
        <div
          key={current.id}
          className="animate-flip-in flex flex-col gap-5 rounded-3xl border border-line bg-card p-6 shadow-[0_28px_80px_-32px_rgba(216,26,34,0.45)] sm:p-7"
        >
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <span className="eyebrow">{current.category}</span>
              <h3 className="display-xl mt-2 text-[1.75rem] leading-[0.95] text-ink sm:text-[2.25rem]">
                {current.name}
              </h3>
            </div>
            <span
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[0.7rem] font-bold tracking-[0.1em] uppercase",
                current.disponible
                  ? "bg-ok/15 text-ok"
                  : "bg-danger/15 text-danger",
              )}
            >
              <span
                className={cn(
                  "size-1.5 rounded-full",
                  current.disponible ? "bg-ok animate-pulse" : "bg-danger",
                )}
                aria-hidden="true"
              />
              {current.disponible ? text.available : text.soldOut}
            </span>
          </div>

          {mode === "cart" ? (
            <div className="flex items-baseline gap-2">
              <span className="display-xl text-[2.75rem] leading-none text-brand-300">
                {formatMoney(current.price)}
              </span>
              <span className="text-[0.75rem] text-fog">{text.price}</span>
            </div>
          ) : null}

          <p className="text-[0.8125rem] leading-relaxed text-fog">{text.hint}</p>

          <div className="mt-auto flex flex-col gap-3 pt-2">
            {mode === "cart" && current.disponible ? (
              <AddToCartButton
                product={{
                  product_id: current.id,
                  name: current.name,
                  price: current.price,
                  category: current.category,
                  image: current.image,
                }}
                label={text.buy}
                className="w-full"
              />
            ) : mode === "cart" ? (
              <span className="block w-full rounded-full border border-line bg-cloud px-4 py-2.5 text-center text-sm font-semibold text-fog opacity-70">
                {text.soldOut}
              </span>
            ) : (
              <span className="block w-full rounded-full border border-brand/30 bg-brand-soft px-4 py-2.5 text-center text-[0.8125rem] font-semibold text-brand-300">
                {text.consult}
              </span>
            )}
            <a
              href={whatsappLink(msg)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-full border border-white/20 bg-night-3 px-5 py-3 text-[0.875rem] font-semibold text-white transition-colors hover:border-brand hover:bg-brand/15 active:scale-[0.98]"
            >
              <MessageCircle className="size-4" aria-hidden="true" />
              {text.consult}
            </a>
          </div>

          {/* Navegación por teclado/botones */}
          {count > 1 ? (
            <div className="flex items-center justify-between border-t border-line pt-4">
              <button
                type="button"
                onClick={() => goTo(active - 1)}
                aria-label={text.rotate}
                className="grid size-9 place-items-center rounded-full border border-line text-fog transition-colors hover:border-brand hover:text-brand"
              >
                <RotateCw className="size-4" aria-hidden="true" />
              </button>
              <span className="font-mono text-[0.75rem] tabular-nums text-fog">
                {String(active + 1).padStart(2, "0")} / {String(count).padStart(2, "0")}
              </span>
              <button
                type="button"
                onClick={() => goTo(active + 1)}
                aria-label={text.rotate}
                className="grid size-9 place-items-center rounded-full border border-line text-fog transition-colors hover:border-brand hover:text-brand"
              >
                <RotateCw className="size-4 rotate-180" aria-hidden="true" />
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** Tarjeta de producto dentro del stage 3D. */
function ProductCard({
  product,
  active,
  mode,
  formatMoney,
  text,
}: {
  product: ShowcaseProduct;
  active: boolean;
  mode: "cart" | "whatsapp";
  formatMoney: (value: number) => string;
  text: ShowcaseText;
}) {
  return (
    <div
      className={cn(
        "flex w-[68%] max-w-[15rem] flex-col overflow-hidden rounded-3xl border bg-card transition-all duration-500 sm:w-[62%]",
        active
          ? "border-brand/50 bg-gradient-to-b from-brand-soft to-card"
          : "border-line",
      )}
    >
      {/* Imagen / placeholder */}
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-cloud">
        {product.image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={product.image}
            alt={product.name}
            className="size-full object-cover"
          />
        ) : (
          <div className="grid h-full w-full place-items-center bg-[radial-gradient(60%_60%_at_50%_40%,rgba(216,26,34,0.25),transparent_70%)]">
            <ShoppingBag className="size-7 text-brand-300" aria-hidden="true" />
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-card via-card/20 to-transparent" />
      </div>
      <div className="flex flex-1 flex-col p-4">
        <span className="text-[0.625rem] font-semibold uppercase tracking-[0.08em] text-fog">
          {product.category}
        </span>
        <p className="mt-1 line-clamp-2 text-[0.9rem] font-semibold leading-snug text-ink">
          {product.name}
        </p>
        <div className="mt-auto flex items-center justify-between pt-3">
          {mode === "cart" ? (
            <span className="text-base font-bold tabular-nums text-brand-300">
              {formatMoney(product.price)}
            </span>
          ) : (
            <span className="text-[0.65rem] font-bold uppercase tracking-wide text-brand-300">
              {text.consult}
            </span>
          )}
          <span
            className={cn(
              "text-[0.65rem] font-bold uppercase tracking-wide",
              product.disponible ? "text-ok" : "text-danger",
            )}
          >
            {product.disponible ? text.available : text.soldOut}
          </span>
        </div>
      </div>
    </div>
  );
}

/** Ícono de mano para uso en hint de drag (exportado para reutilización). */
export const DragHintIcon = Hand;
