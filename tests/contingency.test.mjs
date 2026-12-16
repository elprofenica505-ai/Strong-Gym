import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_CONTINGENCY_ENTRIES,
  contingencyToCsv,
  createContingencyEntry,
  formatManaguaTime,
  parseAmountNio,
  parseContingencyEntries,
  saveContingencyEntries,
  summarizeContingency,
} from "../src/lib/contingency.ts";

test("createContingencyEntry valida nombre, redondea C$ y formatea hora de Managua", () => {
  const fixed = new Date("2026-12-15T20:15:00.000Z"); // 14:15 en Managua (UTC-6)
  assert.equal(formatManaguaTime(fixed), "14:15");

  const badName = createContingencyEntry({ clientName: " ", kind: "entrada" }, fixed);
  assert.deepEqual(badName, { ok: false, error: "name" });

  const badAmount = createContingencyEntry(
    { clientName: "Ana Ruiz", kind: "plan", amountNio: -50 },
    fixed,
  );
  assert.deepEqual(badAmount, { ok: false, error: "amount" });

  const created = createContingencyEntry(
    {
      clientName: "  María López\u0007 ",
      kind: "plan",
      detail: "Mensualidad",
      amountNio: "1250,555",
      note: "Efectivo",
    },
    fixed,
  );
  assert.equal(created.ok, true);
  if (!created.ok) return;
  assert.equal(created.entry.clientName, "María López");
  assert.equal(created.entry.amountNio, 1250.56);
  assert.equal(created.entry.time, "14:15");
  assert.equal(created.entry.reconciled, false);
});

test("parseAmountNio acepta vacío como 0 y rechaza negativos, NaN o montos excesivos", () => {
  assert.equal(parseAmountNio(""), 0);
  assert.equal(parseAmountNio(undefined), 0);
  assert.equal(parseAmountNio("60.5"), 60.5);
  assert.equal(parseAmountNio(-1), null);
  assert.equal(parseAmountNio("abc"), null);
  assert.equal(parseAmountNio(2_000_000), null);
});

test("parseContingencyEntries ignora JSON corrupto, filas inválidas, duplicados y respeta tope", () => {
  assert.deepEqual(parseContingencyEntries(null), []);
  assert.deepEqual(parseContingencyEntries("{mal"), []);
  assert.deepEqual(parseContingencyEntries('"texto"'), []);

  const mixed = [
    {
      id: "1",
      time: "08:30",
      createdAt: "2026-12-15T14:30:00.000Z",
      clientName: "Carlos",
      kind: "producto",
      detail: "Agua",
      amountNio: 35,
      note: "",
      reconciled: false,
    },
    { id: "1", clientName: "Duplicado", kind: "entrada", amountNio: 0 },
    { id: "2", clientName: "", kind: "entrada", amountNio: 0 },
    { id: "3", clientName: "Negativo", kind: "plan", amountNio: -10 },
    {
      id: "4",
      time: "no-hora",
      createdAt: "fecha-mala",
      clientName: "Luisa",
      kind: "desconocido",
      amountNio: 100,
      reconciled: true,
    },
  ];
  const parsed = parseContingencyEntries(JSON.stringify(mixed));
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].clientName, "Carlos");
  assert.equal(parsed[1].time, "--:--");
  assert.equal(parsed[1].kind, "otro");
  assert.equal(parsed[1].reconciled, true);

  const huge = Array.from({ length: MAX_CONTINGENCY_ENTRIES + 25 }, (_, i) => ({
    id: `id-${i}`,
    time: "09:00",
    createdAt: "2026-12-15T15:00:00.000Z",
    clientName: `Persona ${i}`,
    kind: "entrada",
    amountNio: 0,
    reconciled: false,
  }));
  assert.equal(parseContingencyEntries(JSON.stringify(huge)).length, MAX_CONTINGENCY_ENTRIES);
});

test("summarizeContingency calcula pendientes y totales en C$ con precisión", () => {
  const summary = summarizeContingency([
    {
      id: "a",
      time: "08:00",
      createdAt: "2026-12-15T14:00:00.000Z",
      clientName: "Uno",
      kind: "plan",
      detail: "",
      amountNio: 0.1,
      note: "",
      reconciled: false,
    },
    {
      id: "b",
      time: "08:05",
      createdAt: "2026-12-15T14:05:00.000Z",
      clientName: "Dos",
      kind: "producto",
      detail: "",
      amountNio: 0.2,
      note: "",
      reconciled: false,
    },
    {
      id: "c",
      time: "08:10",
      createdAt: "2026-12-15T14:10:00.000Z",
      clientName: "Tres",
      kind: "entrada",
      detail: "",
      amountNio: 60,
      note: "",
      reconciled: true,
    },
  ]);
  assert.deepEqual(summary, {
    total: 3,
    pending: 2,
    reconciled: 1,
    totalNio: 60.3,
    pendingNio: 0.3,
  });
});

test("contingencyToCsv incluye BOM, escapa comas/comillas y neutraliza fórmulas", () => {
  const csv = contingencyToCsv(
    [
      {
        id: "1",
        time: "10:00",
        createdAt: "2026-12-15T16:00:00.000Z",
        clientName: '=HYPERLINK("http://evil","x")',
        kind: "otro",
        detail: "Pago, parcial",
        amountNio: 500,
        note: '+CMD',
        reconciled: false,
      },
    ],
    "es",
  );
  assert.ok(csv.startsWith("\uFEFFHora,Cliente,Tipo,Detalle,Monto (C$),Nota,Pasado al sistema\r\n"));
  assert.ok(csv.includes('"\'=HYPERLINK(""http://evil"",""x"")"'));
  assert.ok(csv.includes('"Pago, parcial"'));
  assert.ok(csv.includes("'+CMD"));
  assert.ok(csv.includes(",500.00,"));
});

test("saveContingencyEntries devuelve false si el almacenamiento falla (cuota/privado)", () => {
  const ok = saveContingencyEntries([], { setItem: () => {} });
  assert.equal(ok, true);

  const fail = saveContingencyEntries([], {
    setItem: () => {
      throw new Error("QuotaExceededError");
    },
  });
  assert.equal(fail, false);
});
