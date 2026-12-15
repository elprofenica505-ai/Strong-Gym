// Pruebas del embudo de ventas (00100): altas idempotentes por teléfono,
// permisos de la tabla y guardias de `embudo_marcar`.
import assert from "node:assert/strict";
import { createTestDb, actors } from "./helpers/sql-test-db.mjs";

const db = await createTestDb({
  extra: [
    "supabase/migrations/00098_limites_de_abuso.sql",
    "supabase/migrations/00100_ventas_embudo.sql",
  ],
});
const { row, as, rpcAs } = actors(db);

let checks = 0;
function check(label, value) {
  assert.ok(value, label);
  checks += 1;
  console.log(`✅ ${label}`);
}
async function denied(label, promise, pattern) {
  await assert.rejects(promise, pattern, label);
  check(label, true);
}

async function makeUser(name, role) {
  const id = (
    await row(
      "insert into auth.users(email, raw_user_meta_data) values($1,$2) returning id",
      [`${name}@test.invalid`, JSON.stringify({ full_name: `TEST ${name}` })],
    )
  ).id;
  if (role)
    await db.query(
      "update public.profiles set role=$2::public.user_role where id=$1",
      [id, role],
    );
  return id;
}

const admin = await makeUser("admin-ventas", "admin");
const member = await makeUser("socio-ventas", null);

/** Ejecuta con un rol cualquiera (el helper `as` sólo sabe authenticated). */
async function asRole(role, query, args = []) {
  await db.exec("reset role; delete from auth.current_user");
  await db.exec(`set role ${role}`);
  try {
    return await db.query(query, args);
  } finally {
    await db.exec("reset role; delete from auth.current_user");
  }
}

/** Alta de lead tal como la hace la API (el owner ejecuta el RPC). */
async function guardar(name, phone, extra = {}) {
  const result = await row(
    "select public.embudo_guardar_lead($1,$2,$3,$4,$5,$6) as id",
    [
      name,
      phone,
      extra.email ?? null,
      extra.source ?? "landing",
      extra.interest ?? null,
      extra.locale ?? "es",
    ],
  );
  return result.id;
}

// ---------------------------------------------------------------- altas
const anaId = await guardar("Ana Prueba", "88887777", {
  interest: "Boxeo",
});
check("el formulario crea un lead en estado nuevo", Boolean(anaId));

const ana = await row(
  "select status, source, phone, interest from public.embudo_leads where id = $1",
  [anaId],
);
check(
  "el lead nace como nuevo y con source landing",
  ana.status === "nuevo" && ana.source === "landing" && ana.interest === "Boxeo",
);

const anaId2 = await guardar("Ana Otra Vez", "8888 7777", {
  interest: "Todo",
});
const countAna = (
  await row(
    "select count(*)::int as n from public.embudo_leads where phone = '88887777'",
  )
).n;
check(
  "idempotente por teléfono: dos envíos, UN solo lead",
  anaId2 === anaId && countAna === 1,
);
check(
  "el segundo envío actualiza el nombre sin duplicar",
  (
    await row("select full_name from public.embudo_leads where id = $1", [
      anaId,
    ])
  ).full_name === "Ana Otra Vez",
);

await guardar("Luis Normalizado", "+505 (8811) 22-33");
const luisPhone = (
  await row(
    "select phone from public.embudo_leads where full_name = 'Luis Normalizado'",
  )
).phone;
check("el teléfono se guarda sólo con dígitos", luisPhone === "50588112233");

await denied(
  "un teléfono demasiado corto se rechaza",
  guardar("Corto", "12345"),
  /CONTACTO_INVALIDO/,
);
await denied(
  "un nombre demasiado corto se rechaza",
  guardar("A", "77776666"),
  /CONTACTO_INVALIDO/,
);

// ------------------------------------------------- reapertura + límite
const carlaId = await guardar("Carla Descartada", "55554444");
await rpcAs(admin, "aal2", "embudo_marcar", [carlaId, "descartado"]);
const carlaReabierta = await guardar("Carla Vuelve", "55554444");
check(
  "un lead descartado que vuelve a escribir reingresa a 'nuevo'",
  carlaReabierta === carlaId &&
    (
      await row("select status from public.embudo_leads where id = $1", [
        carlaId,
      ])
    ).status === "nuevo",
);

await guardar("Tope Uno", "91000001");
await guardar("Tope Dos", "91000001");
await guardar("Tope Tres", "91000001");
await denied(
  "el mismo teléfono no puede dar de alta leads sin parar (rate limit)",
  guardar("Tope Cuatro", "91000001"),
  /RATE_LIMIT/,
);

// ---------------------------------------------------------------- RLS
await denied(
  "anon no puede leer la tabla de leads",
  asRole("anon", "select id from public.embudo_leads"),
  /permission denied/,
);
await denied(
  "anon no puede ejecutar embudo_marcar",
  asRole(
    "anon",
    "select public.embudo_marcar($1, 'contactado')",
    [anaId],
  ),
  /permission denied/,
);
const anonLead = await asRole(
  "anon",
  "select public.embudo_guardar_lead('Ana Anon', '93000001') as id",
);
check(
  "anon SÍ puede dar de alta leads (el formulario público)",
  Boolean(anonLead.rows[0]?.id),
);

const memberRows = await as(
  member,
  "aal1",
  "select id from public.embudo_leads",
);
check("un socio no ve ningún lead (RLS)", memberRows.rows.length === 0);

await denied(
  "un socio no puede marcar estados (embudo_marcar exige personal)",
  rpcAs(member, "aal1", "embudo_marcar", [anaId, "contactado"]),
  /AUTH/,
);

const adminRows = await as(
  admin,
  "aal2",
  "select id from public.embudo_leads where id = $1",
  [anaId],
);
check("el personal con MFA sí ve sus leads", adminRows.rows.length === 1);

// ------------------------------------------------------------ marcar
await rpcAs(admin, "aal2", "embudo_marcar", [
  anaId,
  "contactado",
  null,
  "Llamado el lunes",
]);
const marcado = await row(
  "select status, notes from public.embudo_leads where id = $1",
  [anaId],
);
check(
  "embudo_marcar cambia estado y guarda notas",
  marcado.status === "contactado" && marcado.notes === "Llamado el lunes",
);

await rpcAs(admin, "aal2", "embudo_marcar", [
  anaId,
  "contactado",
  "2026-12-15",
]);
check(
  "embudo_marcar agenda una fecha de seguimiento",
  (
    await row("select next_follow_up::text as d from public.embudo_leads where id = $1", [
      anaId,
    ])
  ).d === "2026-12-15",
);

await rpcAs(admin, "aal2", "embudo_marcar", [
  anaId,
  "contactado",
  null,
  null,
  true,
]);
check(
  "embudo_marcar puede quitar la fecha de seguimiento",
  (
    await row("select next_follow_up from public.embudo_leads where id = $1", [
      anaId,
    ])
  ).next_follow_up === null,
);

await denied(
  "embudo_marcar rechaza estados inventados",
  rpcAs(admin, "aal2", "embudo_marcar", [anaId, "volando"]),
  /ESTADO_INVALIDO/,
);
await denied(
  "embudo_marcar rechaza un lead que no existe",
  rpcAs(admin, "aal2", "embudo_marcar", [
    "00000000-0000-0000-0000-000000000000",
    "nuevo",
  ]),
  /LEAD_NO_ENCONTRADO/,
);

console.log(`\n${checks} comprobaciones PASS (embudo de ventas, 00100)`);
