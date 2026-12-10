import "server-only";

import { getSupabaseServerClient } from "@/lib/supabase/server";
import { DEMO_MODE, CONFIGURATION_UNAVAILABLE } from "@/lib/supabase/env";

/**
 * Producto que se muestra en la tienda pública.
 * `price` y `disponible` vienen de la base (RPC `tienda_catalogo`); el
 * navegador nunca decide precio ni stock.
 */
export interface TiendaProducto {
  id: string;
  name: string;
  category: string;
  price: number;
  image?: string;
  disponible: boolean;
}

/** Catálogo de ejemplo para el modo demo de sólo lectura. */
const DEMO_PRODUCTOS: TiendaProducto[] = [
  { id: "demo-1", name: "Proteína de suero 1 kg", category: "Suplementos", price: 1890, disponible: true },
  { id: "demo-2", name: "Creatina monohidrato", category: "Suplementos", price: 1250, disponible: true },
  { id: "demo-3", name: "Camiseta técnica", category: "Ropa", price: 650, disponible: true },
  { id: "demo-4", name: "Botella de agua 1 L", category: "Accesorios", price: 320, disponible: true },
];

/**
 * Método de pago disponible para el checkout público (SINPE/transferencia).
 * El id es el que acepta `embudo_crear_orden`; el nombre es lo que muestra
 * el cliente. El navegador no decide métodos: viene de la base.
 */
export interface MetodoPago {
  id: string;
  name: string;
}

/** Métodos de ejemplo para el modo demo de sólo lectura. */
const DEMO_METODOS: MetodoPago[] = [{ id: "pm_sinpe", name: "SINPE Transferencia" }];

/**
 * Métodos de pago activos para el checkout. Llama a la RPC
 * `tienda_metodos_pago` (security definer). En demo o sin configuración
 * devuelve un método de ejemplo.
 */
export async function getTiendaMetodosPago(): Promise<MetodoPago[]> {
  if (CONFIGURATION_UNAVAILABLE || DEMO_MODE) return DEMO_METODOS;

  try {
    const client = await getSupabaseServerClient();
    if (!client) return DEMO_METODOS;

    const { data, error } = await client.rpc("tienda_metodos_pago");
    if (error || !Array.isArray(data)) return DEMO_METODOS;

    return data
      .map((row) => {
        const id = row?.id;
        if (typeof id !== "string" || !id) return null;
        return { id, name: String(row?.name ?? id) } as MetodoPago;
      })
      .filter((m): m is MetodoPago => m !== null);
  } catch {
    return DEMO_METODOS;
  }
}

/**
 * Catálogo público de productos activos con precio y disponibilidad.
 * Llama a la RPC `tienda_catalogo` (security definer). En modo demo o sin
 * configuración devuelve el catálogo de ejemplo de sólo lectura.
 */
export async function getTiendaCatalogo(): Promise<TiendaProducto[]> {
  if (CONFIGURATION_UNAVAILABLE || DEMO_MODE) return DEMO_PRODUCTOS;

  try {
    const client = await getSupabaseServerClient();
    if (!client) return DEMO_PRODUCTOS;

    const { data, error } = await client.rpc("tienda_catalogo");
    if (error || !Array.isArray(data)) return DEMO_PRODUCTOS;

    return data
      .map((row) => {
        const id = row?.id;
        if (typeof id !== "string" || !id) return null;
        const price = Number(row?.price);
        if (!Number.isFinite(price) || price < 0) return null;
        return {
          id,
          name: String(row?.name ?? ""),
          category: String(row?.category ?? ""),
          price,
          image: typeof row?.image_data === "string" && row.image_data ? row.image_data : undefined,
          disponible: Boolean(row?.disponible),
        } as TiendaProducto;
      })
      .filter((p): p is TiendaProducto => p !== null);
  } catch {
    // Sin conexión o RPC no aplicada aún: no romper la tienda, degradar a demo.
    return DEMO_PRODUCTOS;
  }
}
