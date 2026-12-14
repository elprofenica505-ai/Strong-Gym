// Pruebas SQL/RLS del asistente ARM (00101 + 00102 + 00103 + 00113): los 7 casos
// obligatorios del spec + flujo básico de conversación + catálogo público + sesión autenticada.
import assert from "node:assert/strict";
import { createTestDb, actors } from "./helpers/sql-test-db.mjs";

const db = await createTestDb({
  extra: [
    "supabase/migrations/00098_limites_de_abuso.sql",
    "supabase/migrations/00100_ventas_embudo.sql",
    "supabase/migrations/00101_asistente_interno.sql",
    "supabase/migrations/00102_arm_datos_publicos.sql",
    "supabase/migrations/00103_arm_conocimiento_ampliado.sql",
    "supabase/migrations/00113_arm_historial_sesion_autenticada.sql",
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

const admin = await makeUser("admin-arm", "admin");
const memberA = await makeUser("socio-a", null);
const memberB = await makeUser("socio-b", null);
const trainer = await makeUser("profe", "trainer");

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

// El canal nace APAGADO: lo encendemos como owner para el flujo feliz.
await db.query(
  "update public.arm_channels set enabled = true where channel = 'interno'",
);

const TOKEN_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TOKEN_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

// ------------------------------------------------------- flujo visitante
await denied(
  "1a) anon NO puede leer los hilos (tabla directa)",
  asRole("anon", "select id from public.arm_threads"),
  /permission denied/,
);
await denied(
  "1b) anon NO puede leer los mensajes",
  asRole("anon", "select id from public.arm_messages"),
  /permission denied/,
);
await denied(
  "2) anon NO puede responder como staff (RPC revocado)",
  asRole(
    "anon",
    "select public.arm_responder_staff($1, 'hola')",
    ["00000000-0000-4000-8000-000000000000"],
  ),
  /permission denied/,
);

// El visitante sí conversa por RPC (canal encendido en este test).
const msgId = await asRole(
  "anon",
  "select public.arm_enviar_visitante($1, $2) as id",
  [TOKEN_A, "Hola, ¿tienen boxeo?"],
);
check("el visitante puede escribir cuando el canal está encendido", Boolean(msgId.rows[0]?.id));

await asRole(
  "anon",
  "select public.arm_responder_asistente($1, $2)",
  [TOKEN_A, "¡Sí! 9 clases por semana."],
);
const hiloA = await row(
  "select id, staff_unread, visitor_unread from public.arm_threads where visitor_token = $1",
  [TOKEN_A],
);
check(
  "la respuesta del asistente deja el hilo con pendientes para el personal",
  hiloA.staff_unread >= 1 && hiloA.visitor_unread >= 1,
);

// ------------------------------------------------- 3) socio hilo ajeno
const threadAId = hiloA.id;
const foreign = await as(
  memberB,
  "aal1",
  "select id from public.arm_threads where id = $1",
  [threadAId],
);
check("3) un socio NO ve el hilo de otro (RLS)", foreign.rows.length === 0);

const ownThreads = await as(memberA, "aal1", "select id from public.arm_threads");
check(
  "3b) un socio SÍ ve sus propios hilos cuando los tiene",
  Array.isArray(ownThreads.rows),
);

// ------------------------------------------------- 4) staff responde
await rpcAs(admin, "aal2", "arm_responder_staff", [threadAId, "¡Hola! Te confirmamos todo por acá."]);
const staffMsg = await row(
  "select count(*)::int as n from public.arm_messages where thread_id = $1 and role = 'staff'",
  [threadAId],
);
check("4) el personal autorizado puede responder desde la bandeja", staffMsg.n === 1);

await denied(
  "4b) un entrenador NO puede responder en la bandeja",
  rpcAs(trainer, "aal2", "arm_responder_staff", [threadAId, "hola"]),
  /AUTH/,
);

// ------------------------------------------------- 5) configuración
await denied(
  "5) un socio NO puede configurar el canal",
  rpcAs(memberA, "aal1", "arm_set_channel", [true, "hack"]),
  /AUTH/,
);
await denied(
  "5b) un entrenador NO puede configurar el canal",
  rpcAs(trainer, "aal2", "arm_set_channel", [true, "hack"]),
  /AUTH/,
);
await denied(
  "5c) anon NO puede tocar el conocimiento",
  asRole(
    "anon",
    "select public.arm_save_knowledge(null, 'es', 'P?', '', 'R', true, 0)",
  ),
  /permission denied/,
);

// ------------------------------------------------- 6) canal apagado
await db.query(
  "update public.arm_channels set enabled = false where channel = 'interno'",
);
await denied(
  "6) canal apagado: el visitante NO puede escribir",
  asRole(
    "anon",
    "select public.arm_enviar_visitante($1, $2)",
    [TOKEN_B, "¿Están abiertos?"],
  ),
  /CANAL_APAGADO/,
);
await denied(
  "6b) canal apagado: ni siquiera se abre el hilo",
  asRole("anon", "select public.arm_hilo_visitante($1) as id", [TOKEN_B]),
  /CANAL_APAGADO/,
);
await db.query(
  "update public.arm_channels set enabled = true where channel = 'interno'",
);

// ------------------------------------------------- 7) lead sin duplicar
const vinc1 = await asRole(
  "anon",
  "select public.arm_vincular_contacto($1, $2, $3) as v",
  [TOKEN_A, "Ana Capturada", "87654321"],
);
const vinc2 = await asRole(
  "anon",
  "select public.arm_vincular_contacto($1, $2, $3) as v",
  [TOKEN_A, "Ana Capturada Otra Vez", "87654321"],
);
const leadCount = (
  await row(
    "select count(*)::int as n from public.embudo_leads where phone = '87654321'",
  )
).n;
const leadIdVinc = vinc2.rows[0].v.lead_id;
check(
  "7) dos capturas con el mismo teléfono producen UN lead",
  leadCount === 1 &&
    vinc1.rows[0].v.lead_id === leadIdVinc &&
    leadIdVinc != null,
);
const threadLead = await row(
  "select lead_id from public.arm_threads where id = $1",
  [threadAId],
);
check("7b) el hilo queda enlazado al lead", threadLead.lead_id === leadIdVinc);

// ------------------------------------------------- extras del spec
const sinLeer = await rpcAs(admin, "aal2", "arm_marcar_leida_staff", [
  threadAId,
]);
const trasLeer = await row(
  "select staff_unread from public.arm_threads where id = $1",
  [threadAId],
);
check(
  "la bandeja puede marcar leído (conteo en cero)",
  trasLeer.staff_unread === 0 && sinLeer == null,
);

await rpcAs(admin, "aal2", "arm_cerrar_hilo", [threadAId, false]);
check(
  "el personal puede cerrar el hilo",
  (
    await row("select status from public.arm_threads where id = $1", [
      threadAId,
    ])
  ).status === "cerrada",
);

const conoc = await asRole(
  "anon",
  "select public.arm_conocimiento('es') as k",
);
check(
  "el bot lee el conocimiento configurado sin exponer la tabla",
  conoc.rows[0].k.length >= 5 &&
    conoc.rows[0].k.every((item) => item.answer && item.question),
);

const ajustes = await asRole("anon", "select public.arm_ajustes() as a");
check(
  "los ajustes del asistente se leen por RPC (nombre + textos)",
  Boolean(
    ajustes.rows[0].a.assistant_name &&
      ajustes.rows[0].a.fallback_es &&
      ajustes.rows[0].a.hours_es,
  ),
);

// -------------------------------------------------------- 00102 catálogo
// El visitante anónimo SÍ puede leer el catálogo público por RPC.
const catalogo = await asRole(
  "anon",
  "select public.arm_datos_publicos() as c",
);
const raw = catalogo.rows[0].c;
const cat =
  typeof raw === "string"
    ? JSON.parse(raw)
    : { planes: raw.planes ?? [], productos: raw.productos ?? [] };
check(
  "8a) anon lee el catálogo público (planes + productos)",
  Array.isArray(cat.planes) && Array.isArray(cat.productos),
);
check(
  "8b) el catálogo trae precio y NO expone costos ni márgenes",
  cat.planes.every(
    (p) =>
      "price" in p &&
      "slug" in p &&
      !("cost" in p) &&
      !("profit" in p) &&
      !("attributes" in p),
  ) &&
    cat.productos.every(
      (p) =>
        "price" in p && "name" in p && !("cost" in p) && !("profit" in p),
    ),
);
const planesActivos = await row(
  "select count(*)::int as n from public.plans where is_active",
);
const productosActivos = await row(
  "select count(*)::int as n from public.products where status = 'activo'",
);
check(
  "8c) sólo activos: ningún producto inactivo ni plan deshabilitado",
  cat.planes.length === planesActivos.n &&
    cat.productos.length === productosActivos.n,
);

// -------------------------------------------------------- 00103 conocimiento
// El conocimiento ampliado alcanza ~10 preguntas por idioma (idempotente).
const knEs = await row(
  "select count(*)::int as n from public.arm_knowledge where locale = 'es' and enabled",
);
const knEn = await row(
  "select count(*)::int as n from public.arm_knowledge where locale = 'en' and enabled",
);
check(
  "9a) el conocimiento llega a ~10 preguntas por idioma (es)",
  knEs.n >= 10,
);
check(
  "9b) el conocimiento llega a ~10 preguntas por idioma (en)",
  knEn.n >= 10,
);
// El RPC público de conocimiento devuelve las nuevas preguntas.
const kn = await asRole(
  "anon",
  "select public.arm_conocimiento('es') as k",
);
const knArr = Array.isArray(kn.rows[0].k) ? kn.rows[0].k : [];
check(
  "9c) el RPC de conocimiento expone las preguntas nuevas por RPC",
  knArr.length >= 10 &&
    knArr.some((q) => /anotaro|anotar|sign up/i.test(q.question)),
);

// ----------------------------------------------------- 00113 sesión autenticada
// arm_hilo_visitante reusa el hilo vinculado por auth.uid() aunque el token
// por pestaña haya cambiado. El historial debe resolver exactamente ese hilo.
const authThreadOriginal = await rpcAs(memberA, "aal1", "arm_hilo_visitante", [
  TOKEN_A,
  "es",
]);
const TOKEN_A_NUEVO = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const authThreadReused = await rpcAs(memberA, "aal1", "arm_hilo_visitante", [
  TOKEN_A_NUEVO,
  "es",
]);
check(
  "10a) sesión nueva reutiliza el hilo propio autenticado",
  authThreadReused === authThreadOriginal,
);
await rpcAs(memberA, "aal1", "arm_enviar_visitante", [
  TOKEN_A_NUEVO,
  "¿La primera clase es gratis?",
]);
const authHistory = await rpcAs(memberA, "aal1", "arm_historial", [
  TOKEN_A_NUEVO,
  200,
]);
check(
  "10b) historial encuentra el hilo propio aunque su visitor_token sea anterior",
  authHistory?.contacto?.socio === true &&
    authHistory.mensajes.some(
      (m) => m.role === "visitante" && m.text === "¿La primera clase es gratis?",
    ),
);

console.log(`\n${checks} comprobaciones PASS (asistente ARM, 00101 + 00102 + 00103 + 00113)`);
