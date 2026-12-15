"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { AdminEmpty } from "@/components/admin/admin-empty";
import Link from "next/link";
import {
  Activity,
  CalendarCheck,
  ChevronRight,
  CircleAlert,
  Search,
  Sparkles,
  UserPlus,
  Users,
} from "lucide-react";
import type { Locale } from "@/i18n/config";
import type { TrainerRosterRow } from "@/lib/data/queries";

interface SearchResult {
  clientId: string;
  fullName: string;
  myStatus: string | null;
}

type Notice = { tone: "ok" | "error"; text: string } | null;

const STATUS_TEXT: Record<string, string> = {
  pending: "Pedido enviado. Espera la aprobación del administrador.",
  approved: "Asignado a vos.",
};

const MAX_VISITS_BAR = 30;

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

/**
 * Vista del entrenador: resumen de sus clientes, tarjetas con asistencia reciente
 * y, si el administrador lo permite, búsqueda por nombre para pedir acceso.
 * Sin teléfono, correo ni notas: la base ya no los entrega.
 */
export function TrainerClientsPanel({
  initialRoster,
  searchEnabled,
  locale,
}: {
  initialRoster: TrainerRosterRow[];
  searchEnabled: boolean;
  locale: Locale;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [rosterQuery, setRosterQuery] = useState("");
  const [rosterFilter, setRosterFilter] = useState<"all" | "today" | "follow-up">("all");
  // Las asignaciones y aprobaciones del administrador aparecen al volver a la pantalla, sin recargar a mano.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [router]);
  const [refreshing, setRefreshing] = useState(false);
  function refreshNow() {
    setRefreshing(true);
    router.refresh();
    setTimeout(() => setRefreshing(false), 800);
  }
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);

  const attendedToday = initialRoster.filter((r) => r.visitedToday).length;
  const totalVisits = initialRoster.reduce((sum, r) => sum + r.visits30d, 0);
  const followUpClients = initialRoster.filter((r) => r.visits30d === 0);
  const averageVisits = initialRoster.length ? Math.round((totalVisits / initialRoster.length) * 10) / 10 : 0;
  const filteredRoster = [...initialRoster]
    .filter((row) => row.fullName.toLocaleLowerCase("es").includes(rosterQuery.trim().toLocaleLowerCase("es")))
    .filter((row) => {
      if (rosterFilter === "today") return row.visitedToday;
      if (rosterFilter === "follow-up") return row.visits30d === 0;
      return true;
    })
    .sort((a, b) => a.fullName.localeCompare(b.fullName, "es"));

  async function call(payload: unknown): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; message: string }> {
    try {
      const response = await fetch("/api/trainer/access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
      if (!response.ok) return { ok: false, message: (body?.message as string) ?? "No se pudo completar." };
      return { ok: true, body: body ?? {} };
    } catch {
      return { ok: false, message: "Sin conexión. Intentá de nuevo." };
    }
  }

  async function search(e: FormEvent) {
    e.preventDefault();
    const q = query.trim();
    if (q.length < 3) {
      setNotice({ tone: "error", text: "Escribí al menos 3 letras del nombre." });
      return;
    }
    setBusy("search");
    setNotice(null);
    const result = await call({ action: "search", query: q });
    setBusy(null);
    if (!result.ok) {
      setResults(null);
      setNotice({ tone: "error", text: result.message });
      return;
    }
    setResults((result.body.results as SearchResult[]) ?? []);
  }

  async function request(item: SearchResult) {
    setBusy(item.clientId);
    setNotice(null);
    const result = await call({ action: "request", clientId: item.clientId });
    setBusy(null);
    if (!result.ok) {
      setNotice({ tone: "error", text: result.message });
      return;
    }
    setResults((prev) =>
      (prev ?? []).map((r) => (r.clientId === item.clientId ? { ...r, myStatus: "pending" } : r)),
    );
    setNotice({ tone: "ok", text: `Pedido enviado para ${item.fullName}. Lo aprueba el administrador.` });
  }

  return (
    <div className="flex flex-col gap-8">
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

      <section className="overflow-hidden rounded-3xl border border-brand/20 bg-gradient-to-br from-card via-card to-brand/10 p-5 sm:p-7" aria-labelledby="mi-dia-titulo">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="max-w-2xl">
            <p className="flex items-center gap-2 text-[0.7rem] font-bold tracking-[0.16em] text-brand-300 uppercase">
              <Sparkles className="size-4" aria-hidden="true" /> Tu espacio de trabajo
            </p>
            <h2 id="mi-dia-titulo" className="mt-2 text-2xl font-bold text-ink sm:text-3xl">
              {initialRoster.length > 0 ? "Tu día empieza aquí" : "Bienvenido a tu panel de entrenador"}
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-mist">
              {initialRoster.length > 0
                ? "Revisá quién asistió hoy, acompañá a tus clientes y detectá a quién conviene dar seguimiento."
                : "Cuando te asignen clientes, verás aquí su asistencia y progreso. Mientras tanto, podés solicitar acceso a un cliente."}
            </p>
          </div>
          <div className="rounded-2xl border border-line bg-paper/70 px-4 py-3 text-right">
            <p className="text-[0.65rem] font-semibold tracking-[0.12em] text-fog uppercase">Hoy</p>
            <p className="mt-1 text-sm font-bold text-ink">
              {new Intl.DateTimeFormat("es-NI", {
                weekday: "long",
                day: "numeric",
                month: "long",
                timeZone: "America/Managua",
              }).format(new Date())}
            </p>
          </div>
        </div>
        {followUpClients.length > 0 ? (
          <div className="mt-5 flex items-start gap-3 rounded-2xl border border-amber-400/25 bg-amber-400/[0.07] p-4">
            <CircleAlert className="mt-0.5 size-5 shrink-0 text-amber-300" aria-hidden="true" />
            <p className="text-[0.8125rem] leading-relaxed text-mist">
              <strong className="text-ink">{followUpClients.length} {followUpClients.length === 1 ? "cliente sin visitas registradas" : "clientes sin visitas registradas"}</strong> en los últimos 30 días. Podés revisar sus fichas y darles seguimiento.
            </p>
          </div>
        ) : null}
      </section>

      <section aria-label="Resumen de hoy y actividad reciente" className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <SummaryCard icon={Users} label="Clientes asignados" value={initialRoster.length} />
        <SummaryCard icon={CalendarCheck} label="Asistieron hoy" value={attendedToday} accent />
        <SummaryCard icon={Activity} label="Visitas en 30 días" value={totalVisits} />
        <SummaryCard icon={CircleAlert} label="Para dar seguimiento" value={followUpClients.length} />
      </section>

      <section aria-labelledby="asignados-titulo" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[0.7rem] font-bold tracking-[0.14em] text-brand-300 uppercase">Tu equipo</p>
            <h2 id="asignados-titulo" className="mt-1 text-xl font-bold text-ink">Mis clientes</h2>
            <p className="mt-1 text-[0.8125rem] text-fog">Abrí una ficha para revisar asistencia, medidas, metas y rutina.</p>
          </div>
          <button
            type="button"
            onClick={refreshNow}
            disabled={refreshing}
            className="h-9 rounded-xl border border-line bg-card px-3 text-[0.75rem] font-semibold text-mist transition-colors hover:border-brand/40 hover:text-ink disabled:opacity-50"
          >
            {refreshing ? "Actualizando…" : "Actualizar lista"}
          </button>
        </div>

        {initialRoster.length === 0 ? (
          <div className="grid gap-4 rounded-2xl border border-dashed border-line bg-card p-5 sm:grid-cols-[auto_1fr] sm:items-center sm:p-6">
            <span className="grid size-14 place-items-center rounded-2xl bg-brand/10 text-brand">
              <Users className="size-7" aria-hidden="true" />
            </span>
            <div>
              <h3 className="font-semibold text-ink">Tu lista aparecerá aquí</h3>
              <p className="mt-1 max-w-2xl text-[0.8125rem] leading-relaxed text-mist">
                El administrador debe asignarte clientes. También podés enviar una solicitud desde “Pedir acceso”; solo verás información de clientes aprobados para vos.
              </p>
              {searchEnabled ? (
                <a href="#pedir-acceso" className="mt-3 inline-flex items-center gap-1 text-[0.8125rem] font-semibold text-brand-300 underline underline-offset-4">
                  Buscar un cliente <ChevronRight className="size-4" aria-hidden="true" />
                </a>
              ) : null}
            </div>
          </div>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
              <label className="relative block">
                <span className="sr-only">Buscar entre mis clientes</span>
                <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fog" aria-hidden="true" />
                <input
                  type="search"
                  value={rosterQuery}
                  onChange={(event) => setRosterQuery(event.target.value)}
                  className="h-11 w-full rounded-xl border border-line bg-card pr-3 pl-10 text-sm text-ink placeholder:text-fog"
                  placeholder="Buscar un cliente asignado…"
                />
              </label>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar clientes">
                {([
                  ["all", "Todos"],
                  ["today", "Asistieron hoy"],
                  ["follow-up", "Sin visitas · 30 días"],
                ] as const).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={rosterFilter === value}
                    onClick={() => setRosterFilter(value)}
                    className={`rounded-full border px-3 py-2 text-[0.7rem] font-semibold transition-colors ${rosterFilter === value ? "border-brand bg-brand text-white" : "border-line bg-card text-mist hover:border-brand/40 hover:text-ink"}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {filteredRoster.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-line bg-card px-5 py-8 text-center text-sm text-mist">
                No hay clientes que coincidan con esta búsqueda o filtro.
              </p>
            ) : (
              <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {filteredRoster.map((row) => {
                  const pct = Math.min(100, Math.round((row.visits30d / MAX_VISITS_BAR) * 100));
                  return (
                    <li key={row.clientId}>
                      <Link href={`/${locale}/panel/progreso/${row.clientId}`} className="group flex h-full flex-col gap-4 rounded-2xl border border-line bg-card p-5 transition hover:-translate-y-0.5 hover:border-brand/50 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
                        <div className="flex items-center gap-3">
                          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-brand/10 text-[0.875rem] font-bold text-brand">
                            {initials(row.fullName)}
                          </span>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-[0.9375rem] font-semibold text-ink">{row.fullName}</p>
                            {row.visitedToday ? (
                              <span className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-brand/10 px-2 py-0.5 text-[0.6875rem] font-semibold text-brand">
                                <CalendarCheck className="size-3" aria-hidden="true" /> Asistió hoy
                              </span>
                            ) : (
                              <span className="mt-0.5 inline-flex rounded-full bg-cloud px-2 py-0.5 text-[0.6875rem] font-semibold text-fog">
                                Sin asistencia hoy
                              </span>
                            )}
                          </div>
                        </div>
                        <div>
                          <div className="flex items-baseline justify-between gap-2 text-[0.75rem] text-mist">
                            <span>Visitas · últimos 30 días</span>
                            <span className="shrink-0 font-semibold text-ink">
                              {row.visits30d} {row.visits30d === 1 ? "visita" : "visitas"}
                            </span>
                          </div>
                          <div className="mt-2 h-2 overflow-hidden rounded-full bg-cloud" role="img" aria-label={`${row.visits30d} visitas en 30 días`}>
                            <div className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                        <span className="mt-auto inline-flex items-center gap-1 text-[0.75rem] font-bold text-brand-300">
                          Abrir ficha <ChevronRight className="size-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </section>

      <section id="pedir-acceso" aria-labelledby="pedir-titulo" className="flex scroll-mt-24 flex-col gap-3 rounded-2xl border border-line bg-cloud/50 p-5">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-brand/10 text-brand">
            <UserPlus className="size-5" aria-hidden />
          </span>
          <div>
            <h2 id="pedir-titulo" className="text-[1rem] font-semibold text-ink">
              Pedir acceso a otro cliente
            </h2>
            <p className="text-[0.8125rem] text-mist">El administrador revisa cada pedido antes de asignarlo.</p>
          </div>
        </div>

        {!searchEnabled ? (
          <p className="rounded-xl border border-line bg-card px-4 py-3 text-[0.8125rem] text-mist">
            El administrador desactivó por ahora la búsqueda de clientes. Si lo necesitás, pedile que la active.
          </p>
        ) : (
          <>
            <form onSubmit={search} className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <label className="flex w-full max-w-sm flex-col gap-1.5 text-[0.75rem] font-semibold text-fog">
                Nombre del cliente (mínimo 3 letras)
                <span className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fog" aria-hidden />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    className="h-10 w-full rounded-xl border border-line bg-card pr-3 pl-9 text-[0.875rem] text-ink"
                    placeholder="Ej.: Ana"
                    maxLength={60}
                  />
                </span>
              </label>
              <button
                type="submit"
                disabled={busy === "search"}
                className="h-10 rounded-xl bg-brand px-5 text-[0.875rem] font-semibold text-white disabled:opacity-50"
              >
                Buscar
              </button>
            </form>

            {results ? (
              results.length === 0 ? (
                <AdminEmpty
                  inset
                  text="No encontramos clientes activos con ese nombre."
                  action={{
                    label: "Limpiar búsqueda",
                    onClick: () => {
                      setQuery("");
                      setResults(null);
                    },
                  }}
                />
              ) : (
                <ul className="grid gap-3 sm:grid-cols-2">
                  {results.map((item) => {
                    const done = item.myStatus === "pending" || item.myStatus === "approved";
                    return (
                      <li key={item.clientId} className="flex items-center justify-between gap-3 rounded-xl border border-line bg-card p-4">
                        <div className="min-w-0">
                          <p className="truncate text-[0.875rem] font-semibold text-ink">{item.fullName}</p>
                          {item.myStatus ? (
                            <p className="text-[0.75rem] text-fog">{STATUS_TEXT[item.myStatus] ?? item.myStatus}</p>
                          ) : null}
                        </div>
                        {done ? null : (
                          <button
                            type="button"
                            disabled={busy === item.clientId}
                            onClick={() => request(item)}
                            className="h-9 shrink-0 rounded-lg border border-brand px-3 text-[0.8125rem] font-semibold text-brand disabled:opacity-50"
                          >
                            Pedir acceso
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )
            ) : null}
          </>
        )}
      </section>
    </div>
  );
}

function SummaryCard({
  icon: Icon,
  label,
  value,
  accent = false,
}: {
  icon: typeof Users;
  label: string;
  value: number;
  accent?: boolean;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-4">
      <span className={accent ? "grid size-9 place-items-center rounded-xl bg-brand text-white" : "grid size-9 place-items-center rounded-xl bg-brand/10 text-brand"}>
        <Icon className="size-4.5" aria-hidden />
      </span>
      <div>
        <p className="text-[1.625rem] leading-none font-bold text-ink tabular-nums">{value}</p>
        <p className="mt-1 text-[0.75rem] text-mist">{label}</p>
      </div>
    </div>
  );
}
