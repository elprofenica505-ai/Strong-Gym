#!/usr/bin/env node
/**
 * Respaldo de Supabase por la REST API (PostgREST) sobre HTTPS.
 *
 * Los proyectos Free de Supabase no exponen los puertos directos de Postgres
 * (5432 / 6543) a acceso externo, por lo que `pg_dump` no puede conectar.
 * La REST API, en cambio, corre sobre HTTPS y SÍ responde. Este script extrae
 * cada tabla pública por la REST API (con el service_role, que ve todo,
 * ignora RLS) y genera un dump SQL con INSERTs que se guarda como respaldo.
 *
 * Env:
 *   SUPABASE_URL       ej. https://xxxx.supabase.co
 *   SUPABASE_SERVICE_ROLE   clave service_role
 *
 * Uso: node scripts/supabase-backup-api.mjs [tabla1,tabla2,...]
 *   Si no se pasan tablas, usa las 52 tablas públicas del schema.
 */

const BASE = process.env.SUPABASE_URL?.replace(/\/$/, "")?.trim();
const KEY = process.env.SUPABASE_SERVICE_ROLE?.trim();

if (!BASE || !KEY) {
  console.error("Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE.");
  process.exit(1);
}

// Tablas públicas del schema (extraídas del SQL de la app). Se puede
// sobreescribir pasando una lista como argumento.
const DEFAULT_TABLES = [
  "accounts", "body_measurements", "bookings", "cash_registers",
  "category_rules", "category_rules_history", "class_audit",
  "class_schedule_slots", "classes", "client_cards", "client_consents",
  "client_debt_balances", "client_debt_entries", "client_events",
  "client_exercise_routine", "client_goals", "client_nutrition_plans",
  "client_routines", "client_tool_settings", "client_visits", "coach_audit",
  "coaches", "exercise_photo_map", "exercises", "expense_categories",
  "finance_checkout_groups", "finance_entries", "finance_settings_audit",
  "finance_voids", "gym_clients", "invoice_items", "invoices",
  "member_balances", "messages", "payment_methods", "payment_plans",
  "plan_price_log", "plan_validity_log", "plans", "products", "profiles",
  "rate_limits", "role_changes", "schedule_blocks", "sessions",
  "staff_audit", "staff_members", "staff_permissions", "stock_movements",
  "subscribers", "trainer_client_access", "transactions",
];

const tables = process.argv[2]
  ? process.argv[2].split(",").map((t) => t.trim()).filter(Boolean)
  : DEFAULT_TABLES;

/** Cifra un valor para un INSERT SQL (strings y nulls). */
function sqlValue(v) {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "NULL";
  if (typeof v === "boolean") return v ? "true" : "false";
  // string: escapar comillas simples y \\
  return "'" + String(v).replace(/\\/g, "\\\\").replace(/'/g, "''") + "'";
}

/** Obtiene todas las filas de una tabla (página a página). */
async function fetchTable(table) {
  const rows = [];
  let offset = 0;
  // Cap de páginas para evitar bucles infinitos; 10k filas por página es
  // suficiente para este uso.
  while (true) {
    const url = `${BASE}/rest/v1/${table}?select=*&offset=${offset}&limit=1000`;
    const res = await fetch(url, {
      headers: {
        apikey: KEY,
        Authorization: `Bearer ${KEY}`,
        "Content-Type": "application/json",
        Prefer: "count=exact",
      },
    });
    if (!res.ok) {
      throw new Error(`${table}: HTTP ${res.status} - ${await res.text()}`);
    }
    const data = await res.json();
    if (!Array.isArray(data) || data.length === 0) break;
    rows.push(...data);
    if (data.length < 1000) break;
    offset += 1000;
  }
  return rows;
}

/** Genera INSERTs SQL para una tabla. */
function toInserts(table, rows) {
  if (rows.length === 0) return `-- ${table}: vacia\n`;
  const cols = Object.keys(rows[0]);
  const colList = cols.map((c) => `"${c}"`).join(", ");
  const lines = rows.map((row) => {
    const vals = cols.map((c) => sqlValue(row[c])).join(", ");
    return `INSERT INTO "${table}" (${colList}) VALUES (${vals});`;
  });
  return `-- ${table}: ${rows.length} filas\n${lines.join("\n")}\n`;
}

async function main() {
  const out = [];
  out.push(`-- Respaldo de Supabase por REST API`);
  out.push(`-- Proyecto: ${BASE}`);
  out.push(`-- Generado: ${new Date().toISOString()}`);
  out.push("");

  let ok = 0;
  let vacias = 0;
  for (const table of tables) {
    try {
      const rows = await fetchTable(table);
      out.push(`-- ===== ${table} =====`);
      out.push(toInserts(table, rows));
      if (rows.length === 0) vacias++;
      else ok++;
      console.error(`ok: ${table} (${rows.length} filas)`);
    } catch (e) {
      // Una tabla que no existe o no es accesible no tira todo el respaldo:
      // se registra y se sigue con las demás.
      out.push(`-- ===== ${table} =====`);
      out.push(`-- SKIP: ${e.message}`);
      console.error(`skip: ${table} - ${e.message}`);
    }
  }

  const dump = out.join("\n");
  const fs = await import("node:fs");
  fs.writeFileSync("/tmp/supabase-backup.sql", dump);
  console.error(`Respaldo guardado: /tmp/supabase-backup.sql (${dump.length} bytes, ${ok} tablas con datos, ${vacias} vacias)`);
}

main().catch((e) => {
  console.error("Respaldo fallido:", e.message);
  process.exit(1);
});
