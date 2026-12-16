import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
function worker(fetch) {
  const handlers = {};
  const writes = [];
  const matches = [];
  const cache = {
    put: async (request) => { writes.push(request.url); },
    match: async (request) => {
      matches.push(request);
      // Sólo el fallback offline está disponible; nunca una página privada.
      if (request === "/es/offline") return new Response("Sin conexión");
      return undefined;
    },
  };
  vm.runInNewContext(source, {
    self: { location: { origin: "https://gym.example" }, addEventListener: (name, handler) => { handlers[name] = handler; } },
    caches: { open: async () => cache }, fetch, URL, Response,
  });
  return { handlers, writes, matches };
}

for (const path of ["/es/panel", "/es/mi-cuenta", "/es"]) {
  test(`SW no guarda HTML personalizado de ${path}`, async () => {
    const { handlers, writes } = worker(async () => new Response("HTML con sesión"));
    let response;
    handlers.fetch({ request: { method: "GET", mode: "navigate", url: `https://gym.example${path}` }, respondWith: (value) => { response = value; } });
    assert.equal(await (await response).text(), "HTML con sesión");
    assert.deepEqual(writes, []);
  });
}

test("SW sin red: no consulta una denegación/sesión vieja del panel", async () => {
  const { handlers, matches } = worker(async () => { throw new Error("offline"); });
  let response;
  handlers.fetch({ request: { method: "GET", mode: "navigate", url: "https://gym.example/es/panel", headers: new Headers() }, respondWith: (value) => { response = value; } });
  assert.equal(await (await response).text(), "Sin conexión");
  assert.deepEqual(matches, ["/es/offline"]);
});

test("SW no intercepta API ni RSC/prefetch", () => {
  const { handlers } = worker(() => assert.fail("no debería hacer fetch desde el SW"));
  for (const path of ["/api/account", "/es/panel?_rsc=test"]) {
    handlers.fetch({ request: { method: "GET", mode: "cors", url: `https://gym.example${path}` }, respondWith: () => assert.fail("no interceptar") });
  }
});

test("SW en install precarga /es/offline en PAGE_CACHE (sin cookies) y sólo chunks JS/CSS locales", async () => {
  const handlers = {};
  const stores = new Map();
  const fetchCalls = [];
  let skipped = false;
  const getStore = (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const map = stores.get(name);
    return {
      add: async (url) => { map.set(url, new Response("asset")); },
      put: async (url, res) => { map.set(url, res); },
      match: async (url) => map.get(url),
    };
  };
  const fakeHtml = [
    '<link rel="stylesheet" href="/_next/static/css/app-123.css">',
    '<script src="/_next/static/chunks/main-abc.js?v=1"></script>',
    '<script src="https://evil.example/_next/static/chunks/bad.js"></script>',
    '<script src="//evil.example/_next/static/chunks/proto.js"></script>',
    '<script src="/_next/static/chunks/../../secret.js"></script>',
    '<script src="/api/private.js"></script>',
  ].join("");

  vm.runInNewContext(source, {
    self: {
      location: { origin: "https://gym.example" },
      addEventListener: (name, handler) => { handlers[name] = handler; },
      skipWaiting: async () => { skipped = true; },
    },
    caches: { open: async (name) => getStore(name) },
    fetch: async (url, init) => {
      fetchCalls.push({ url, init });
      if (url === "/es/offline" || url === "/en/offline") {
        return new Response(fakeHtml, { status: 200, headers: { "content-type": "text/html" } });
      }
      if (String(url).startsWith("/_next/static/")) {
        return new Response("chunk", { status: 200 });
      }
      return new Response("", { status: 404 });
    },
    URL,
    Response,
  });

  let installPromise;
  handlers.install({ waitUntil: (p) => { installPromise = p; } });
  await installPromise;

  const pageStore = stores.get("strong-gym-v10-pages");
  const assetStore = stores.get("strong-gym-v10-assets");
  assert.ok(pageStore.has("/es/offline"));
  assert.ok(pageStore.has("/en/offline"));
  assert.ok(!assetStore.has("/es/offline"));
  assert.ok(assetStore.has("/_next/static/css/app-123.css"));
  assert.ok(assetStore.has("/_next/static/chunks/main-abc.js?v=1"));
  assert.ok(!assetStore.has("https://evil.example/_next/static/chunks/bad.js"));
  assert.ok(!assetStore.has("//evil.example/_next/static/chunks/proto.js"));
  assert.ok(!assetStore.has("/_next/static/chunks/../../secret.js"));
  assert.ok(!assetStore.has("/api/private.js"));
  const offlineCall = fetchCalls.find((c) => c.url === "/es/offline");
  assert.equal(offlineCall?.init?.credentials, "omit");
  assert.equal(skipped, true);
});
