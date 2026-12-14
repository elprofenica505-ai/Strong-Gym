import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { createLoader } from "./helpers/react-loader.mjs";

const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "https://strong.test",
});
for (const key of ["window", "document", "navigator", "HTMLElement", "Node"])
  Object.defineProperty(globalThis, key, {
    value: dom.window[key],
    configurable: true,
    writable: true,
  });
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.self = dom.window;
const { renderHook, act, cleanup } = await import("@testing-library/react");
const load = createLoader({
  "@/lib/supabase/client":
    "export const getSupabaseBrowserClient = () => globalThis.__alertSupabase;",
  "@/lib/sound": "export const playAlert = () => { globalThis.__alertSounds++; };",
});
const { useOrdenesAlertas } = await load("lib/hooks/use-ordenes-alertas.ts");

const oldOrder = {
  id: "old-order",
  public_id: "OLD",
  full_name: "Orden anterior",
  phone: "",
  total: 500,
  currency: "NIO",
  status: "pendiente",
  created_at: new Date(Date.now() - 60_000).toISOString(),
};

function mockSupabase(rows = [oldOrder]) {
  let realtimeHandler;
  const supabase = {
    channel() {
      return {
        on(_type, _config, handler) {
          realtimeHandler = handler;
          return this;
        },
        subscribe() {
          return this;
        },
      };
    },
    from() {
      const query = {
        select() { return query; },
        lte() { return query; },
        in() { return query; },
        order() { return query; },
        limit() { return Promise.resolve({ data: rows, error: null }); },
      };
      return query;
    },
    removeChannel() {},
  };
  globalThis.__alertSupabase = supabase;
  globalThis.__alertSounds = 0;
  return (row) => realtimeHandler?.({ new: row });
}

afterEach(() => {
  cleanup();
  delete globalThis.__alertSupabase;
  delete globalThis.__alertSounds;
});

test("las órdenes pendientes anteriores al panel no generan alerta ni sonido", async () => {
  mockSupabase();
  const { result } = renderHook(() => useOrdenesAlertas({ intervalMs: 60_000 }));
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  assert.equal(result.current.count, 0);
  assert.equal(result.current.latest, null);
  assert.equal(globalThis.__alertSounds, 0);
});

test("Realtime alerta una sola vez por orden nueva y omite estados no pendientes", async () => {
  const emit = mockSupabase([]);
  const { result } = renderHook(() => useOrdenesAlertas({ intervalMs: 60_000 }));
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });

  await act(async () => {
    emit({ id: "paid", status: "pagada", created_at: new Date().toISOString() });
  });
  assert.equal(result.current.count, 0);

  const newOrder = {
    id: "new-order",
    public_id: "NEW",
    full_name: "Socio nuevo",
    phone: "8888-0000",
    total: 750,
    currency: "NIO",
    status: "pendiente",
    created_at: new Date().toISOString(),
  };
  await act(async () => {
    emit(newOrder);
    emit(newOrder);
  });
  assert.equal(result.current.count, 1);
  assert.equal(result.current.latest.id, "new-order");
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 80)); });
  assert.equal(globalThis.__alertSounds, 1);
});
