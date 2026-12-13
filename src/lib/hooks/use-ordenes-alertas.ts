"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { playAlert } from "@/lib/sound";

/** Una orden nueva que llega al sistema (pendiente o por_verificar). */
// Varios componentes pueden montar el hook a la vez (badge, caja y ventas).
// Comparten el sonido para no reproducirlo varias veces por la misma orden.
const soundedOrderIds = new Set<string>();

export interface NuevaOrden {
  id: string;
  public_id: string;
  full_name: string;
  phone: string;
  total: number;
  currency: string;
  created_at: string;
  status?: string;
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
    if (mounted.current && !soundedOrderIds.has(orden.id)) {
      soundedOrderIds.add(orden.id);
      // Evita que la memoria crezca sin límite durante una sesión larga.
      if (soundedOrderIds.size > 1_000) {
        soundedOrderIds.delete(soundedOrderIds.values().next().value!);
      }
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
    let initialPollDone = false;
    const startedAt = Date.now();

    // --- Realtime ---
    // No usar un filtro `in.(...)` del lado de Realtime: según la versión del
    // servidor puede rechazarse y dejar sólo el polling. Filtramos el estado
    // aquí, con el payload ya recibido.
    channel = supabase
      .channel(channelName)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "embudo_orders",
        },
        (payload) => {
          if (cancelled) return;
          const row = payload.new as Partial<NuevaOrden>;
          if (
            !row?.id ||
            (row.status !== "pendiente" && row.status !== "por_verificar")
          ) return;
          register({
            id: row.id,
            public_id: row.public_id ?? "",
            full_name: row.full_name ?? "",
            phone: row.phone ?? "",
            total: Number(row.total ?? 0),
            currency: row.currency ?? "NIO",
            created_at: row.created_at ?? new Date().toISOString(),
            status: row.status,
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
          "id, public_id, full_name, phone, total, currency, created_at, status, plan_name",
        )
        .lte("created_at", new Date(Date.now() + 60_000).toISOString())
        .in("status", ["pendiente", "por_verificar"])
        .order("created_at", { ascending: false })
        .limit(50);
      if (cancelled) return;
      if (error) return;
      const rows = (data ?? []) as NuevaOrden[];

      if (!initialPollDone) {
        // La primera lectura arma una línea base: órdenes pendientes desde
        // antes de abrir el panel no son alertas nuevas ni hacen sonar el
        // dispositivo. Si una inserción ocurrió después de montar, sí cuenta.
        for (const row of rows) {
          const createdAt = Date.parse(row.created_at);
          if (Number.isFinite(createdAt) && createdAt <= startedAt) {
            seen.current.add(row.id);
            if (row.created_at > lastTs.current) lastTs.current = row.created_at;
          } else {
            register(row);
          }
        }
        initialPollDone = true;
        return;
      }

      // El polling también detecta órdenes recientes si Realtime se interrumpe.
      rows
        .filter((row) => !seen.current.has(row.id))
        .forEach((row) => register(row));
    };

    // Consultar al montar, no esperar al primer intervalo para rescatar una
    // inserción que pudo ocurrir antes de que Realtime terminara de conectar.
    void poll();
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
