import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const source = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("manifest PWA incluye los recursos requeridos para instalar desde móvil y PC", () => {
  const manifest = source("src/app/manifest.ts");
  const worker = source("public/sw.js");

  assert.match(manifest, /start_url: "\/es"/);
  assert.match(manifest, /scope: "\/es"/);
  assert.match(manifest, /display: "standalone"/);
  assert.match(manifest, /192x192/);
  assert.match(manifest, /512x512/);
  assert.match(worker, /self\.addEventListener\("fetch"/);

  for (const path of [
    "public/sw.js",
    "public/icons/icon-192.png",
    "public/icons/icon-512.png",
    "public/icons/maskable-512.png",
    "public/icons/apple-touch-icon.png",
  ]) {
    assert.ok(existsSync(new URL(`../${path}`, import.meta.url)), `${path} debe existir`);
  }
});

test("el encabezado ofrece instalación y guía manual para Android, iOS, Mac y PC", () => {
  const header = source("src/components/layout/site-header.tsx");
  const install = source("src/components/layout/install-app-button.tsx");

  assert.match(header, /<InstallAppButton \/>/);
  assert.match(install, /beforeinstallprompt/);
  assert.match(install, /appinstalled/);
  for (const platform of ["Android y tablet", "iPhone y iPad", "PC (Windows o Linux)", "Mac"]) {
    assert.ok(install.includes(platform), `falta guía de ${platform}`);
  }
  assert.match(install, /Añadir a pantalla de inicio/);
  assert.match(install, /Install Strong Fitness Gym/);
});
