"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { ChevronLeft, ChevronRight, Hand, MessageCircle } from "lucide-react";
import { useDictionary } from "@/components/providers/dictionary-provider";
import { AddToCartButton } from "@/components/cart/add-to-cart-button";
import { playSelect } from "@/lib/sound";
import { whatsappLink } from "@/config/site";
import { formatMoney } from "@/lib/finance/format-money";
import type { ShowcaseProduct } from "./product-showcase";
import { cn } from "@/lib/utils";

/** Color de tarjeta por categoría. */
function categoryColor(category: string, index: number): number {
  const c = category.toLowerCase();
  if (c.includes("suplemento") || c.includes("nutr")) return 0xd81a22;
  if (c.includes("ropa") || c.includes("vestid")) return 0x1a1a1f;
  if (c.includes("acceso") || c.includes("acces")) return 0x2a2a33;
  return index % 2 === 0 ? 0xd81a22 : 0x8f0f15;
}

/** Letra grande para la cara de la tarjeta cuando no hay imagen. */
function initial(name: string): string {
  const cleaned = name
    .replace(/[^a-zA-Z0-9ÁÉÍÓÚÜÑáéíóúüñ ]/g, "")
    .trim();
  return (cleaned.charAt(0) || "S").toUpperCase();
}

/** Dibuja un texto centrado, truncando si excede el ancho. */
function drawLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
) {
  let line = text;
  while (ctx.measureText(line).width > maxWidth && line.length > 1) {
    line = line.slice(0, -1);
  }
  if (line !== text) line += "…";
  ctx.fillText(line, x, y);
}

/** Plantilla WhatsApp con {name} (string serializable). */
function renderWhatsappMsg(template: string, name: string, price: number): string {
  return template.replace(/\{name\}/g, `${name} (${formatMoney(price, "NIO")})`);
}

/**
 * Vitrina 3D REAL (WebGL / Three.js) — reutilizable para tienda,
 * suplementos y ropa.
 *
 * Replica el carrusel 3D de la referencia: tarjetas de producto sobre una
 * circunferencia 3D con la IMAGEN REAL del producto, rotación por arrastre
 * con inercia, rotación automática, dots, flechas, zoom por rueda y panel
 * del producto activo. El canvas tiene altura propia y el panel de
 * información (botones) queda DESPUÉS, siempre visible — no tapado.
 * Respeta prefers-reduced-motion; sin WebGL no rompe.
 *
 * `mode`:
 *  - "cart":     tienda con precio y "Agregar al carrito" + WhatsApp.
 *  - "whatsapp": suplementos/ropa sin precio fijo; consulta por WhatsApp.
 */
export function Vitrine3D({
  products,
  mode = "cart",
  whatsappMsg,
}: {
  products: ShowcaseProduct[];
  mode?: "cart" | "whatsapp";
  whatsappMsg?: string;
}) {
  const { dict } = useDictionary();
  const wrapRef = useRef<HTMLDivElement>(null);
  const loadingRef = useRef<HTMLDivElement>(null);
  const gotoSceneRef = useRef<((index: number) => void) | null>(null);
  /* Visible en pantalla: sólo rota y emite sonido si se ve. */
  const visibleRef = useRef(false);
  /* Callback para reanudar rotación cuando vuelve a ser visible. */
  const onVisibleRef = useRef<((visible: boolean) => void) | null>(null);

  const count = products.length;
  const [active, setActive] = useState(0);
  const [ready, setReady] = useState(false);

  /* "Reducir movimiento": consultado como dato externo. */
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

  const activeProduct = products[active];

  /* Vigila si el carrusel está en pantalla. Sólo rota y suena cuando se ve. */
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const visible = entry.isIntersecting;
          visibleRef.current = visible;
          onVisibleRef.current?.(visible);
        }
      },
      { threshold: 0.2 },
    );
    io.observe(wrap);
    return () => io.disconnect();
  }, []);

  /* ---- Scene setup (sólo en cliente) ---- */
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap || count === 0 || reduceMotion) return;

    let disposed = false;
    let raf = 0;
    let current = 0; // índice activo "conformado" (entero, fontero para auto/dots)
    let activeFloat = 0; // índice activo suavizado: permite deslizamiento fluido
    let isDragging = false;
    let dragStartX = 0; // x inicial del arrastre
    let dragStartActive = 0; // activeFloat al inicio del arrastre
    let autoTimer: ReturnType<typeof setTimeout> | null = null;
    let targetActive = 0; // destino del índice activo float (para suavizado)

    // ---- Distribución en ABANICO (coverflow), NO circunferencia completa ----
    // Con 80 productos, una circunferencia a ~4.5° cada una provoca que las
    // tarjetas vecinas (ancho 1.6) se solapen masivamente: no se distingue el
    // producto principal. Se muestra sólo una VENTANA de tarjetas alrededor
    // del producto activo, distribuidas en un abanico con separación angular
    // suficiente para que NO se solapen. El catálogo completo (80 productos)
    // se mantiene: dots, navegación y panel siguen referenciando todos; sólo
    // cambian las tarjetas visibles en el stage.
    const WINDOW = 2; // activo ±2 → 5 tarjetas visibles (activo + 2 por lado)
    const FAN_STEP = (34 * Math.PI) / 180; // 34° entre vecinas: cuerda ~1.98 > ancho 1.6 → sin solapamiento
    const DRAG_SENS = 0.01; // índices de producto por px arrastrados

    /** Distancia angular (en índices) de `i` respecto a `active`, normalizada
     *  al rango [-count/2, count/2] para manejar el wraparound. */
    const fanOffset = (i: number, active: number) => {
      let d = i - active;
      if (d > count / 2) d -= count;
      else if (d < -count / 2) d += count;
      return d;
    };

    // Precargar imágenes de los productos para dibujarlas en las tarjetas.
    const imgCache = new Map<string, HTMLImageElement>();
    const loadImages = (): Promise<void[]> => {
      const unique = new Set(
        products.map((p) => p.image).filter((u): u is string => !!u),
      );
      return Promise.all(
        Array.from(unique).map(
          (url) =>
            new Promise<void>((resolve) => {
              const img = new Image();
              img.onload = () => {
                imgCache.set(url, img);
                resolve();
              };
              img.onerror = () => resolve(); // sin imagen: dibujar texto solo
              img.src = url;
            }),
        ),
      );
    };

    const build = () => {
      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x070708);
      scene.fog = new THREE.Fog(0x070708, 8, 18);

      const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 50);
      camera.position.set(0, 1.1, 7.2);

      const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.15;
      wrap.appendChild(renderer.domElement);

      // Luces
      scene.add(new THREE.AmbientLight(0xffffff, 0.35));
      const key = new THREE.DirectionalLight(0xffffff, 1.1);
      key.position.set(4, 8, 5);
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.camera.near = 1;
      key.shadow.camera.far = 20;
      scene.add(key);
      const rim = new THREE.DirectionalLight(0xd81a22, 0.55);
      rim.position.set(-5, 3, -4);
      scene.add(rim);
      const fill = new THREE.PointLight(0xff4a52, 0.4, 12);
      fill.position.set(0, 2, 3);
      scene.add(fill);

      // Piso reflectivo
      const floorGeo = new THREE.CircleGeometry(6, 64);
      const floorMat = new THREE.MeshStandardMaterial({
        color: 0x0a0a0c,
        metalness: 0.7,
        roughness: 0.35,
      });
      const floor = new THREE.Mesh(floorGeo, floorMat);
      floor.rotation.x = -Math.PI / 2;
      floor.position.y = -1.35;
      floor.receiveShadow = true;
      scene.add(floor);

      // Anillo rojo en el piso
      const ringGeo = new THREE.RingGeometry(2.2, 2.45, 64);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xd81a22,
        transparent: true,
        opacity: 0.18,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = -1.34;
      scene.add(ring);

      // Grupo de tarjetas
      const group = new THREE.Group();
      scene.add(group);
      const cards: THREE.Group[] = [];
      const radius = 3.4;

      const createCard = (product: ShowcaseProduct, index: number) => {
        const cardGroup = new THREE.Group();

        const geo = new RoundedBoxGeometry(1.6, 2.1, 0.22, 4, 0.08);
        const mat = new THREE.MeshStandardMaterial({
          color: categoryColor(product.category, index),
          metalness: 0.25,
          roughness: 0.4,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        cardGroup.add(mesh);

        // Etiqueta frontal: imagen real + nombre + precio
        const canvas = document.createElement("canvas");
        canvas.width = 512;
        canvas.height = 640;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.fillStyle = "#111114";
          ctx.fillRect(0, 0, 512, 640);
          ctx.fillStyle = "#d81a22";
          ctx.fillRect(0, 0, 512, 12);

          const img = product.image ? imgCache.get(product.image) : undefined;
          if (img) {
            // Dibujar la imagen real del producto (crop centrado)
            const scale = Math.max(
              512 / img.width,
              460 / img.height,
            );
            const w = img.width * scale;
            const h = img.height * scale;
            const dx = (512 - w) / 2;
            const dy = 60 + (460 - h) / 2;
            ctx.drawImage(img, dx, dy, w, h);
            //mbrezón inferior para el nombre/precio
            ctx.fillStyle = "rgba(17,17,20,0.82)";
            ctx.fillRect(0, 500, 512, 140);
          } else {
            // Sin imagen: letra grande
            ctx.fillStyle = "#ffffff";
            ctx.font = "bold 180px Anton, Impact, sans-serif";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(initial(product.name), 256, 240);
          }

          // Nombre, marca y precio: ficha breve visible en cada tarjeta.
          ctx.textAlign = "center";
          ctx.font = "600 32px Inter, system-ui, sans-serif";
          ctx.fillStyle = "#ffffff";
          drawLabel(ctx, product.name, 256, 527, 470);
          if (product.brand) {
            ctx.font = "500 24px Inter, system-ui, sans-serif";
            ctx.fillStyle = "#d1d1d6";
            drawLabel(ctx, product.brand, 256, 563, 470);
          }

          // Precio / WhatsApp
          if (mode === "cart" && product.price > 0) {
            ctx.font = "bold 42px Anton, Impact, sans-serif";
            ctx.fillStyle = "#ff3b44";
            ctx.fillText(formatMoney(product.price, "NIO"), 256, 612);
          } else {
            ctx.font = "600 26px Inter, system-ui, sans-serif";
            ctx.fillStyle = "#ff6b72";
            ctx.fillText(mode === "whatsapp" ? "WhatsApp" : "", 256, 578);
          }
        }
        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        const labelMat = new THREE.MeshStandardMaterial({
          map: tex,
          metalness: 0.1,
          roughness: 0.6,
        });
        const label = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 1.85), labelMat);
        label.position.z = 0.12;
        cardGroup.add(label);

        const backMat = new THREE.MeshStandardMaterial({
          color: 0x1a1a1e,
          metalness: 0.3,
          roughness: 0.5,
        });
        const back = new THREE.Mesh(new THREE.PlaneGeometry(1.45, 1.85), backMat);
        back.position.z = -0.12;
        back.rotation.y = Math.PI;
        cardGroup.add(back);

        // Posición inicial en el abanico relativa al índice 0 (el animate
        // la recalcula cada frame según el producto activo). Se usa el
        // ángulo de abanico, NO el de la circunferencia completa: con 80
        // productos en circunferencia las tarjetas se solaparían.
        const initOffset = fanOffset(index, 0);
        const initAngle = initOffset * FAN_STEP;
        cardGroup.position.x = Math.sin(initAngle) * radius;
        cardGroup.position.z = Math.cos(initAngle) * radius;
        cardGroup.position.y = 0;
        cardGroup.rotation.y = initAngle;
        cardGroup.userData = { index, product };
        group.add(cardGroup);
        cards.push(cardGroup);
      };

      products.forEach(createCard);

      const goTo = (index: number) => {
        const next = ((index % count) + count) % count;
        // Definimos el destino del "índice activo float" y el índice
        // conformado (entero) que muestra el panel / dots / auto-rotación.
        targetActive = next;
        current = next;
        setActive(next);
        if (visibleRef.current) playSelect();
        resetAuto();
      };
      gotoSceneRef.current = goTo;

      const resetAuto = () => {
        if (autoTimer) clearTimeout(autoTimer);
        if (!visibleRef.current) return; // no rota si no se ve
        autoTimer = setTimeout(() => goTo(current + 1), 4800);
      };

      // Reanuda la rotación cuando el carrusel vuelve a estar en pantalla.
      onVisibleRef.current = (visible: boolean) => {
        if (visible) resetAuto();
      };

      // Drag: mueve el índice activo float directamente (abanico), sin
      // rotar el grupo 3D. Al soltar, se conforma al índice más cercano.
      const onPointerDown = (e: PointerEvent) => {
        isDragging = true;
        dragStartX = e.clientX;
        dragStartActive = activeFloat;
        wrap.setPointerCapture(e.pointerId);
        if (autoTimer) clearTimeout(autoTimer);
      };
      const onPointerMove = (e: PointerEvent) => {
        if (!isDragging) return;
        const dx = e.clientX - dragStartX;
        activeFloat = dragStartActive - dx * DRAG_SENS;
      };
      const onPointerUp = () => {
        if (!isDragging) return;
        isDragging = false;
        // Conformar al índice más cercano (wraparound) y seguir desde ahí.
        current = ((Math.round(activeFloat) % count) + count) % count;
        activeFloat = current;
        goTo(current);
      };

      // Zoom por rueda
      let zoom = 7.2;
      const onWheel = (e: WheelEvent) => {
        e.preventDefault();
        zoom = THREE.MathUtils.clamp(zoom + e.deltaY * 0.004, 5.2, 9.5);
      };

      wrap.addEventListener("pointerdown", onPointerDown);
      wrap.addEventListener("pointermove", onPointerMove);
      wrap.addEventListener("pointerup", onPointerUp);
      wrap.addEventListener("pointercancel", onPointerUp);
      wrap.addEventListener("wheel", onWheel, { passive: false });

      // Resize
      const resize = () => {
        const w = wrap.clientWidth;
        const h = wrap.clientHeight;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      };
      resize();
      window.addEventListener("resize", resize);

      // Animación
      const clock = new THREE.Clock();
      const animate = () => {
        raf = requestAnimationFrame(animate);
        if (disposed) return;
        const t = clock.getElapsedTime();

        // Suavisamos el índice activo float hacia su destino (cuando no se
        // arrastra). Durante el drag, activeFloat se controla directamente
        // en el handler, así que aquí no lo tocamos.
        if (!isDragging) {
          activeFloat += (targetActive - activeFloat) * 0.12;
        }

        // El abanico se reconstruye por tarjeta: cada producto se posiciona
        // según su offset respecto al activo float. Las tarjetas fuera de la
        // VENTANA se ocultan para que NO se solapen con las visibles. El
        // grupo NO rota: la rotación total era lo que amontonaba las 80
        // tarjetas en una circunferencia de 4.5° y las mezclaba.
        const active = activeFloat;
        cards.forEach((card) => {
          const offset = fanOffset(card.userData.index, active);
          const absOffset = Math.abs(offset);
          if (absOffset > WINDOW) {
            // Fuera de la ventana: fuera de cámara y invisible.
            card.visible = false;
            return;
          }
          card.visible = true;
          const angle = offset * FAN_STEP;
          // Posición en el abanico: el activo (offset 0) queda al frente
          // (z máximo) y las vecinas se apartan y retroceden.
          card.position.x = Math.sin(angle) * radius;
          card.position.z = Math.cos(angle) * radius;
          card.rotation.y = angle;

          // Escala y altura: el activo es el más grande y leve; las vecinas
          // decrecen con la distancia para reforzar el "protagonista".
          const scale = absOffset === 0 ? 1.12 : 0.92 - absOffset * 0.16;
          card.scale.setScalar(THREE.MathUtils.lerp(card.scale.x, scale, 0.1));
          card.position.y =
            absOffset === 0 ? Math.sin(t * 1.8) * 0.06 : 0;
        });

        camera.position.z = THREE.MathUtils.lerp(camera.position.z, zoom, 0.06);
        camera.position.y = 1.1 + Math.sin(t * 0.6) * 0.04;
        camera.lookAt(0, 0.2, 0);
        ring.material.opacity = 0.12 + Math.sin(t * 1.5) * 0.06;

        renderer.render(scene, camera);
      };

      // Hide loading y arrancar
      if (loadingRef.current) loadingRef.current.classList.add("hide");
      setReady(true);
      resetAuto();
      animate();

      return () => {
        disposed = true;
        cancelAnimationFrame(raf);
        if (autoTimer) clearTimeout(autoTimer);
        onVisibleRef.current = null;
        wrap.removeEventListener("pointerdown", onPointerDown);
        wrap.removeEventListener("pointermove", onPointerMove);
        wrap.removeEventListener("pointerup", onPointerUp);
        wrap.removeEventListener("pointercancel", onPointerUp);
        wrap.removeEventListener("wheel", onWheel);
        window.removeEventListener("resize", resize);
        renderer.dispose();
        if (renderer.domElement.parentNode === wrap) {
          wrap.removeChild(renderer.domElement);
        }
        gotoSceneRef.current = null;
      };
    };

    // Precargar imágenes y luego construir el scene.
    loadImages().then(build);

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      if (autoTimer) clearTimeout(autoTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count, reduceMotion, mode]);

  const goTo = useCallback(
    (index: number) => {
      const next = ((index % count) + count) % count;
      if (gotoSceneRef.current) {
        gotoSceneRef.current(next);
      } else {
        setActive(next);
        if (visibleRef.current) playSelect();
      }
    },
    [count],
  );

  const eyebrow =
    mode === "cart" ? dict.tienda.eyebrow : dict.supplements.eyebrow;
  const consultLabel =
    mode === "cart" ? dict.tienda.consult : dict.supplements.consult;

  return (
    <div className="mx-auto w-full">
      {/* Canvas 3D — altura propia, NO envuelve el panel de botones */}
      <div
        className={cn(
          "relative mx-auto w-full",
          "h-[min(50vh,420px)]",
          "sm:h-[min(56vh,480px)]",
        )}
      >
        <div
          ref={wrapRef}
          className="relative size-full cursor-grab"
          style={{ touchAction: "none" }}
          aria-label={
            mode === "cart" ? dict.tienda.rotate : dict.supplements.rotate
          }
          role="group"
        >
          {/* Loading */}
          <div
            ref={loadingRef}
            className="absolute inset-0 z-5 grid place-items-center bg-night transition-opacity duration-500"
            style={{
              opacity: ready ? 0 : 1,
              pointerEvents: ready ? "none" : "auto",
            }}
          >
            <span className="display-xl text-xl tracking-[0.1em] text-mute sm:text-2xl">
              CARGANDO 3D…
            </span>
          </div>

          {/* Flechas de navegación */}
          <button
            type="button"
            onClick={() => goTo(active - 1)}
            aria-label="Producto anterior"
            className="absolute left-2 top-1/2 z-20 grid size-11 -translate-y-1/2 place-items-center rounded-full border border-white/15 bg-night-3/80 text-white backdrop-blur-md transition-colors hover:border-brand hover:bg-brand/20 sm:left-3"
          >
            <ChevronLeft className="size-4.5" />
          </button>
          <button
            type="button"
            onClick={() => goTo(active + 1)}
            aria-label="Producto siguiente"
            className="absolute right-2 top-1/2 z-20 grid size-11 -translate-y-1/2 place-items-center rounded-full border border-white/15 bg-night-3/80 text-white backdrop-blur-md transition-colors hover:border-brand hover:bg-brand/20 sm:right-3"
          >
            <ChevronRight className="size-4.5" />
          </button>
        </div>
      </div>

      {/* Panel de información — DESPUÉS del canvas, siempre visible */}
      <div className="relative z-10 mx-auto mt-8 max-w-xl px-1 text-center">
        <span className="text-[0.7rem] font-bold uppercase tracking-[0.18em] text-brand">
          {eyebrow}
        </span>
        <h3 className="display-xl mt-2 text-[1.6rem] leading-[0.95] text-ink sm:text-[2.1rem]">
          {activeProduct?.name ??
            (mode === "cart" ? dict.tienda.pendiente : dict.supplements.note)}
        </h3>

        {mode === "cart" && activeProduct?.brand ? (
          <p className="mt-2 text-sm text-mist">
            {dict.tienda.marca}: <span className="font-semibold text-ink">{activeProduct.brand}</span>
          </p>
        ) : null}

        {/* Precio y stock son informativos; checkout valida ambos de nuevo. */}
        {mode === "cart" && activeProduct ? (
          <>
            <div className="mt-1.5 text-xl text-brand-300 sm:text-2xl">
              {formatMoney(activeProduct.price, "NIO")}
            </div>
            <p className={cn("mt-1 text-xs", activeProduct.disponible ? "text-mist" : "text-brand-300")}>
              {activeProduct.disponible ? dict.tienda.disponible : dict.tienda.agotado}
            </p>
          </>
        ) : null}

        {/* Nota (modo whatsapp) */}
        {mode === "whatsapp" ? (
          <p className="mt-1.5 text-[0.8125rem] text-mist">
            {dict.supplements.note}
          </p>
        ) : null}

        {/* Botones — claramente visibles, no tapados */}
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          {mode === "cart" && activeProduct ? (
            <AddToCartButton
              product={{
                product_id: activeProduct.id,
                name: activeProduct.name,
                price: activeProduct.price,
                category: activeProduct.category,
                image: activeProduct.image,
              }}
              label={dict.tienda.agregar}
              disabled={!activeProduct.disponible}
            />
          ) : null}

          {activeProduct ? (
            <a
              href={whatsappLink(
                mode === "whatsapp" && whatsappMsg
                  ? renderWhatsappMsg(
                      whatsappMsg,
                      activeProduct.name,
                      activeProduct.price,
                    )
                  : mode === "cart"
                    ? `Hola, me interesa el producto "${activeProduct.name}" (${formatMoney(
                        activeProduct.price,
                        "NIO",
                      )}).`
                    : undefined,
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-full border border-white/35 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:border-brand hover:text-brand-300"
            >
              <MessageCircle className="size-4" aria-hidden="true" />
              {consultLabel}
            </a>
          ) : null}
        </div>

        {/* Dots */}
        <div
          className="mt-5 flex justify-center gap-2"
          role="tablist"
          aria-label={
            mode === "cart" ? dict.tienda.rotate : dict.supplements.rotate
          }
        >
          {products.map((p, i) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={i === active}
              aria-label={p.name}
              onClick={() => goTo(i)}
              className={cn(
                "size-2.5 rounded-full transition-all",
                i === active
                  ? "bg-brand scale-[1.35] shadow-[0_0_12px_rgba(216,26,34,0.6)]"
                  : "bg-white/20",
              )}
            />
          ))}
        </div>

        {/* Hint */}
        <p className="mt-4 flex items-center justify-center gap-1.5 text-[0.8rem] text-mute">
          <Hand className="size-3.5" aria-hidden="true" />
          {mode === "cart" ? dict.tienda.drag : dict.supplements.drag}
        </p>
      </div>
    </div>
  );
}
