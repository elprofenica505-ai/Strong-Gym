/**
 * Respaldo completo por REST API (PostgREST) de Supabase.
 *
 * Los proyectos Free de Supabase no exponen acceso directo a Postgres (5432)
 * desde fuera ni incluyen backups automáticos. Este script consulta la API
 * REST por HTTPS usando `SUPABASE_SERVICE_ROLE` (ignora RLS) y genera un dump
 * SQL con INSERTs en `/tmp/supabase-backup.sql` (permisos 0600).
 *
 * Qué hace:
 *  1. Descubre automáticamente todas las tablas base de `public` leyendo el
 *     esquema OpenAPI de `/rest/v1/` (excluye vistas). Si OpenAPI no responde,
 *     usa la lista completa de respaldo (FALLBACK_TABLES).
 *  2. Lee el tipo de cada columna (OpenAPI) para serializar correctamente
 *     arreglos PostgreSQL (`text[]`, `uuid[]`, etc.) y JSON/JSONB (sin el bug
 *     de `'[object Object]'`).
 *  3. Emite `SET standard_conforming_strings = on;` y escapa comillas simples.
 *  4. Falla con código de salida 1 si alguna tabla existente falla al leerse,
 *     para evitar respaldos silenciosamente incompletos.
 *
 * IMPORTANTE — LIMITACIÓN DE POSTGREST:
 *  `auth.users` (contraseñas, identidades y factores MFA/TOTP) vive en el
 *  esquema `auth`, que PostgREST no expone. Para respaldar también `auth`,
 *  exporte desde Supabase Pro o mediante `pg_dump` / Supabase CLI.
 *
 * Variables de entorno requeridas (nunca en el código):
 *  - SUPABASE_URL
 *  - SUPABASE_SERVICE_ROLE
 * Opcional:
 *  - BACKUP_OUTPUT_FILE (default: /tmp/supabase-backup.sql)
 */

import { chmodSync, createWriteStream } from "node:fs";
import { once } from "node:events";
import { pathToFileURL } from "node:url";

const SUPABASE_URL = (process.env.SUPABASE_URL ?? "").replace(/\/+$/, "");
const SERVICE_ROLE = (process.env.SUPABASE_SERVICE_ROLE ?? "").trim();
const OUT_FILE = process.env.BACKUP_OUTPUT_FILE || "/tmp/supabase-backup.sql";
const PAGE_SIZE = 1000;
const REQUEST_TIMEOUT_MS = 30_000;

const HEADERS = {
  apikey: SERVICE_ROLE,
  Authorization: `Bearer ${SERVICE_ROLE}`,
  Accept: "application/json",
};

/** Vistas en `public` que no deben volcarse como INSERTs. */
const KNOWN_VIEWS = new Set([
  "coaches_public",
  "session_occupancy",
  "v_account_balances",
  "v_expenses_by_category",
  "v_members_with_debt",
  "v_monthly_summary",
  "v_top_members",
]);

/** Lista completa de respaldo si el esquema OpenAPI no está disponible. */
const FALLBACK_TABLES = [
  "app_settings",
  "arm_channels",
  "arm_knowledge",
  "arm_messages",
  "arm_settings",
  "arm_threads",
  "bank_accounts",
  "body_measurements",
  "bookings",
  "cash_sessions",
  "category_rules",
  "category_rules_history",
  "class_audit",
  "class_schedule_slots",
  "classes",
  "client_cards",
  "client_consents",
  "client_debt_balances",
  "client_debt_entries",
  "client_events",
  "client_exercise_routine",
  "client_goals",
  "client_nutrition_plans",
  "client_personal_training",
  "client_routines",
  "client_tool_settings",
  "client_visits",
  "coach_audit",
  "coaches",
  "embudo_config",
  "embudo_leads",
  "embudo_orders",
  "exercise_photo_map",
  "exercises",
  "expense_categories",
  "finance_checkout_groups",
  "finance_entries",
  "finance_settings_audit",
  "finance_voids",
  "gym_clients",
  "internal_reports",
  "member_balances",
  "messages",
  "payment_methods",
  "payment_plans",
  "plan_price_log",
  "plan_validity_log",
  "plans",
  "products",
  "profiles",
  "rate_limits",
  "role_changes",
  "schedule_blocks",
  "sessions",
  "staff_audit",
  "staff_members",
  "staff_permissions",
  "stock_movements",
  "subscribers",
  "trainer_client_access",
  "trainer_work_shifts",
  "transactions",
];

function isViewName(name) {
  return KNOWN_VIEWS.has(name) || name.startsWith("v_");
}

function quoteIdent(ident) {
  return `"${String(ident).replace(/"/g, '""')}"`;
}

function quoteSqlString(str) {
  // Con standard_conforming_strings = on, las barras invertidas son literales.
  // Reemplazamos NUL (\u0000) porque PostgreSQL text no los admite.
  const clean = String(str).replace(/\u0000/g, "");
  return `'${clean.replace(/'/g, "''")}'`;
}

/**
 * Serializa un arreglo JS como literal de arreglo PostgreSQL (`{"a","b"}`),
 * válido para `text[]`, `uuid[]`, `integer[]`, etc.
 */
function toPgArrayLiteral(arr) {
  const parts = arr.map((item) => {
    if (item === null || item === undefined) return "NULL";
    if (typeof item === "boolean") return item ? "true" : "false";
    if (typeof item === "number") return Number.isFinite(item) ? String(item) : "NULL";
    const s = typeof item === "object" ? JSON.stringify(item) : String(item);
    return `"${s.replace(/\u0000/g, "").replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
  });
  return `{${parts.join(",")}}`;
}

/**
 * Convierte un valor JS recibido de PostgREST en un literal SQL seguro.
 * `colMeta` proviene de OpenAPI (`{ type, format }`).
 */
export function sqlValue(value, colMeta) {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "NULL";
  }
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Date) return quoteSqlString(value.toISOString());

  if (Array.isArray(value)) {
    const isPgArray =
      colMeta?.type === "array" ||
      (typeof colMeta?.format === "string" && colMeta.format.endsWith("[]"));
    const isJson = colMeta?.format === "json" || colMeta?.format === "jsonb";
    if (isPgArray && !isJson) {
      return quoteSqlString(toPgArrayLiteral(value));
    }
    return quoteSqlString(JSON.stringify(value));
  }

  if (typeof value === "object") {
    return quoteSqlString(JSON.stringify(value));
  }

  return quoteSqlString(value);
}

async function fetchJson(url, extraHeaders = {}) {
  const res = await fetch(url, {
    headers: { ...HEADERS, ...extraHeaders },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  return res;
}

/**
 * Descubre tablas y metadatos de columnas vía OpenAPI de PostgREST.
 */
async function discoverSchema() {
  try {
    const res = await fetchJson(`${SUPABASE_URL}/rest/v1/`, {
      Accept: "application/openapi+json",
    });
    if (!res.ok) {
      console.warn(`⚠ OpenAPI devolvió HTTP ${res.status}; usando lista de respaldo.`);
      return { tables: FALLBACK_TABLES, columnsByTable: new Map(), fromOpenApi: false };
    }
    const spec = await res.json();
    const definitions = spec?.definitions ?? {};
    const paths = spec?.paths ?? {};
    const columnsByTable = new Map();
    const discovered = new Set();

    for (const rawPath of Object.keys(paths)) {
      if (!rawPath.startsWith("/") || rawPath === "/" || rawPath.startsWith("/rpc/")) continue;
      const name = rawPath.slice(1);
      if (!name || name.includes("/") || isViewName(name)) continue;
      const ops = paths[rawPath] ?? {};
      // PostgREST sólo expone `get` en tablas/vistas; las tablas base editables suelen tener post/patch/delete.
      if (!ops.get) continue;
      discovered.add(name);
    }

    for (const [name, def] of Object.entries(definitions)) {
      if (isViewName(name)) continue;
      const props = def?.properties ?? {};
      const colMap = new Map();
      for (const [col, meta] of Object.entries(props)) {
        colMap.set(col, { type: meta?.type, format: meta?.format });
      }
      columnsByTable.set(name, colMap);
    }

    const tables = Array.from(discovered).sort();
    if (tables.length === 0) {
      console.warn("⚠ OpenAPI no devolvió tablas; usando lista de respaldo.");
      return { tables: FALLBACK_TABLES, columnsByTable, fromOpenApi: false };
    }
    return { tables, columnsByTable, fromOpenApi: true };
  } catch (err) {
    console.warn(`⚠ No se pudo leer OpenAPI (${err.message}); usando lista de respaldo.`);
    return { tables: FALLBACK_TABLES, columnsByTable: new Map(), fromOpenApi: false };
  }
}

async function writeLine(stream, line) {
  if (!stream.write(`${line}\n`)) {
    await once(stream, "drain");
  }
}

async function dumpTable(stream, table, colMap, allowMissing) {
  let offset = 0;
  let totalRows = 0;
  let wroteHeader = false;

  while (true) {
    const end = offset + PAGE_SIZE - 1;
    const res = await fetchJson(
      `${SUPABASE_URL}/rest/v1/${encodeURIComponent(table)}?select=*`,
      {
        Range: `${offset}-${end}`,
        "Range-Unit": "items",
        Prefer: "count=exact",
      },
    );

    if (res.status === 404 && allowMissing) {
      return { status: "missing", rows: 0 };
    }
    if (res.status === 416) {
      // Rango fuera de límite: tabla vacía o fin exacto de paginación.
      break;
    }
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      if (allowMissing && body.includes("PGRST205")) {
        return { status: "missing", rows: 0 };
      }
      throw new Error(`HTTP ${res.status}${body ? `: ${body.slice(0, 180)}` : ""}`);
    }

    const rows = await res.json();
    if (!Array.isArray(rows) || rows.length === 0) break;

    if (!wroteHeader) {
      await writeLine(stream, `\n-- Tabla: public.${table}`);
      wroteHeader = true;
    }

    for (const row of rows) {
      const cols = Object.keys(row);
      const colList = cols.map(quoteIdent).join(", ");
      const valList = cols
        .map((c) => sqlValue(row[c], colMap?.get(c)))
        .join(", ");
      await writeLine(
        stream,
        `INSERT INTO public.${quoteIdent(table)} (${colList}) VALUES (${valList}) ON CONFLICT DO NOTHING;`,
      );
    }

    totalRows += rows.length;
    if (rows.length < PAGE_SIZE) break;
    offset += PAGE_SIZE;
  }

  return { status: "ok", rows: totalRows };
}

async function main() {
  if (!SUPABASE_URL || !SERVICE_ROLE) {
    console.error("✗ Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE.");
    process.exit(1);
  }
  const { tables, columnsByTable, fromOpenApi } = await discoverSchema();
  const stream = createWriteStream(OUT_FILE, { encoding: "utf8", mode: 0o600 });

  await writeLine(stream, "-- ============================================================");
  await writeLine(stream, `-- Respaldo SQL (PostgREST) — ${new Date().toISOString()}`);
  await writeLine(stream, `-- Descubrimiento: ${fromOpenApi ? "OpenAPI dinámico" : "lista de respaldo"} (${tables.length} tablas)`);
  await writeLine(stream, "-- NOTA: No incluye auth.users (esquema auth no expuesto por PostgREST).");
  await writeLine(stream, "-- ============================================================");
  await writeLine(stream, "SET standard_conforming_strings = on;");
  await writeLine(stream, "BEGIN;");

  let grandTotal = 0;
  const failures = [];
  const missing = [];

  for (const table of tables) {
    try {
      const result = await dumpTable(stream, table, columnsByTable.get(table), !fromOpenApi);
      if (result.status === "missing") {
        missing.push(table);
        continue;
      }
      grandTotal += result.rows;
      console.log(`  ✓ ${table}: ${result.rows} filas`);
    } catch (err) {
      failures.push({ table, error: err.message });
      console.error(`  ✗ ${table}: ${err.message}`);
    }
  }

  await writeLine(stream, "\nCOMMIT;");
  stream.end();
  await once(stream, "finish");
  try {
    chmodSync(OUT_FILE, 0o600);
  } catch {
    // En sistemas que no soportan chmod (e.g. Windows) se ignora.
  }

  console.log(`\nResumen: ${tables.length - missing.length - failures.length} tablas respaldadas, ${grandTotal} filas totales.`);
  console.log("Aviso: `auth.users` (contraseñas y MFA) no se exporta por PostgREST.");
  if (missing.length > 0) {
    console.log(`Tablas no presentes en esta instancia (${missing.length}): ${missing.join(", ")}`);
  }
  if (failures.length > 0) {
    console.error(`✗ ${failures.length} tabla(s) fallaron durante el respaldo. El archivo puede estar incompleto.`);
    process.exit(1);
  }
}

// Ejecutar sólo cuando se invoca directamente como CLI (permite importar `sqlValue` en pruebas).
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(`✗ Error fatal en el respaldo: ${err.message}`);
    process.exit(1);
  });
}
