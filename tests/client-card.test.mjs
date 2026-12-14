import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = (path) =>
  readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("el carnet de socio es vertical y conserva el QR, la foto y sus exportaciones", () => {
  const card = source("src/components/crm/client-card.tsx");
  const styles = source("src/app/globals.css");

  assert.match(styles, /aspect-ratio: 0\.64/);
  assert.match(card, /QRCodeSVG[\s\S]*?cardPayload\(token\)/);
  assert.match(card, /size=\{160\}[\s\S]*?marginSize=\{4\}/);
  assert.match(styles, /\.strong-card-qr-wrap[\s\S]*width: 27mm !important/);
  assert.match(card, /Descargar foto/);
  assert.match(card, /Descargar PDF/);
  assert.match(card, /Imprimir \/ guardar PDF/);
  assert.match(card, /orientation: "portrait"/);
});

test("la foto opcional se comprime a 80 KB o menos y queda local, sin subir a Supabase", () => {
  const card = source("src/components/crm/client-card.tsx");
  const pass = source("src/components/crm/client-pass.tsx");

  assert.match(card, /MAX_MEMBER_PHOTO_BYTES = 80 \* 1024/);
  assert.match(card, /canvas\.toBlob\(resolve, "image\/jpeg", quality\)/);
  assert.match(card, /localStorage\.setItem\(photoStorageKey, compressed\.dataUrl\)/);
  assert.match(card, /no se sube a Supabase/);
  assert.match(pass, /<ClientCard \{\.\.\.pass\} allowPhoto \/>/);
  assert.doesNotMatch(card, /fetch\(/);
});
