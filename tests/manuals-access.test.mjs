import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import {
  availableManualRoles,
  canReadManual,
  isManualRole,
} from "../src/lib/manuals/access.ts";
import { MANUAL_DECKS, PUBLISHED_MANUAL_ROLES } from "../src/lib/manuals/index.ts";

const SRC_ROOT = fileURLToPath(new URL("../src/", import.meta.url));
const dataUrl = (code) => `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`;

function ssrLoader(overrides = {}) {
  const modules = new Map();
  function load(filePath) {
    if (modules.has(filePath)) return modules.get(filePath);
    const compiled = ts.transpileModule(readFileSync(filePath, "utf8"), {
      fileName: filePath,
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX },
    }).outputText.replace(/from "([^"]+)"/g, (_, name) => {
      if (name in overrides) return `from ${JSON.stringify(dataUrl(overrides[name]))}`;
      if (name.startsWith("@/") || name.startsWith(".")) {
        const clean = name.replace(/\.(ts|tsx)$/, "");
        const base = name.startsWith("@/") ? resolve(SRC_ROOT, clean.slice(2)) : resolve(dirname(filePath), clean);
        const file = [base + ".ts", base + ".tsx", base + "/index.ts"].find(existsSync);
        if (!file) throw new Error(`No se pudo resolver ${name}`);
        return `from ${JSON.stringify(load(file))}`;
      }
      return `from ${JSON.stringify(import.meta.resolve(name.startsWith("next/") ? name + ".js" : name))}`;
    });
    const url = dataUrl(compiled);
    modules.set(filePath, url);
    return url;
  }
  return async (rel) => import(load(resolve(SRC_ROOT, rel)));
}

function pageOverrides(user) {
  const reactPath = import.meta.resolve("react");
  return {
    "next/navigation": `
      export function redirect(path) { throw new Error("REDIRECT:" + path); }
      export function notFound() { throw new Error("NOT_FOUND"); }
    `,
    "next/link": `
      import React from ${JSON.stringify(reactPath)};
      export default function Link({ href, children, ...props }) {
        return React.createElement("a", { href: String(href), ...props }, children);
      }
    `,
    "@/lib/supabase/env": `export const DEMO_MODE = false; export const isSupabaseConfigured = true;`,
    "@/lib/data/queries": `export const getCurrentUser = async () => (${JSON.stringify(user)});`,
  };
}

test("control de acceso a manuales cierra por defecto y exige MFA solo a admin", () => {
  assert.equal(canReadManual(null, "caja"), false);
  assert.equal(canReadManual(undefined, "cliente"), false);
  assert.equal(canReadManual({ role: "staff", mfa: "ok" }, "caja"), false);

  assert.equal(canReadManual({ role: "admin", mfa: "required" }, "administrador"), false);
  assert.equal(canReadManual({ role: "superadmin", mfa: "required" }, "administrador"), false);
  // Caja y entrenador no requieren MFA, pero quedan aislados estrictamente a su manual.
  assert.equal(canReadManual({ role: "cashier", mfa: "not_required" }, "caja"), true);
  assert.equal(canReadManual({ role: "cashier", mfa: "unavailable" }, "caja"), true);
  assert.equal(canReadManual({ role: "cashier", mfa: "not_required" }, "cliente"), false);
  assert.equal(canReadManual({ role: "cashier", mfa: "not_required" }, "administrador"), false);
  assert.equal(canReadManual({ role: "trainer", mfa: "not_required" }, "entrenador"), true);
  assert.equal(canReadManual({ role: "trainer", mfa: "unavailable" }, "entrenador"), true);
  assert.equal(canReadManual({ role: "trainer", mfa: "not_required" }, "caja"), false);

  assert.deepEqual(
    availableManualRoles({ role: "admin", mfa: "ok" }, PUBLISHED_MANUAL_ROLES),
    ["administrador", "caja", "entrenador", "cliente"],
  );
  assert.deepEqual(
    availableManualRoles({ role: "superadmin", mfa: "ok" }, PUBLISHED_MANUAL_ROLES),
    ["administrador", "caja", "entrenador", "cliente"],
  );

  // Cada rol no administrativo queda estrictamente limitado a su propio manual.
  assert.deepEqual(availableManualRoles({ role: "cashier", mfa: "ok" }, PUBLISHED_MANUAL_ROLES), ["caja"]);
  assert.equal(canReadManual({ role: "cashier", mfa: "ok" }, "cliente"), false);
  assert.equal(canReadManual({ role: "cashier", mfa: "ok" }, "entrenador"), false);
  assert.equal(canReadManual({ role: "cashier", mfa: "ok" }, "administrador"), false);

  assert.deepEqual(availableManualRoles({ role: "trainer", mfa: "ok" }, PUBLISHED_MANUAL_ROLES), ["entrenador"]);
  assert.equal(canReadManual({ role: "trainer", mfa: "ok" }, "caja"), false);
  assert.equal(canReadManual({ role: "trainer", mfa: "ok" }, "cliente"), false);
  assert.equal(canReadManual({ role: "trainer", mfa: "ok" }, "administrador"), false);

  assert.deepEqual(availableManualRoles({ role: "member", mfa: "unavailable" }, PUBLISHED_MANUAL_ROLES), ["cliente"]);
  assert.equal(canReadManual({ role: "member", mfa: "unavailable" }, "caja"), false);
  assert.equal(canReadManual({ role: "member", mfa: "unavailable" }, "entrenador"), false);
  assert.equal(canReadManual({ role: "member", mfa: "unavailable" }, "administrador"), false);

  assert.equal(canReadManual(null, "caja", true), true);
  assert.equal(isManualRole("administrador"), true);
  assert.equal(isManualRole("../etc/passwd"), false);
});

test("los 4 manuales tienen estructura válida, capturas existentes y archivo .pptx", () => {
  assert.deepEqual(PUBLISHED_MANUAL_ROLES, ["administrador", "caja", "entrenador", "cliente"]);
  const expectedCounts = { caja: 18, cliente: 12, entrenador: 8, administrador: 15 };

  const ids = new Set();
  for (const role of PUBLISHED_MANUAL_ROLES) {
    const deck = MANUAL_DECKS[role];
    assert.ok(deck, `manual ${role} debe existir`);
    assert.equal(deck.slides.length, expectedCounts[role], `diapositivas esperadas en ${role}`);
    const pptxPath = resolve("docs", deck.pptxFilename);
    assert.ok(existsSync(pptxPath), `falta ${pptxPath}`);
    assert.ok(statSync(pptxPath).size > 100_000, `${pptxPath} parece vacío o corrupto`);

    for (const slide of deck.slides) {
      assert.equal(ids.has(`${role}:${slide.id}`), false, `id duplicado: ${slide.id}`);
      ids.add(`${role}:${slide.id}`);
      if (slide.kind === "screen") {
        assert.ok(slide.image.startsWith(`/images/manual/${role}/`), `ruta inesperada: ${slide.image}`);
        const imgPath = resolve("public", slide.image.replace(/^\//, ""));
        assert.ok(existsSync(imgPath), `falta captura ${imgPath}`);
        assert.ok(statSync(imgPath).size > 5_000, `captura ${imgPath} demasiado pequeña`);
      }
    }
  }
});

test("aislamiento SSR: cada rol en /panel/ayuda y /mi-cuenta/ayuda ve únicamente lo que le corresponde", async () => {
  const mk = (role, mfa = "ok") => ({ id: "00000000-0000-4000-8000-000000000001", role, mfa, fullName: "Prueba" });

  // Cajero pidiendo ?seccion=cliente o ?seccion=administrador sigue viendo SOLO Caja (sin pestañas ni descarga ajena).
  const cashierPanel = (await ssrLoader(pageOverrides(mk("cashier")))("app/[locale]/panel/ayuda/page.tsx")).default;
  const cashierHtml = renderToStaticMarkup(await cashierPanel({
    params: Promise.resolve({ locale: "es" }),
    searchParams: Promise.resolve({ seccion: "cliente" }),
  }));
  assert.ok(cashierHtml.includes("/api/manuals/caja"));
  assert.ok(!cashierHtml.includes("/api/manuals/cliente"));
  assert.ok(!cashierHtml.includes("/api/manuals/entrenador"));
  assert.ok(!cashierHtml.includes("/api/manuals/administrador"));
  assert.ok(!cashierHtml.includes("Carga de datos"));

  // Cajero intentando abrir /mi-cuenta/ayuda es redirigido a /panel/ayuda.
  const cashierMemberHelp = (await ssrLoader(pageOverrides(mk("cashier")))("app/[locale]/mi-cuenta/ayuda/page.tsx")).default;
  await assert.rejects(
    cashierMemberHelp({ params: Promise.resolve({ locale: "es" }) }),
    /REDIRECT:\/es\/panel\/ayuda/,
  );

  // Entrenador pidiendo ?seccion=caja ve SOLO Entrenador y su enlace vuelve a Mis clientes.
  const trainerPanel = (await ssrLoader(pageOverrides(mk("trainer")))("app/[locale]/panel/ayuda/page.tsx")).default;
  const trainerHtml = renderToStaticMarkup(await trainerPanel({
    params: Promise.resolve({ locale: "es" }),
    searchParams: Promise.resolve({ seccion: "caja" }),
  }));
  assert.ok(trainerHtml.includes("/api/manuals/entrenador"));
  assert.ok(trainerHtml.includes('href="/es/panel/entrenador"'));
  assert.ok(!trainerHtml.includes("/api/manuals/caja"));
  assert.ok(!trainerHtml.includes("/api/manuals/cliente"));
  assert.ok(!trainerHtml.includes("Carga de datos"));

  // Admin abre por defecto Manual de administrador con pestañas para los demás roles y Carga de datos.
  const adminPanel = (await ssrLoader(pageOverrides(mk("admin")))("app/[locale]/panel/ayuda/page.tsx")).default;
  const adminHtml = renderToStaticMarkup(await adminPanel({
    params: Promise.resolve({ locale: "es" }),
    searchParams: Promise.resolve({}),
  }));
  assert.ok(adminHtml.includes("/api/manuals/administrador"));
  assert.ok(adminHtml.includes("?seccion=caja"));
  assert.ok(adminHtml.includes("?seccion=entrenador"));
  assert.ok(adminHtml.includes("?seccion=cliente"));
  assert.ok(adminHtml.includes("?seccion=carga-datos"));

  // Cliente en /panel/ayuda es redirigido a /mi-cuenta; en /mi-cuenta/ayuda ve SOLO Cliente.
  const memberPanel = (await ssrLoader(pageOverrides(mk("member", "unavailable")))("app/[locale]/panel/ayuda/page.tsx")).default;
  await assert.rejects(
    memberPanel({ params: Promise.resolve({ locale: "es" }), searchParams: Promise.resolve({}) }),
    /REDIRECT:\/es\/mi-cuenta/,
  );
  const memberHelp = (await ssrLoader(pageOverrides(mk("member", "unavailable")))("app/[locale]/mi-cuenta/ayuda/page.tsx")).default;
  const memberHtml = renderToStaticMarkup(await memberHelp({ params: Promise.resolve({ locale: "es" }) }));
  assert.ok(memberHtml.includes("/api/manuals/cliente"));
  assert.ok(!memberHtml.includes("/api/manuals/caja"));
  assert.ok(!memberHtml.includes("/api/manuals/administrador"));

  // Visitante anónimo en /mi-cuenta/ayuda o /panel/ayuda es redirigido a /ingresar.
  const anonHelp = (await ssrLoader(pageOverrides(null))("app/[locale]/mi-cuenta/ayuda/page.tsx")).default;
  await assert.rejects(anonHelp({ params: Promise.resolve({ locale: "es" }) }), /REDIRECT:\/es\/ingresar/);
});
