"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CalendarOff, Clock, Ruler, ShieldCheck, Trash2 } from "lucide-react";
import {
  formatShiftRange,
  formatTime12h,
  overlapKindLabel,
  shiftLabel,
  shiftLabelCap,
  validateShiftSettings,
  type TrainerShiftControlData,
  type TrainerShiftSettings,
} from "@/lib/trainers/shift-control";
import type { TrainerOption } from "./trainer-access-manager";

type Notice = { tone: "ok" | "error"; text: string } | null;

const shortDateFmt = new Intl.DateTimeFormat("es-NI", {
  timeZone: "UTC",
  day: "2-digit",
  month: "short",
  year: "numeric",
});

function formatIsoDay(iso: string): string {
  const dt = new Date(`${iso}T12:00:00Z`);
  return Number.isNaN(dt.getTime()) ? iso : shortDateFmt.format(dt);
}

/**
 * Panel exclusivo de administración para regular el entrenamiento personal por turno:
 *  - Horarios editables de mañana y tarde (+ interruptor de sábados).
 *  - Termómetro mensual por par Entrenador ↔ Socio personalizado.
 *  - Excepciones puntuales (día libre, cambio de turno, permiso).
 *  - Últimos registros neutrales de coincidencia (30 días).
 */
export function TrainerShiftControl({
  initial,
  trainers,
}: {
  initial: TrainerShiftControlData;
  trainers: TrainerOption[];
}) {
  const router = useRouter();
  const [form, setForm] = useState<TrainerShiftSettings>(initial.settings);
  const [excTrainerId, setExcTrainerId] = useState(trainers[0]?.id ?? "");
  const [excDate, setExcDate] = useState(initial.todayLocal);
  const [excReason, setExcReason] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);

  async function post(
    key: string,
    payload: unknown,
  ): Promise<{ ok: true } | { ok: false; message: string }> {
    setBusy(key);
    setNotice(null);
    try {
      const response = await fetch("/api/admin/trainer-access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await response.json().catch(() => null)) as { message?: string } | null;
      if (!response.ok) {
        return { ok: false, message: body?.message ?? "No se pudo guardar el cambio." };
      }
      return { ok: true };
    } catch {
      return { ok: false, message: "Sin conexión. No se cambió nada." };
    } finally {
      setBusy(null);
    }
  }

  async function saveHours(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const checked = validateShiftSettings(form);
    if (!checked.ok) {
      setNotice({ tone: "error", text: checked.message });
      return;
    }
    const res = await post("hours", { action: "set_shift_settings", ...checked.value });
    if (!res.ok) {
      setNotice({ tone: "error", text: res.message });
      return;
    }
    setForm(checked.value);
    setNotice({
      tone: "ok",
      text: "Horarios de turno actualizados. Las alertas y el termómetro ya usan estos cortes.",
    });
    router.refresh();
  }

  async function addException(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!excTrainerId || !excDate) {
      setNotice({ tone: "error", text: "Elegí entrenador y fecha." });
      return;
    }
    const res = await post("add-exc", {
      action: "add_shift_exception",
      trainerId: excTrainerId,
      date: excDate,
      reason: excReason.trim(),
    });
    if (!res.ok) {
      setNotice({ tone: "error", text: res.message });
      return;
    }
    setExcReason("");
    setNotice({
      tone: "ok",
      text: "Excepción guardada. Ese día no se contarán coincidencias ni se enviarán avisos para ese entrenador.",
    });
    router.refresh();
  }

  async function removeException(exceptionId: string) {
    const res = await post(`rm-${exceptionId}`, {
      action: "remove_shift_exception",
      exceptionId,
    });
    if (!res.ok) {
      setNotice({ tone: "error", text: res.message });
      return;
    }
    setNotice({ tone: "ok", text: "Excepción eliminada." });
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-6">
      {notice ? (
        <p
          role={notice.tone === "error" ? "alert" : "status"}
          className={
            notice.tone === "error"
              ? "rounded-xl border border-alert/40 bg-alert/10 px-4 py-3 text-[0.8125rem] text-alert"
              : "rounded-xl border border-brand/30 bg-brand/[0.06] px-4 py-3 text-[0.8125rem] text-mist"
          }
        >
          {notice.text}
        </p>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* 1) Horarios editables */}
        <section
          aria-labelledby="horarios-turnos-titulo"
          className="rounded-2xl border border-line bg-card p-5"
        >
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl bg-brand/10 text-brand">
              <Clock className="size-5" aria-hidden />
            </span>
            <div>
              <h3 id="horarios-turnos-titulo" className="text-[1rem] font-semibold text-ink">
                Horarios de los turnos
              </h3>
              <p className="text-[0.8125rem] text-mist">
                Hora de Managua. Cuando un socio personalizado entra en el turno de su entrenador,
                entra normal y se avisa al dueño en silencio (Caja no ve nada).
              </p>
            </div>
          </div>

          <form onSubmit={saveHours} className="mt-5 grid gap-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1">
                <span className="text-[0.75rem] font-semibold tracking-[0.06em] text-fog uppercase">
                  Mañana inicia
                </span>
                <input
                  type="time"
                  required
                  value={form.morningStart}
                  onChange={(e) => setForm((prev) => ({ ...prev, morningStart: e.target.value }))}
                  className="h-10 rounded-xl border border-line bg-card px-3 text-[0.9375rem] text-ink"
                />
              </label>
              <label className="grid gap-1">
                <span className="text-[0.75rem] font-semibold tracking-[0.06em] text-fog uppercase">
                  Mañana termina
                </span>
                <input
                  type="time"
                  required
                  value={form.morningEnd}
                  onChange={(e) => setForm((prev) => ({ ...prev, morningEnd: e.target.value }))}
                  className="h-10 rounded-xl border border-line bg-card px-3 text-[0.9375rem] text-ink"
                />
              </label>
              <label className="grid gap-1">
                <span className="text-[0.75rem] font-semibold tracking-[0.06em] text-fog uppercase">
                  Tarde inicia
                </span>
                <input
                  type="time"
                  required
                  value={form.eveningStart}
                  onChange={(e) => setForm((prev) => ({ ...prev, eveningStart: e.target.value }))}
                  className="h-10 rounded-xl border border-line bg-card px-3 text-[0.9375rem] text-ink"
                />
              </label>
              <label className="grid gap-1">
                <span className="text-[0.75rem] font-semibold tracking-[0.06em] text-fog uppercase">
                  Tarde termina
                </span>
                <input
                  type="time"
                  required
                  value={form.eveningEnd}
                  onChange={(e) => setForm((prev) => ({ ...prev, eveningEnd: e.target.value }))}
                  className="h-10 rounded-xl border border-line bg-card px-3 text-[0.9375rem] text-ink"
                />
              </label>
            </div>

            <label className="flex cursor-pointer items-center gap-2.5 text-[0.875rem] text-mist">
              <input
                type="checkbox"
                checked={form.applySaturdays}
                onChange={(e) => setForm((prev) => ({ ...prev, applySaturdays: e.target.checked }))}
                className="size-4 accent-brand"
              />
              <span>Aplicar también los sábados (desactivado = solo lunes a viernes)</span>
            </label>

            <p className="text-[0.75rem] text-fog">
              Vigente ahora: mañana {formatShiftRange(initial.settings, "morning")} · tarde{" "}
              {formatShiftRange(initial.settings, "evening")} ·{" "}
              {initial.settings.applySaturdays ? "lunes a sábado" : "lunes a viernes"}.
            </p>

            <button
              type="submit"
              disabled={busy === "hours"}
              className="h-10 rounded-xl bg-brand px-4 text-[0.875rem] font-semibold text-white disabled:opacity-50 sm:w-fit"
            >
              {busy === "hours" ? "Guardando…" : "Guardar horarios"}
            </button>
          </form>
        </section>

        {/* 2) Excepciones / días libres */}
        <section
          aria-labelledby="excepciones-titulo"
          className="rounded-2xl border border-line bg-card p-5"
        >
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl bg-brand/10 text-brand">
              <CalendarOff className="size-5" aria-hidden />
            </span>
            <div>
              <h3 id="excepciones-titulo" className="text-[1rem] font-semibold text-ink">
                Excepciones y días libres
              </h3>
              <p className="text-[0.8125rem] text-mist">
                Marcá si un entrenador está libre, cambió de turno o tiene permiso ese día para no
                contar coincidencias ni enviar avisos.
              </p>
            </div>
          </div>

          {trainers.length === 0 ? (
            <p className="mt-4 rounded-xl border border-dashed border-line px-4 py-5 text-center text-[0.8125rem] text-mist">
              No hay entrenadores registrados todavía.
            </p>
          ) : (
            <form onSubmit={addException} className="mt-5 grid gap-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid gap-1">
                  <span className="text-[0.75rem] font-semibold tracking-[0.06em] text-fog uppercase">
                    Entrenador
                  </span>
                  <select
                    value={excTrainerId}
                    onChange={(e) => setExcTrainerId(e.target.value)}
                    className="h-10 rounded-xl border border-line bg-card px-3 text-[0.875rem] text-ink"
                  >
                    {trainers.map((t) => (
                      <option key={t.id} value={t.id} className="bg-card text-ink">
                        {t.fullName}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1">
                  <span className="text-[0.75rem] font-semibold tracking-[0.06em] text-fog uppercase">
                    Fecha
                  </span>
                  <input
                    type="date"
                    required
                    value={excDate}
                    onChange={(e) => setExcDate(e.target.value)}
                    className="h-10 rounded-xl border border-line bg-card px-3 text-[0.875rem] text-ink"
                  />
                </label>
              </div>
              <label className="grid gap-1">
                <span className="text-[0.75rem] font-semibold tracking-[0.06em] text-fog uppercase">
                  Motivo (opcional)
                </span>
                <input
                  type="text"
                  maxLength={200}
                  placeholder="Ej. Día libre, cambio de turno, permiso…"
                  value={excReason}
                  onChange={(e) => setExcReason(e.target.value)}
                  className="h-10 rounded-xl border border-line bg-card px-3 text-[0.875rem] text-ink placeholder:text-fog"
                />
              </label>
              <button
                type="submit"
                disabled={busy === "add-exc" || !excTrainerId || !excDate}
                className="h-10 rounded-xl border border-brand/40 bg-brand/10 px-4 text-[0.875rem] font-semibold text-brand-300 transition-colors hover:border-brand hover:bg-brand/15 disabled:opacity-50 sm:w-fit"
              >
                {busy === "add-exc" ? "Guardando…" : "Agregar excepción"}
              </button>
            </form>
          )}

          {initial.exceptions.length > 0 ? (
            <ul className="mt-4 grid gap-2 border-t border-line pt-4">
              {initial.exceptions.map((ex) => (
                <li
                  key={ex.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-line bg-cloud/60 px-3 py-2 text-[0.8125rem]"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-ink">{ex.trainerName}</span>
                    <span className="text-fog"> · {formatIsoDay(ex.exceptionDate)}</span>
                    {ex.reason ? (
                      <p className="truncate text-[0.75rem] text-mist">{ex.reason}</p>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    disabled={busy === `rm-${ex.id}`}
                    onClick={() => removeException(ex.id)}
                    aria-label={`Quitar excepción de ${ex.trainerName} del ${ex.exceptionDate}`}
                    className="inline-grid size-8 shrink-0 place-items-center rounded-lg border border-line text-fog hover:border-brand hover:text-brand disabled:opacity-50"
                  >
                    <Trash2 className="size-3.5" aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 border-t border-line pt-3 text-[0.75rem] text-fog">
              No hay excepciones registradas en los últimos 30 días ni próximas.
            </p>
          )}
        </section>
      </div>

      {/* 3) Termómetro mensual */}
      <section aria-labelledby="termometro-titulo" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="size-4 text-brand" aria-hidden />
            <h3 id="termometro-titulo" className="text-[1rem] font-semibold text-ink">
              Termómetro del mes ({initial.monthLabel})
            </h3>
          </div>
          <p className="text-[0.75rem] text-fog">
            Compara entradas en turno contrario (esperado) frente a entradas en el mismo turno
            laboral del entrenador.
          </p>
        </div>

        {initial.thermometer.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-line px-5 py-6 text-center text-[0.875rem] text-mist">
            Todavía no hay socios con entrenamiento personal activo.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-line">
            <table className="w-full min-w-[44rem] text-left text-[0.875rem]">
              <thead className="bg-cloud text-[0.6875rem] font-semibold tracking-[0.12em] text-fog uppercase">
                <tr>
                  <th scope="col" className="px-4 py-3">Entrenador</th>
                  <th scope="col" className="px-4 py-3">Socio personalizado</th>
                  <th scope="col" className="px-4 py-3">Turno laboral</th>
                  <th scope="col" className="px-4 py-3 text-right">Turno contrario</th>
                  <th scope="col" className="px-4 py-3 text-right">Mismo turno</th>
                  <th scope="col" className="px-4 py-3 text-right">Ediciones en turno</th>
                  <th scope="col" className="px-4 py-3">Referencia</th>
                </tr>
              </thead>
              <tbody>
                {initial.thermometer.map((row) => (
                  <tr
                    key={`${row.trainerId}:${row.clientId}`}
                    className="border-t border-line"
                  >
                    <td className="px-4 py-3 font-medium text-ink">{row.trainerName}</td>
                    <td className="px-4 py-3 text-ink">{row.clientName}</td>
                    <td className="px-4 py-3 text-mist">{shiftLabelCap(row.trainerShift)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-mist">
                      {row.oppositeShiftVisits}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-ink">
                      {row.sameShiftVisits}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-mist">
                      {row.editsDuringShift}
                    </td>
                    <td className="px-4 py-3">
                      {row.status === "revisar" ? (
                        <span className="inline-flex rounded-full border border-brand/40 bg-brand/10 px-2.5 py-0.5 text-[0.75rem] font-semibold text-brand-300">
                          Revisar patrón
                        </span>
                      ) : (
                        <span className="inline-flex rounded-full border border-line bg-cloud px-2.5 py-0.5 text-[0.75rem] text-mist">
                          Normal
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 3b) Seguimiento en piso del mes */}
      <section aria-labelledby="seguimiento-piso-titulo" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="flex items-center gap-2">
            <Ruler className="size-4 text-brand" aria-hidden />
            <h3 id="seguimiento-piso-titulo" className="text-[1rem] font-semibold text-ink">
              Mediciones tomadas en el mes ({initial.monthLabel})
            </h3>
          </div>
          <p className="text-[0.75rem] text-fog">
            Muestra cuántas mediciones registró cada entrenador con socios generales de piso frente a
            sus socios personalizados.
          </p>
        </div>

        {(initial.floorActivity ?? []).length === 0 ? (
          <p className="rounded-2xl border border-dashed border-line px-5 py-6 text-center text-[0.875rem] text-mist">
            Todavía no hay entrenadores registrados.
          </p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-line">
            <table className="w-full min-w-[36rem] text-left text-[0.875rem]">
              <thead className="bg-cloud text-[0.6875rem] font-semibold tracking-[0.12em] text-fog uppercase">
                <tr>
                  <th scope="col" className="px-4 py-3">Entrenador</th>
                  <th scope="col" className="px-4 py-3 text-right">Mediciones en piso</th>
                  <th scope="col" className="px-4 py-3 text-right">Mediciones a personalizados</th>
                  <th scope="col" className="px-4 py-3 text-right">Socios distintos medidos</th>
                </tr>
              </thead>
              <tbody>
                {(initial.floorActivity ?? []).map((row) => (
                  <tr key={row.trainerId} className="border-t border-line">
                    <td className="px-4 py-3 font-medium text-ink">{row.trainerName}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-ink">
                      {row.floorMeasurements}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-mist">
                      {row.personalizedMeasurements}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-mist">
                      {row.uniqueClients}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* 4) Últimos registros de coincidencia */}
      <details className="rounded-2xl border border-line bg-card p-5">
        <summary className="cursor-pointer text-[0.9375rem] font-semibold text-ink">
          Últimos registros de coincidencia — últimos 30 días ({initial.events.length})
        </summary>
        <p className="mt-1 text-[0.75rem] text-fog">
          Solo visible para administración. Una entrada en coincidencia no implica falta: sirve para
          saber a qué hora revisar cámara o conversar con calma si se repite.
        </p>
        {initial.events.length === 0 ? (
          <p className="mt-4 text-[0.8125rem] text-mist">
            No se registraron coincidencias en los últimos 30 días.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-xl border border-line">
            <table className="w-full min-w-[42rem] text-left text-[0.8125rem]">
              <thead className="bg-cloud text-[0.6875rem] font-semibold tracking-[0.1em] text-fog uppercase">
                <tr>
                  <th scope="col" className="px-3 py-2.5">Fecha y hora</th>
                  <th scope="col" className="px-3 py-2.5">Tipo</th>
                  <th scope="col" className="px-3 py-2.5">Entrenador</th>
                  <th scope="col" className="px-3 py-2.5">Socio</th>
                  <th scope="col" className="px-3 py-2.5">Detalle</th>
                </tr>
              </thead>
              <tbody>
                {initial.events.map((ev) => (
                  <tr key={ev.id} className="border-t border-line">
                    <td className="px-3 py-2.5 whitespace-nowrap text-mist">
                      {formatIsoDay(ev.localDay)} · {formatTime12h(ev.localTime)}
                    </td>
                    <td className="px-3 py-2.5 font-medium text-ink">
                      {overlapKindLabel(ev.eventKind)}
                    </td>
                    <td className="px-3 py-2.5 text-ink">
                      {ev.trainerName}{" "}
                      <span className="text-fog">({shiftLabel(ev.trainerShift)})</span>
                    </td>
                    <td className="px-3 py-2.5 text-ink">{ev.clientName}</td>
                    <td className="px-3 py-2.5 text-mist">{ev.detail || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </details>
    </div>
  );
}
