/**
 * Stress test de Strong Gym — carga + bots concurrentes (30 min).
 *
 * Usa el schema REAL del repo (PGlite + migraciones 00001..00098) para sembrar
 * 250 clientes, 4 entrenadores, 2 cajeros con turnos, 80 productos (30 ropa
 * deportiva + 50 suplementos/accesorios) y correr bots-cajero que compran y
 * pagan concurrentemente durante DURATION_MS, verificando integridad de stock,
 * finanzas e idempotencia.
 *
 * Uso: node scripts/stress/stress-test.mjs            (30 min por defecto)
 *      DURATION_MS=90000 node scripts/stress/stress-test.mjs   (1.5 min)
 *      BOTS=40 DURATION_MS=1800000 node scripts/stress/stress-test.mjs
 */
import { createTestDb, sqlFile } from "../helpers/sql-test-db.mjs";
import { writeFileSync, mkdirSync } from "node:fs";
import { randomUUID } from "node:crypto";

const DURATION_MS = Number(process.env.DURATION_MS ?? 30 * 60 * 1000);
const BOTS = Number(process.env.BOTS ?? 30);
const REPORT = process.env.REPORT ?? "scripts/stress/stress-report.json";

// Migraciones adicionales (00070..00098) sobre el schema base del helper.
const EXTRA = [
  "supabase/migrations/00070_categorias_automaticas.sql",
  "supabase/migrations/00071_directorio_categoria_en_vivo.sql",
  "supabase/migrations/00072_grilla_horarios.sql",
  "supabase/migrations/00073_grilla_nombre_entrenador.sql",
  "supabase/migrations/00074_generar_sesiones_preview.sql",
  "supabase/migrations/00075_bloqueos_calendario.sql",
  "supabase/migrations/00076_horario_no_genera_solo.sql",
  "supabase/migrations/00077_disciplinas_administrables.sql",
  "supabase/migrations/00078_sesiones_sueltas.sql",
  "supabase/migrations/00079_entrenadores_admin.sql",
  "supabase/migrations/00080_anulacion_controlada.sql",
  "supabase/migrations/00081_efectivo_y_vuelto.sql",
  "supabase/migrations/00082_anulacion_devuelve_stock.sql",
  "supabase/migrations/00083_permiso_de_caja_ejecutable.sql",
  "supabase/migrations/00084_movimientos_paginados.sql",
  "supabase/migrations/00085_anular_da_de_baja_la_vigencia.sql",
  "supabase/migrations/00086_planes_uso_y_precio.sql",
  "supabase/migrations/00087_cierre_y_arqueo_de_caja.sql",
  "supabase/migrations/00088_anular_caja_cerrada.sql",
  "supabase/migrations/00089_biblioteca_de_ejercicios.sql",
  "supabase/migrations/00090_catalogo_peso_corporal.sql",
  "supabase/migrations/00091_orden_de_gimnasio.sql",
  "supabase/migrations/00092_biblioteca_solo_de_gimnasio.sql",
  "supabase/migrations/00093_fotos_reales_del_segundo_catalogo.sql",
  "supabase/migrations/00094_fotos_que_faltaban.sql",
  "supabase/migrations/00095_cuentas_catalogos.sql",
  "supabase/migrations/00096_transferencias_y_arqueo.sql",
  "supabase/migrations/00097_venta_particular.sql",
  "supabase/migrations/00098_limites_de_abuso.sql",
];

const log = (...a) => console.log("[stress]", ...a);

// ---------- helpers SQL ----------
// RPC como superuser (current_user ya fijado); devuelve la value JSON.
// `conn` puede ser la db o una conexión extra de PGlite (concurrencia real).
async function rpc(conn, fn, args) {
  const cols = args.map((_, i) => `$${i + 1}`).join(",");
  const r = await conn.query(`select public.${fn}(${cols}) as value`, args);
  const raw = r.rows[0]?.value;
  return raw == null ? null : typeof raw === "string" ? JSON.parse(raw) : raw;
}
const q = (conn, sql, args = []) => conn.query(sql, args);

// ---------- SEED ----------
async function seed(db) {
  log("siembra: catálogos, staff, clientes, productos…");
  const setActor = async (id) => {
    await db.exec("delete from auth.current_user");
    if (id) await db.query("insert into auth.current_user values($1,'aal2')", [id]);
  };

  // Catálogos financieros (el fixture define el schema pero no trae registros).
  // payment_methods: name, currency, fee_pct, is_active, display_order
  const methods = [
    ["pm_cash_nio", "Efectivo (C$)", "NIO", 0, 1],
    ["pm_cash_usd", "Efectivo (US$)", "USD", 0, 2],
    ["pm_bac_nio", "Transferencia BAC NIO", "NIO", 0, 3],
    ["pm_bac_usd", "Transferencia BAC USD", "USD", 0, 4],
    ["pm_lafi_nio", "Transferencia LAFISE", "NIO", 0, 5],
    ["pm_tigo", "Tigo Money", "BOTH", 0, 6],
  ];
  for (const m of methods) {
    await db.query(
      `insert into public.payment_methods (id, name, currency, fee_pct, is_active, display_order)
       values ($1,$2,$3,$4,true,$5) on conflict (id) do nothing`,
      m,
    );
  }
  // bank_accounts: name, account_type, currency, bank_name, account_number, balance
  const accounts = [
    ["acc_cash_nio", "Caja fuerte C$", "caja_fuerte", "NIO", null, null, 0, 1],
    ["acc_cash_usd", "Caja fuerte US$", "caja_fuerte", "USD", null, null, 0, 2],
    ["acc_bac_nio", "BAC C$", "banco", "NIO", "Banco BAC", "123-456789", 0, 3],
    ["acc_bac_usd", "BAC US$", "banco", "USD", "Banco BAC", "987-654321", 0, 4],
    ["acc_tigo", "Tigo Money", "billetera", "NIO", "Tigo", "7777-8888", 0, 5],
  ];
  for (const a of accounts) {
    await db.query(
      `insert into public.bank_accounts (id, name, account_type, currency, bank_name, account_number, balance, is_active, display_order)
       values ($1,$2,$3,$4,$5,$6,$7,true,$8) on conflict (id) do nothing`,
      a,
    );
  }

  // El trigger handle_new_user crea el perfil (role member) al insertar auth.users.
  // Luego actualizamos el rol de staff (permitido porque auth.uid() es null).
  const staffRows = [
    { name: "Admin Gimnasio", role: "admin", email: "admin@stronggym.test" },
    { name: "Caja Luna", role: "cashier", email: "caja.luna@stronggym.test" },
    { name: "Caja Sol", role: "cashier", email: "caja.sol@stronggym.test" },
    { name: "Entrenador A", role: "trainer", email: "coach.a@stronggym.test" },
    { name: "Entrenador B", role: "trainer", email: "coach.b@stronggym.test" },
    { name: "Entrenador C", role: "trainer", email: "coach.c@stronggym.test" },
    { name: "Entrenador D", role: "trainer", email: "coach.d@stronggym.test" },
  ];
  for (const s of staffRows) {
    const id = randomUUID();
    await db.query(
      "insert into auth.users (id, email, raw_user_meta_data) values($1,$2,jsonb_build_object('full_name',$3::text))",
      [id, s.email, s.name],
    );
    await db.query(`update public.profiles set role=$2::public.user_role where id=$1`, [id, s.role]);
  }
  const cashierIds = (await q(db, `select id from public.profiles where role::text='cashier' order by id`)).rows.map((r) => r.id);
  const adminId = (await q(db, `select id from public.profiles where role::text='admin' limit 1`)).rows[0]?.id;
  const coachIds = (await q(db, `select id from public.profiles where role::text='trainer' order by id`)).rows.map((r) => r.id);
  // Los staff no deben ser clientes: el trigger crm_profile_created creó gym_clients.
  await db.exec(`delete from public.client_cards where client_id in (select id from public.gym_clients where profile_id in (select id from public.profiles where role <> 'member'))`);
  await db.exec(`delete from public.gym_clients where profile_id in (select id from public.profiles where role <> 'member')`);

  // 250 clientes: insertar auth.users → trigger crea perfil member + gym_clients + cards.
  const firstNames = ["María", "José", "Carlos", "Ana", "Luis", "Sofía", "Diego", "Camila", "Andrés", "Daniela"];
  const lastNames = ["López", "García", "Martínez", "Rojas", "Flores", "Vargas", "Gómez", "Pérez", "Rivera", "Soto"];
  const plans = (await q(db, `select id from public.plans order by id`)).rows;
  const planId = plans[0]?.id ?? null;
  for (let i = 0; i < 250; i++) {
    const fn = firstNames[i % firstNames.length];
    const ln = lastNames[(i * 3) % lastNames.length];
    const name = `${fn} ${ln}`;
    const email = `cliente${i + 1}@stronggym.test`;
    await db.query(
      "insert into auth.users (id, email, raw_user_meta_data) values($1,$2,jsonb_build_object('full_name',$3::text))",
      [randomUUID(), email, name],
    );
  }
  // Asignar plan a los clientes creados.
  if (planId) await db.query(`update public.gym_clients set plan_id=$1 where plan_id is null`, [planId]);
  const clientIds = (await q(db, `select id from public.gym_clients order by id`)).rows.map((r) => r.id);

  // 80 productos: 30 ropa deportiva + 50 suplementos/accesorios
  const productIds = [];
  for (let i = 0; i < 80; i++) {
    const isRopa = i < 30;
    const category = isRopa ? "ropa" : ["suplemento", "accesorio", "equipo"][i % 3];
    const sub = isRopa
      ? ["camiseta", "pantalon", "short", "chaleco", "buzo"][i % 5]
      : ["proteina", "creatina", "preentreno", "botella", "guantes"][i % 5];
    const name = isRopa
      ? `Ropa deportiva ${i + 1} (${sub})`
      : `Suplemento ${i + 1} (${sub})`;
    const cost = Math.round((isRopa ? 150 : 80 + i * 3) * 100) / 100;
    const price = Math.round((cost * 1.6 + 50) * 100) / 100;
    const stock = 150 + (i % 40) * 5;
    const pid = (await q(
      db,
      `insert into public.products (name, category, subcategory, status, cost, price, stock_min)
       values ($1,$2,$3,'activo',$4,$5,$6) returning id`,
      [name, category, sub, cost, price, Math.max(5, Math.floor(stock / 10))],
    )).rows[0].id;
    // entrada de stock como admin (product_purchase registra gasto + suma stock)
    await setActor(adminId);
    await rpc(db, "product_purchase", [randomUUID(), pid, stock, cost, "pm_cash_nio", "acc_cash_nio", "exp_inventario", `entrada-${i}`]);
    productIds.push(pid);
  }

  // 2 cajeros con turnos: turno 1 (Luna) se abre y se cierra; turno 2 (Sol)
  // queda abierto para el test. Solo una caja abierta a la vez.
  await setActor(cashierIds[0]);
  const turno1 = await rpc(db, "finance_cash_open", [randomUUID(), 0, 0, "Turno cajera Luna"]);
  await rpc(db, "finance_cash_close", [randomUUID(), turno1?.id, 0, 0, "Cierre turno Luna"]);
  await setActor(cashierIds[1]);
  const turno2 = await rpc(db, "finance_cash_open", [randomUUID(), 0, 0, "Turno cajera Sol"]);

  log(`siembra OK: ${clientIds.length} clientes, ${productIds.length} productos, ${coachIds.length} entrenadores, ${cashierIds.length} cajeros`);
  log(`turnos de caja: ${turno1?.id ?? "n/a"} (cerrado), ${turno2?.id ?? "n/a"} (abierto)`);
  return { cashierIds, adminId, coachIds, clientIds, productIds };
}

// ---------- INTEGRIDAD ----------
async function integrity(db) {
  // stock: ningún producto con stock negativo; stock == suma de movimientos.
  const negStock = (
    await q(
      db,
      `select count(*) as c from public.products p
       where public.product_stock_of(p.id) < 0`,
    )
  ).rows[0].c;
  const stockMismatch = (
    await q(
      db,
      `select count(*) as c from public.products p
       where public.product_stock_of(p.id) <> coalesce((
         select sum(qty)::integer from public.stock_movements sm where sm.product_id=p.id),0)`,
    )
  ).rows[0].c;

  // finanzas: balance de cada cuenta == saldo neto de transacciones completadas.
  const finBad = (
    await q(
      db,
      `select count(*) as c from public.bank_accounts ba
       where ba.balance <> coalesce((
         select sum(case when t.type::text='income' then t.amount_nio
                        when t.type::text='expense' then -t.amount_nio else 0 end)
         from public.transactions t
         where t.account_id=ba.id and t.status::text='completed'), 0)`,
    )
  ).rows[0].c;

  // request_id duplicados en movimientos financieros (idempotencia).
  const dupFin = (
    await q(
      db,
      `select count(*) as c from (
         select request_id from public.finance_entries group by 1 having count(*)>1
       ) x`,
    )
  ).rows[0].c;
  const dupStock = (
    await q(
      db,
      `select count(*) as c from (
         select request_id from public.stock_movements where request_id is not null group by 1 having count(*)>1
       ) x`,
    )
  ).rows[0].c;

  const totals = (
    await q(
      db,
      `select
         (select count(*) from public.transactions where type::text='income' and status::text='completed') as incomes,
         (select sum(amount_nio) from public.transactions where type::text='income' and status::text='completed') as money_in,
         (select count(*) from public.stock_movements where kind='venta') as stock_sales,
         (select count(*) from public.stock_movements) as stock_moves,
         (select count(*) from public.finance_entries) as fin_entries`,
    )
  ).rows[0];

  return {
    negStock,
    stockMismatch,
    finBad,
    dupFin,
    dupStock,
    totals,
  };
}

// ---------- BOTS ----------
async function runBots(db, { cashierIds, clientIds, productIds }) {
  const method = "pm_cash_nio";
  const account = "acc_cash_nio";
  const started = Date.now();
  const deadline = started + DURATION_MS;

  const result = {
    bots: BOTS,
    durationMs: DURATION_MS,
    ops: 0,
    success: 0,
    errors: {},
    latencies: [],
    sales: 0,
    checkouts: 0,
    particular: 0,
    idempotentReplays: 0,
    forcedNoStock: 0,
    startedAt: new Date(started).toISOString(),
    finishedAt: null,
    actualDurationMs: 0,
  };
  const latencies = [];

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // Fijar el actor cajero #1 (turno abierto) de forma permanente en la base.
  // PGlite 0.5.9 no expone múltiples conexiones: todos los bots comparten la
  // misma db; las queries se serializan internamente pero las Promises de los
  // bots corren concurrentemente (ejerce el flujo completo de compra/pago).
  const botActor = cashierIds[0];
  await db.exec("delete from auth.current_user");
  await db.query("insert into auth.current_user values($1,'aal2')", [botActor]);

  async function bot(id) {
    const myErrs = {};
    while (Date.now() < deadline) {
      const t0 = Date.now();
      try {
        const rnd = Math.random();
        const cid = clientIds[Math.floor(Math.random() * clientIds.length)];
        const pid = productIds[Math.floor(Math.random() * productIds.length)];
        const qty = 1 + Math.floor(Math.random() * 3);
        const req = randomUUID();

        if (rnd < 0.12) {
          // cobro combinado (servicio + productos)
          const prod = (await q(db, `select price from public.products where id=$1`, [pid])).rows[0];
          const items = [{ product: pid, qty, unit_price: Number(prod.price) }];
          await rpc(db, "finance_record_checkout", [
            req, cid, 0, null, "NIO", method, account, 1, JSON.stringify(items),
          ]);
          result.checkouts++; result.ops++; result.success++;
        } else if (rnd < 0.16) {
          // venta particular (sin ficha)
          await rpc(db, "product_sell", [req, pid, qty, null, method, account, "Cliente Particular"]);
          result.particular++; result.ops++; result.success++; result.sales++;
        } else if (rnd < 0.20) {
          // idempotencia: repicar el mismo request_id
          const replay = randomUUID();
          await rpc(db, "product_sell", [replay, pid, qty, cid, method, account, null]);
          const again = await rpc(db, "product_sell", [replay, pid, qty, cid, method, account, null]);
          if (again && again.already === true) result.idempotentReplays++;
          result.ops++; result.success++; result.sales++;
        } else if (rnd < 0.23) {
          // forzar SIN_STOCK: pedir más de lo que existe
          try {
            await rpc(db, "product_sell", [req, pid, 9999, cid, method, account, null]);
            myErrs["NO_SIN_STOCK"] = (myErrs["NO_SIN_STOCK"] || 0) + 1;
          } catch (e) {
            result.forcedNoStock++;
            myErrs["SIN_STOCK"] = (myErrs["SIN_STOCK"] || 0) + 1;
            result.ops++;
          }
        } else {
          // venta normal con ficha
          await rpc(db, "product_sell", [req, pid, qty, cid, method, account, null]);
          result.ops++; result.success++; result.sales++;
        }
        latencies.push(Date.now() - t0);
      } catch (e) {
        const msg = String(e?.message || e)
          .split(" ")[0]
          .replace("exception:", "")
          .trim();
        myErrs[msg] = (myErrs[msg] || 0) + 1;
        result.ops++;
      }
      await sleep(20 + Math.floor(Math.random() * 80));
    }
    return myErrs;
  }

  const workers = Array.from({ length: BOTS }, (_, i) => bot(i));
  const done = await Promise.all(workers);

  for (const myErrs of done) {
    for (const [k, v] of Object.entries(myErrs)) {
      result.errors[k] = (result.errors[k] || 0) + v;
    }
  }
  result.finishedAt = new Date(Date.now()).toISOString();
  result.actualDurationMs = Date.now() - started;
  latencies.sort((a, b) => a - b);
  const p = (pct) => latencias(latencies, pct);
  result.latency = {
    p50: p(0.5),
    p95: p(0.95),
    p99: p(0.99),
    max: latencies[latencies.length - 1] || 0,
    samples: latencies.length,
  };
  return result;
}

function latencias(arr, pct) {
  return arr[Math.floor(arr.length * pct)] || 0;
}

// ---------- MAIN ----------
async function main() {
  log("cargando schema (migraciones 00001..00098)…");
  const db = await createTestDb({ extra: EXTRA });
  log("schema cargado.");

  const seeded = await seed(db);

  log("verificación de integridad inicial…");
  const before = await integrity(db);
  log("integridad inicial:", JSON.stringify(before));

  log(`arrancando ${BOTS} bots-cajero por ${DURATION_MS / 1000}s…`);
  const botRes = await runBots(db, seeded);

  log("verificación de integridad final…");
  const after = await integrity(db);
  log("integridad final:", JSON.stringify(after));

  const report = {
    generatedAt: new Date().toISOString(),
    parameters: { bots: BOTS, durationMs: DURATION_MS, durationLabel: `${DURATION_MS / 1000}s` },
    seeded: {
      clients: seeded.clientIds.length,
      products: seeded.productIds.length,
      ropa: 30,
      trainers: seeded.coachIds.length,
      cashiers: seeded.cashierIds.length,
      cashiersWithShifts: 2,
    },
    integrityInitial: before,
    integrityFinal: after,
    botResults: botRes,
    opsPerSecond: botRes.ops / (botRes.actualDurationMs / 1000),
  };

  mkdirSync(REPORT.split("/").slice(0, -1).join("/"), { recursive: true });
  writeFileSync(REPORT, JSON.stringify(report, null, 2));
  log(`report escrito en ${REPORT}`);
  console.log("\n=== RESUMEN STRESS ===");
  console.log(JSON.stringify(report, null, 2));
  await db.close();
}

main().catch((e) => {
  console.error("[stress] ERROR:", e);
  process.exit(1);
});
