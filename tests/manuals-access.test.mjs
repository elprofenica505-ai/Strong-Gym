import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, statSync } from "node:fs";
import { resolve } from "node:path";
import {
  availableManualRoles,
  canReadManual,
  isManualRole,
} from "../src/lib/manuals/access.ts";
import { CAJA_MANUAL } from "../src/lib/manuals/caja.ts";
import { MANUAL_DECKS, PUBLISHED_MANUAL_ROLES } from "../src/lib/manuals/index.ts";

test("control de acceso a manuales cierra por defecto y exige MFA al personal", () => {
  assert.equal(canReadManual(null, "caja"), false);
  assert.equal(canReadManual(undefined, "cliente"), false);
  assert.equal(canReadManual({ role: "staff", mfa: "ok" }, "caja"), false);

  // Sin MFA verificado, el personal no puede leer manuales operativos.
  assert.equal(canReadManual({ role: "admin", mfa: "required" }, "caja"), false);
  assert.equal(canReadManual({ role: "cashier", mfa: "required" }, "caja"), false);
  assert.equal(canReadManual({ role: "trainer", mfa: "unavailable" }, "entrenador"), false);

  // Admin y superadmin con MFA ven todos los roles.
  assert.deepEqual(
    availableManualRoles({ role: "admin", mfa: "ok" }),
    ["caja", "cliente", "entrenador", "administrador"],
  );
  assert.deepEqual(
    availableManualRoles({ role: "superadmin", mfa: "ok" }),
    ["caja", "cliente", "entrenador", "administrador"],
  );

  // Cada rol operativo queda restringido a su propio manual.
  assert.deepEqual(availableManualRoles({ role: "cashier", mfa: "ok" }), ["caja"]);
  assert.equal(canReadManual({ role: "cashier", mfa: "ok" }, "administrador"), false);
  assert.equal(canReadManual({ role: "cashier", mfa: "ok" }, "entrenador"), false);

  assert.deepEqual(availableManualRoles({ role: "trainer", mfa: "ok" }), ["entrenador"]);
  assert.equal(canReadManual({ role: "trainer", mfa: "ok" }, "caja"), false);

  assert.deepEqual(availableManualRoles({ role: "member", mfa: "unavailable" }), ["cliente"]);
  assert.equal(canReadManual({ role: "member", mfa: "unavailable" }, "caja"), false);

  // Modo demo permite revisar manuales publicados.
  assert.equal(canReadManual(null, "caja", true), true);
  assert.equal(isManualRole("caja"), true);
  assert.equal(isManualRole("../etc/passwd"), false);
});

test("cada manual publicado tiene estructura válida, capturas existentes y archivo .pptx", () => {
  assert.ok(PUBLISHED_MANUAL_ROLES.includes("caja"));
  assert.equal(CAJA_MANUAL.slides.length, 18);

  const ids = new Set();
  for (const role of PUBLISHED_MANUAL_ROLES) {
    const deck = MANUAL_DECKS[role];
    assert.ok(deck, `manual ${role} debe existir`);
    const pptxPath = resolve("docs", deck.pptxFilename);
    assert.ok(existsSync(pptxPath), `falta ${pptxPath}`);
    assert.ok(statSync(pptxPath).size > 100_000, `${pptxPath} parece vacío o corrupto`);

    for (const slide of deck.slides) {
      assert.equal(ids.has(`${role}:${slide.id}`), false, `id duplicado: ${slide.id}`);
      ids.add(`${role}:${slide.id}`);
      if (slide.kind === "screen") {
        assert.ok(slide.image.startsWith("/images/manual/"), `ruta inesperada: ${slide.image}`);
        const imgPath = resolve("public", slide.image.replace(/^\//, ""));
        assert.ok(existsSync(imgPath), `falta captura ${imgPath}`);
        assert.ok(statSync(imgPath).size > 5_000, `captura ${imgPath} demasiado pequeña`);
      }
    }
  }
});
