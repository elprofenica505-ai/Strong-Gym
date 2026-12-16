import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isPublicSupabaseKey } from "./config-policy";
import { SUPABASE_URL, isSupabaseConfigured } from "./env";

/**
 * Cliente administrativo de Supabase (sólo servidor).
 *
 * Usa `SUPABASE_SERVICE_ROLE_KEY` (nunca `NEXT_PUBLIC_*`) para operaciones
 * privilegiadas puntuales como `auth.admin.inviteUserByEmail`.
 * Devuelve `null` si la clave falta, si el proyecto no está configurado o si
 * alguien colocó por error la clave pública `anon`/`publishable`.
 */
export function getSupabaseAdminClient(): SupabaseClient | null {
  if (!isSupabaseConfigured) return null;
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim();
  if (!serviceKey || isPublicSupabaseKey(serviceKey)) return null;

  return createClient(SUPABASE_URL, serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false,
    },
  });
}
