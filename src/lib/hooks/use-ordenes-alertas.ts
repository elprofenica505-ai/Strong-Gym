"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { playAlert } from "@/lib/sound";

/** Una orden nueva que llega al sistema (pendiente o por_verificar). */
export interface NuevaOrden {
  id: string;
  public_id: string;
  full_name: string;
  phone: string;
  total: number;
  currency: string;
  created_at: string;
  plan_name?: string | null;
}

/**
 * Alerta de ventas online: se suscribe a los INSERT en `embudo_orders`
 * (pendiente / por_verificar) por **Realtime**, y con **polling** como
 * respaldo (por si Realtime se cae o no está disponible). Al detectar una
 * orden nueva, reproduce el sonido de alerta y expone la orden en
 * `latest` para que el panel la muestre.
 *
 * - Realtime: channel único que escucha inserts con `status in
 *   (pendiente, por_verificar)`.
 * - Polling: cada `intervalMs` pregunta por órdenes nuevas desde `since`
 *   (timestamp de la última orden detectada) y desactiva la alerta si ya
 *   estaban cargadas.
 * - El sonido se reproduce una vez por orden nueva (deduplicado por id).
 *
 * Devuelve `{ latest, count, clear }`: `count` es el número acumulado de
 * órdenes nuevas detectadas en esta sesión (para el badge del nav).
 */
export function useOrdenesAlertas(opts?: { intervalMs?: number }) {
  const intervalMs = opts?.intervalMs ?? 20_000;
  // Canal único por instancia: Supabase retorna la misma canal si el nombre
  // ya existe, y agregar callbacks a una canal ya suscrito tira
  // "cannot add postgres_changes callbacks ... after subscribe()". Si varios
  // componentes del panel usan este hook, compartir nombre rompía el render.
  const channelName = `ordenes-alertas:${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const [latest, setLatest] = useState<NuevaOrden | null>(null);
  const [count, setCount] = useState(0);
  const seen = useRef<Set<string>>(new Set());
  const lastTs = useRef<string>("");
  // Evita tocar el sonido en la carga inicial (sólo en nuevas detectadas
  // después de montar, no en las que ya existían).
  const mounted = useRef(false);

  const register = useCallback((orden: NuevaOrden) => {
    if (seen.current.has(orden.id)) return;
    seen.current.add(orden.id);
    setLatest(orden);
    setCount((c) => c + 1);
    if (mounted.current) {
      // Defer un tick para que el AudioContext se remueva de un gesto
      // previo si lo hubiere (los navegadores bloquean audio sin gesto).
      window.setTimeout(() => playAlert(), 60);
    }
    if (orden.created_at && orden.created_at > lastTs.current) {
      lastTs.current = orden.created_at;
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    // Las alertas son accesorias: en instalaciones sin Supabase o con una
    // configuración que falla cerrada, no deben derribar toda la pantalla del
    // panel. Las operaciones reales siguen fallando cerradas en sus propias
    // rutas; aquí sencillamente no hay canal de alertas que iniciar.
    let supabase: ReturnType<typeof getSupabaseBrowserClient>;
    try {
      supabase = getSupabaseBrowserClient();
    } catch {
      return;
    }
    if (!supabase) return;

    let channel: ReturnType<typeof supabase.channel> | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let cancelled = false;

    // --- Realtime ---
    const statusFilter = "status=in.(pendiente,por_verificar)";
    channel = supabase
      .channel(channelName)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "embudo_orders",
          filter: statusFilter,
        },
        (payload) => {
          if (cancelled) return;
          const row = payload.new as Partial<NuevaOrden>;
          if (!row?.id) return;
          register({
            id: row.id,
            public_id: row.public_id ?? "",
            full_name: row.full_name ?? "",
            phone: row.phone ?? "",
            total: Number(row.total ?? 0),
            currency: row.currency ?? "NIO",
            created_at: row.created_at ?? new Date().toISOString(),
            plan_name: row.plan_name ?? null,
          });
        },
      )
      .subscribe();

    // --- Polling de respaldo ---
    const poll = async () => {
      if (cancelled) return;
      const { data, error } = await supabase
        .from("embudo_orders")
        .select(
          "id, public_id, full_name, phone, total, currency, created_at, plan_name",
        )
        .lte("created_at", new Date(Date.now() + 60_000).toISOString())
        .in("status", ["pendiente", "por_verificar"])
        .order("created_at", { ascending: false })
        .limit(10);
      if (cancelled) return;
      if (error) return;
      const rows = (data ?? []) as NuevaOrden[];
      // Sólo las que no habíamos visto (las nuevas desde el último poll).
      const fresh = rows.filter((r) => !seen.current.has(r.id));
      fresh.forEach((r) => register(r));
    };

    pollTimer = setInterval(() => void poll(), intervalMs);

    return () => {
      cancelled = true;
      if (pollTimer) clearInterval(pollTimer);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [intervalMs, register, channelName]);

  const clear = useCallback(() => {
    setLatest(null);
    setCount(0);
  }, []);

  return { latest, count, clear };
}
