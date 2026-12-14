"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, Bug, LoaderCircle, Send } from "lucide-react";

const CATEGORIES = [
  ["sistema", "Sistema / acceso"],
  ["cobros", "Cobros y tarifas"],
  ["reservas", "Reservas y horarios"],
  ["clientes", "Clientes"],
  ["inventario", "Inventario"],
  ["otro", "Otro"],
] as const;
const PRIORITIES = [
  ["baja", "Baja"],
  ["normal", "Normal"],
  ["alta", "Alta"],
  ["urgente", "Urgente"],
] as const;
type Report = {
  id: string;
  created_by: string;
  category: string;
  title: string;
  description: string;
  priority: string;
  created_at: string;
};

function reportError(code?: string) {
  if (code === "SETUP_REQUIRED") return "La conexión con la base de datos no está configurada.";
  if (code === "AUTH") return "Tu sesión de administrador ya no es válida. Volvé a ingresar.";
  return "No se pudo completar la operación. No se guardó ningún cambio.";
}

export function InternalReports({ currentUserId }: { currentUserId: string }) {
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void fetch("/api/admin/internal-reports", { cache: "no-store" })
      .then(async (response) => {
        const body = (await response.json().catch(() => ({}))) as {
          reports?: Report[];
          error?: string;
        };
        if (!response.ok) throw new Error(body.error);
        if (active) setReports(body.reports ?? []);
      })
      .catch((cause: unknown) => {
        if (active) setError(reportError(cause instanceof Error ? cause.message : undefined));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    const form = event.currentTarget;
    const data = new FormData(form);
    try {
      const response = await fetch("/api/admin/internal-reports", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: data.get("category"),
          priority: data.get("priority"),
          title: data.get("title"),
          description: data.get("description"),
        }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        report?: Report;
        error?: string;
      };
      if (!response.ok || !body.report) throw new Error(body.error);
      setReports((current) => [body.report!, ...current].slice(0, 100));
      form.reset();
      setSuccess("Reporte enviado. Ya aparece en el registro interno.");
    } catch (cause) {
      setError(reportError(cause instanceof Error ? cause.message : undefined));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,0.9fr),minmax(0,1.1fr)]">
      <form onSubmit={submit} className="min-w-0 space-y-4 rounded-2xl border border-line bg-card p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand/15 text-brand-300">
            <Bug className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="font-semibold text-ink">Reportar un problema</h2>
            <p className="mt-1 text-sm leading-relaxed text-fog">Describí qué pasó, dónde lo viste y qué esperabas que ocurriera. No incluyas contraseñas ni datos sensibles.</p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="min-w-0 text-sm font-medium text-mist">
            Área
            <select name="category" defaultValue="sistema" className="mt-1.5 min-h-11 w-full min-w-0 rounded-xl border border-line bg-night-3 px-3 text-sm text-ink">
              {CATEGORIES.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
            </select>
          </label>
          <label className="min-w-0 text-sm font-medium text-mist">
            Prioridad
            <select name="priority" defaultValue="normal" className="mt-1.5 min-h-11 w-full min-w-0 rounded-xl border border-line bg-night-3 px-3 text-sm text-ink">
              {PRIORITIES.map(([value, label]) => <option value={value} key={value}>{label}</option>)}
            </select>
          </label>
        </div>
        <label className="block min-w-0 text-sm font-medium text-mist">
          Título
          <input name="title" required minLength={4} maxLength={140} placeholder="Ej.: No aparece el cobro en el historial" className="mt-1.5 min-h-11 w-full min-w-0 rounded-xl border border-line bg-night-3 px-3 text-sm text-ink placeholder:text-fog/70" />
        </label>
        <label className="block min-w-0 text-sm font-medium text-mist">
          Descripción
          <textarea name="description" required minLength={10} maxLength={3000} rows={5} placeholder="Pasos para reproducirlo, resultado que obtuviste y resultado esperado…" className="mt-1.5 min-h-32 w-full min-w-0 resize-y rounded-xl border border-line bg-night-3 px-3 py-2.5 text-sm leading-relaxed text-ink placeholder:text-fog/70" />
          <span className="mt-1 block text-xs font-normal text-fog">Entre 10 y 3000 caracteres.</span>
        </label>
        {error ? <p role="alert" className="rounded-xl border border-alert/30 bg-alert/[0.06] px-3 py-2.5 text-sm text-alert">{error}</p> : null}
        {success ? <p role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/[0.06] px-3 py-2.5 text-sm text-emerald-300">{success}</p> : null}
        <button type="submit" disabled={submitting} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-onbrand transition hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-60">
          {submitting ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <Send className="size-4" aria-hidden="true" />}
          {submitting ? "Enviando…" : "Enviar reporte"}
        </button>
      </form>

      <section className="min-w-0 rounded-2xl border border-line bg-card p-5 sm:p-6" aria-labelledby="reports-list-title">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 id="reports-list-title" className="font-semibold text-ink">Reportes recientes</h2>
            <p className="mt-1 text-sm text-fog">Visibles para administradores con verificación en dos pasos.</p>
          </div>
          <span className="shrink-0 rounded-full border border-line px-2.5 py-1 text-xs text-fog">{reports.length}</span>
        </div>
        <div className="mt-4 space-y-3">
          {loading ? <p className="py-8 text-center text-sm text-fog">Cargando reportes…</p> : null}
          {!loading && error && reports.length === 0 ? <p role="alert" className="py-8 text-center text-sm text-alert">{error}</p> : null}
          {!loading && !error && reports.length === 0 ? <p className="py-8 text-center text-sm text-fog">Todavía no hay reportes. El primero que envíes aparecerá aquí.</p> : null}
          {reports.map((report) => (
            <article key={report.id} className="min-w-0 rounded-xl border border-line bg-paper p-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-fog">
                <span className="rounded-full border border-line px-2 py-0.5">{CATEGORIES.find(([value]) => value === report.category)?.[1] ?? "Otro"}</span>
                <span className="rounded-full border border-line px-2 py-0.5">Prioridad {report.priority}</span>
                <time dateTime={report.created_at} className="ml-auto">{new Date(report.created_at).toLocaleString("es-NI", { timeZone: "America/Managua", dateStyle: "medium", timeStyle: "short" })}</time>
              </div>
              <h3 className="mt-3 break-words font-semibold text-ink">{report.title}</h3>
              <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-mist">{report.description}</p>
              <p className="mt-3 flex items-center gap-1.5 break-all text-xs text-fog">
                <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                {report.created_by === currentUserId ? "Reportado por vos" : `Reportado por administrador · ${report.created_by.slice(0, 8)}`}
              </p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
