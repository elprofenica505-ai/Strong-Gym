/* Service Worker de Strong Gym.
 *
 * Estrategia:
 *   - Assets estáticos (imágenes, JS, CSS, fuentes): cache-first. Si el
 *     archivo está en caché, se sirve desde ahí; si no, se baja de la
 *     red y se guarda. El navegador puede llegar a tener cientos de KB
 *     en caché, que es lo que hace que la app abra instantánea aún sin
 *     red.
 *   - Páginas HTML: red con fallback a la pantalla offline. No guardar
 *     HTML personalizado: incluso el inicio contiene menú y sesión.
 *     Sólo las pantallas /es/offline y /en/offline admiten caché.
 *   - API y Supabase: nunca se cachean. Reservar, cancelar, login y
 *     todo lo que toca la base de datos va SIEMPRE por la red; si
 *     falla, la app muestra el error y se acabó.
 *
 * Versión del caché: cambiarla fuerza al SW a descartar todo el
 * caché viejo en la próxima activación.
 */
const CACHE_VERSION = "strong-gym-v10";
const ASSET_CACHE = `${CACHE_VERSION}-assets`;
const PAGE_CACHE = `${CACHE_VERSION}-pages`;

const OFFLINE_PAGES = ["/es/offline", "/en/offline"];
const NEXT_STATIC_REF_RE =
  /["'](\/_next\/static\/[A-Za-z0-9._/%-]+?\.(?:js|css)(?:\?[^"'\s<>]*)?)["']/g;
const MAX_OFFLINE_CHUNKS = 60;

const PRECACHE_ASSETS = [
  "/brand/strong-gym-logo.jpg",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/maskable-512.png",
  "/icons/apple-touch-icon.png",
  "/splash/splash-1125x2436.png",
  "/splash/splash-1242x2208.png",
  "/splash/splash-750x1334.png",
  "/splash/splash-640x1136.png",
  // Emblema de la pantalla de carga (tiene que estar antes del primer toque).
  "/brand/emblema-strong.webp",
  // Trueno de la pantalla de carga (12 KB).
  "/sounds/trueno.mp3",
  // Imágenes reales del gimnasio (las que usa la página).
  "/images/fachada.jpg",
  "/images/grupo.jpg",
  "/images/pesas.jpg",
  "/images/sala1.jpg",
  "/images/sala2.jpg",
  "/images/pareja1.jpg",
  "/images/cambio.jpg",
  "/images/boxeo.jpg",
  "/images/sacos.jpg",
  "/images/abs.jpg",
  "/images/triceps.jpg",
  "/images/pantorrilla.jpg",
  "/images/dip.jpg",
  "/images/supl1.jpg",
];

/* Sólo cacheamos páginas de nuestro propio sitio; cualquier otro origen
   (Supabase, Google Fonts, etc.) va por la red sin cachear. */
const isSameOrigin = (url) => url.origin === self.location.origin;

const isAsset = (req) => {
  const dest = req.destination;
  return (
    dest === "image" ||
    dest === "script" ||
    dest === "style" ||
    dest === "font" ||
    dest === "manifest"
  );
};

const isNavigation = (req) => req.mode === "navigate";

/* Extrae sólo rutas JS/CSS de /_next/static del mismo origen para que
   /es/offline y /en/offline hidraten su libreta local sin conexión. */
function extractOfflineChunks(html) {
  const chunks = new Set();
  if (typeof html !== "string") return chunks;
  NEXT_STATIC_REF_RE.lastIndex = 0;
  let match;
  while ((match = NEXT_STATIC_REF_RE.exec(html)) !== null) {
    const raw = match[1];
    if (
      !raw ||
      raw.startsWith("//") ||
      raw.includes("..") ||
      raw.includes("\\")
    ) {
      continue;
    }
    try {
      const resolved = new URL(raw, self.location.origin);
      if (isSameOrigin(resolved) && resolved.pathname.startsWith("/_next/static/")) {
        chunks.add(resolved.pathname + resolved.search);
        if (chunks.size >= MAX_OFFLINE_CHUNKS) break;
      }
    } catch {
      // Ignoramos referencias malformadas.
    }
  }
  return chunks;
}

self.addEventListener("install", (event) => {
  // Tomamos el control apenas se instala, sin esperar a que se cierren
  // las pestañas viejas. Así la primera visita offline ya funciona.
  event.waitUntil(
    (async () => {
      const [assetCache, pageCache] = await Promise.all([
        caches.open(ASSET_CACHE),
        caches.open(PAGE_CACHE),
      ]);
      // addAll falla si UNA URL falla. Usamos individual para que la
      // SW se instale aunque falte una imagen puntual.
      await Promise.all(
        PRECACHE_ASSETS.map((url) =>
          assetCache.add(url).catch(() => {
            // Si un asset no existe todavía, lo dejamos fuera de la
            // precarga; igual lo cachearemos la primera vez que el
            // usuario lo pida.
          }),
        ),
      );
      // Precargamos /es/offline y /en/offline en PAGE_CACHE (sin cookies,
      // para nunca guardar HTML con sesión) junto con sus chunks JS/CSS.
      const offlineChunks = new Set();
      await Promise.all(
        OFFLINE_PAGES.map(async (pageUrl) => {
          try {
            const res = await fetch(pageUrl, {
              cache: "reload",
              credentials: "omit",
            });
            if (!res || !res.ok) return;
            await pageCache.put(pageUrl, res.clone());
            const html = await res.text();
            for (const chunk of extractOfflineChunks(html)) {
              offlineChunks.add(chunk);
            }
          } catch {
            // Si falla en la instalación, networkFirstPage seguirá
            // intentando guardarla si el usuario la abre con red.
          }
        }),
      );
      await Promise.all(
        Array.from(offlineChunks)
          .slice(0, MAX_OFFLINE_CHUNKS)
          .map(async (chunkUrl) => {
            try {
              const res = await fetch(chunkUrl, { credentials: "omit" });
              if (res && res.ok) {
                await assetCache.put(chunkUrl, res.clone());
              }
            } catch {
              // Se ignoran errores puntuales de precarga.
            }
          }),
      );
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  // Limpiamos caches de versiones viejas.
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => !k.startsWith(CACHE_VERSION))
          .map((k) => caches.delete(k)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;

  // Sólo GET.
  if (req.method !== "GET") return;
  // Sólo mismo origen (no cacheamos Supabase ni nada externo).
  const url = new URL(req.url);
  if (!isSameOrigin(url)) return;
  // El manifest, el SW y los endpoints de Next no se tocan.
  if (url.pathname === "/sw.js" || url.pathname.startsWith("/api/")) return;

  if (isNavigation(req)) {
    event.respondWith(networkFirstPage(req));
  } else if (isAsset(req)) {
    event.respondWith(cacheFirstAsset(req));
  }
  // RSC/prefetch y otros requests: red normal, nunca un HTML cacheado.
});

async function cacheFirstAsset(req) {
  const cache = await caches.open(ASSET_CACHE);
  const cached = await cache.match(req);
  if (cached) {
    // Refresco en background (stale-while-revalidate) para que la
    // próxima vez tenga la versión nueva.
    fetch(req)
      .then((res) => {
        if (res && res.ok) cache.put(req, res.clone());
      })
      .catch(() => {});
    return cached;
  }
  try {
    const res = await fetch(req);
    if (res && res.ok) cache.put(req, res.clone());
    return res;
  } catch (err) {
    // Sin red y sin caché: mejor un 504 honesto que un fallo raro.
    return new Response("", { status: 504, statusText: "Offline" });
  }
}

async function networkFirstPage(req) {
  const cache = await caches.open(PAGE_CACHE);
  try {
    const res = await fetch(req);
    if (res && res.ok && /^\/(es|en)\/offline$/.test(new URL(req.url).pathname)) {
      await cache.put(req, res.clone());
    }
    return res;
  } catch (err) {
    // No devolver una sesión/denegación anterior de /panel o /mi-cuenta.
    // Fallback: la página offline del idioma correcto (si la podemos
    // deducir) o genérica.
    const acceptLang = req.headers.get("accept-language") || "";
    const isEn = acceptLang.toLowerCase().startsWith("en");
    const offlineUrl = isEn ? "/en/offline" : "/es/offline";
    const offline = await cache.match(offlineUrl);
    if (offline) return offline;
    return new Response(
      "<h1>Sin conexión</h1><p>Volvé a conectarte a internet para usar Strong Gym.</p>",
      { status: 503, headers: { "content-type": "text/html; charset=utf-8" } },
    );
  }
}
