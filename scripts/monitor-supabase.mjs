#!/usr/bin/env node
/**
 * Monitor de disponibilidad de Supabase para GitHub Actions.
 * Comprueba Auth, PostgREST/DB y la conexión de Realtime. Sólo notifica
 * cuando el estado cambia y envía un mensaje de recuperación al volver.
 */
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const defaultStateFile = resolve(root, ".monitor-state", "supabase.json");

async function checkHttp(name, path, baseUrl, serviceRoleKey, fetchImpl, timeoutMs) {
  try {
    const response = await fetchImpl(new URL(path, `${baseUrl.replace(/\/$/, "")}/`), {
      method: "GET",
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(timeoutMs),
    });
    return {
      name,
      ok: response.status >= 200 && response.status < 300,
      detail: `${name}: HTTP ${response.status}`,
    };
  } catch {
    return { name, ok: false, detail: `${name}: sin respuesta o timeout` };
  }
}

async function checkRealtime(baseUrl, serviceRoleKey, clientFactory, timeoutMs) {
  let client;
  let channel;
  try {
    client = clientFactory(baseUrl, serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
    channel = client.channel(`health-check-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
    const status = await new Promise((resolveStatus) => {
      let settled = false;
      const finish = (result) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolveStatus(result);
      };
      const timer = setTimeout(() => finish("timeout"), timeoutMs);
      channel.subscribe((value) => {
        if (value === "SUBSCRIBED") finish("ok");
        else if (["CHANNEL_ERROR", "TIMED_OUT", "CLOSED"].includes(value)) finish(value);
      });
    });
    return {
      name: "Realtime",
      ok: status === "ok",
      detail: status === "ok" ? "Realtime: conectado" : `Realtime: ${status}`,
    };
  } catch {
    return { name: "Realtime", ok: false, detail: "Realtime: no se pudo conectar" };
  } finally {
    if (client && channel) {
      let cleanupTimer;
      try {
        await Promise.race([
          client.removeChannel(channel),
          new Promise((resolveDone) => {
            cleanupTimer = setTimeout(resolveDone, 2_000);
          }),
        ]);
      } catch {
        // La verificación ya produjo su resultado; la limpieza es accesoria.
      } finally {
        clearTimeout(cleanupTimer);
      }
    }
  }
}

export async function checkSupabase({
  url,
  serviceRoleKey,
  fetchImpl = globalThis.fetch,
  clientFactory = createClient,
  timeoutMs = 10_000,
}) {
  if (!url || !serviceRoleKey) {
    return {
      healthy: false,
      checks: [{
        name: "Configuración",
        ok: false,
        detail: "Falta SUPABASE_URL o SUPABASE_SERVICE_ROLE en los secretos de Actions",
      }],
    };
  }

  let baseUrl;
  try {
    baseUrl = new URL(url).toString().replace(/\/$/, "");
  } catch {
    return {
      healthy: false,
      checks: [{ name: "Configuración", ok: false, detail: "SUPABASE_URL no es válida" }],
    };
  }

  const [auth, rest, realtime] = await Promise.all([
    checkHttp("Auth", "auth/v1/health", baseUrl, serviceRoleKey, fetchImpl, timeoutMs),
    checkHttp("REST/DB", "rest/v1/", baseUrl, serviceRoleKey, fetchImpl, timeoutMs),
    checkRealtime(baseUrl, serviceRoleKey, clientFactory, timeoutMs),
  ]);
  const checks = [auth, rest, realtime];
  return { healthy: checks.every((check) => check.ok), checks };
}

export function alertTransition(previous, next) {
  if (next === "down" && previous !== "down") return "down";
  if (next === "healthy" && previous === "down") return "recovered";
  return null;
}

async function readStatus(path) {
  try {
    const saved = JSON.parse(await readFile(path, "utf8"));
    return saved?.status === "healthy" || saved?.status === "down" ? saved.status : null;
  } catch {
    return null;
  }
}

async function saveStatus(path, status) {
  await mkdir(dirname(path), { recursive: true });
  const temporary = `${path}.${process.pid}.tmp`;
  await writeFile(temporary, JSON.stringify({ status, checkedAt: new Date().toISOString() }) + "\n");
  await rename(temporary, path);
}

function sendTelegramAlert({ sourceState, details, env = process.env }) {
  return new Promise((resolveSend, rejectSend) => {
    const child = spawn(process.execPath, [fileURLToPath(new URL("./notify.mjs", import.meta.url))], {
      env: {
        ...env,
        ALERT_SOURCE: "supabase",
        ALERT_STATE: sourceState,
        ALERT_DETAIL: details,
        ALERT_JOB: "Servicios Auth, REST/DB y Realtime",
      },
      stdio: "inherit",
    });
    child.once("error", rejectSend);
    child.once("close", (code) => {
      if (code === 0) resolveSend();
      else rejectSend(new Error(`El aviso de Supabase no se envió (código ${code ?? "desconocido"}).`));
    });
  });
}

export async function monitorOnce({
  stateFile = defaultStateFile,
  check = () => checkSupabase({
    url: process.env.SUPABASE_URL,
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE,
  }),
  notify = sendTelegramAlert,
}) {
  const result = await check();
  const next = result.healthy ? "healthy" : "down";
  const previous = await readStatus(stateFile);
  const transition = alertTransition(previous, next);
  const details = result.checks.map((checkResult) => checkResult.detail).join("; ");

  // Guarda el nuevo estado sólo después de que el mensaje de cambio se haya
  // enviado. Si Telegram falla, el próximo chequeo volverá a intentarlo.
  if (transition) await notify({ sourceState: transition, details });
  await saveStatus(stateFile, next);

  console.log(`Supabase: ${next}. ${details}`);
  return { ...result, previous, status: next, transition };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = await monitorOnce({
      stateFile: process.env.MONITOR_STATE_FILE || defaultStateFile,
    });
    if (!result.healthy) process.exitCode = 1;
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Falló el monitor de Supabase.");
    process.exitCode = 1;
  }
}
