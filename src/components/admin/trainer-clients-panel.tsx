"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowUpRight,
  Award,
  CalendarCheck,
  ChevronRight,
  CircleAlert,
  Dumbbell,
  Ruler,
  Search,
  Sparkles,
  UserPlus,
  Users,
} from "lucide-react";
import { AdminEmpty } from "@/components/admin/admin-empty";
import type { Locale } from "@/i18n/config";
import type { TrainerRosterRow } from "@/lib/data/queries";
import {
  formatMeasuredAgo,
  needsMeasurementFollowUp,
  type TrainerFloorRow,
} from "@/lib/trainers/shift-control";

interface SearchResult {
  clientId: string;
  fullName: string;
  myStatus: string | null;
}

type Notice = { tone: "ok" | "error"; text: string } | null;
type PanelTab = "floor" | "personalized";
type FloorFilter = "today" | "needs-measure" | "all";
type PersonalFilter = "all" | "today" | "follow-up";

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

function normalizeLegacyRoster(rows: TrainerRosterRow[] | undefined): TrainerFloorRow[] {
  return (rows ?? []).map((r) => ({
    clientId: r.clientId,
    fullName: r.fullName,
    planName: null,
    visits30d: r.visits30d,
    visitedToday: r.visitedToday,
    lastMeasuredOn: null,
    isMyPersonalized: true,
    isAssigned: true,
  }));
}

/**
 * Vista del entrenador con dos pestañas separadas:
 *  1) Piso del gimnasio: todos los socios activos (sin contacto ni montos),
 *     con filtros rápidos «Hoy en sala», «Sin medir (30+ días)» y «Todos».
 *     En piso el entrenador consulta plan, asistencia, meta/rutina estándar y
 *     registra nuevas medidas.
 *  2) Mis personalizados: solo los socios con entrenamiento personal activo
 *     con este entrenador (rutina personalizada, metas y medidas según permisos).
 */
export function TrainerClientsPanel({
  initialFloor,
  initialRoster,
  todayLocal,
  searchEnabled,
  locale,
  defaultTab = "floor",
}: {
  initialFloor?: TrainerFloorRow[];
  /** Compatibilidad con llamadas previas; preferir `initialFloor`. */
  initialRoster?: TrainerRosterRow[];
  todayLocal?: string;
  searchEnabled: boolean;
  locale: Locale;
  defaultTab?: PanelTab;
}) {
  const router = useRouter();
  const today = todayLocal ?? new Date().toISOString().slice(0, 10);
  const allActive = useMemo(
    () => (initialFloor ? initialFloor : normalizeLegacyRoster(initialRoster)),
    [initialFloor, initialRoster],
  );
  const personalized = useMemo(
    () => allActive.filter((r) => r.isMyPersonalized),
    [allActive],
  );

  const [activeTab, setActiveTab] = useState<PanelTab>(defaultTab);
  const [floorFilter, setFloorFilter] = useState<FloorFilter>("today");
  const [personalFilter, setPersonalFilter] = useState<PersonalFilter>("all");
  const [listQuery, setListQuery] = useState("");
  const [query, setQuery] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice>(null);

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

  function refreshNow() {
    setRefreshing(true);
    router.refresh();
    setTimeout(() => setRefreshing(false), 800);
  }

  const todayFloorCount = useMemo(
    () => allActive.filter((r) => r.visitedToday).length,
    [allActive],
  );
  const needsMeasureCount = useMemo(
    () => allActive.filter((r) => needsMeasurementFollowUp(r.lastMeasuredOn, today)).length,
    [allActive, today],
  );
  const todayNeedsMeasureCount = useMemo(
    () =>
      allActive.filter(
        (r) => r.visitedToday && needsMeasurementFollowUp(r.lastMeasuredOn, today),
      ).length,
    [allActive, today],
  );
  const attendanceRate = allActive.length
    ? Math.round((todayFloorCount / allActive.length) * 100)
    : 0;

  const visibleRows = useMemo(() => {
    const q = listQuery.trim().toLocaleLowerCase("es");
    const source = activeTab === "floor" ? allActive : personalized;
    return source
      .filter((row) => !q || row.fullName.toLocaleLowerCase("es").includes(q))
      .filter((row) => {
        if (activeTab === "floor") {
          if (q) return true; // Al escribir un nombre, busca en todo el piso activo.
          if (floorFilter === "today") return row.visitedToday;
          if (floorFilter === "needs-measure") {
            return needsMeasurementFollowUp(row.lastMeasuredOn, today);
          }
          return true;
        }
        if (personalFilter === "today") return row.visitedToday;
        if (personalFilter === "follow-up") return row.visits30d === 0;
        return true;
      })
      .sort((a, b) => {
        if (activeTab === "floor") {
          // Priorizar socios presentes hoy y luego los que necesitan medición.
          if (a.visitedToday !== b.visitedToday) return a.visitedToday ? -1 : 1;
          const aDue = needsMeasurementFollowUp(a.lastMeasuredOn, today);
          const bDue = needsMeasurementFollowUp(b.lastMeasuredOn, today);
          if (aDue !== bDue) return aDue ? -1 : 1;
        }
        return a.fullName.localeCompare(b.fullName, "es");
      });
  }, [activeTab, allActive, personalized, listQuery, floorFilter, personalFilter, today]);

  async function call(
    payload: unknown,
  ): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; message: string }> {
    try {
      const response = await fetch("/api/trainer/access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
      if (!response.ok) {
        return { ok: false, message: (body?.message as string) ?? "No se pudo completar." };
      }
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
    setNotice({
      tone: "ok",
      text: `Pedido enviado para ${item.fullName}. Lo aprueba el administrador.`,
    });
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

      <section
        className="trainer-dashboard-hero relative isolate overflow-hidden rounded-[1.75rem] border border-brand/25 bg-gradient-to-br from-night via-card to-night p-5 shadow-[0_24px_70px_-38px_rgba(216,26,34,0.5)] sm:p-7 lg:p-8"
        aria-labelledby="mi-dia-titulo"
      >
        <div className="trainer-dashboard-glow pointer-events-none absolute top-[-6rem] left-[-5rem] z-0 size-72 rounded-full bg-brand/15 opacity-60 blur-3xl" />
        <div className="grid items-center gap-6 lg:grid-cols-[1.05fr_.95fr] lg:gap-8">
          <div className="relative z-10">
            <div className="flex flex-wrap items-center gap-3">
              <p className="inline-flex items-center gap-2 rounded-full border border-brand/25 bg-brand/10 px-3 py-1.5 text-[0.65rem] font-bold tracking-[0.14em] text-brand-300 uppercase">
                <Sparkles className="size-3.5" aria-hidden="true" /> Tu espacio de trabajo
              </p>
              <span className="text-xs font-medium capitalize text-mist">
                {new Intl.DateTimeFormat("es-NI", {
                  weekday: "long",
                  day: "numeric",
                  month: "long",
                  timeZone: "America/Managua",
                }).format(new Date())}
              </span>
            </div>
            <h2
              id="mi-dia-titulo"
              className="mt-4 max-w-xl text-3xl leading-tight font-black tracking-tight text-white sm:text-4xl lg:text-[2.7rem]"
            >
              {allActive.length > 0 ? (
                <>
                  Acompañá el <span className="text-brand-300">piso hoy.</span>
                </>
              ) : (
                <>
                  Tu próxima <span className="text-brand-300">gran rutina</span> empieza aquí.
                </>
              )}
            </h2>
            <p className="mt-3 max-w-xl text-sm leading-relaxed text-mist sm:text-[0.95rem]">
              En tu turno laboral acompañás y tomás medidas a todos los socios activos. Tus socios
              personalizados aparecen aparte para darles seguimiento en tu turno contrario.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <a
                href="#directorio-entrenador"
                onClick={() => {
                  setActiveTab("floor");
                  setFloorFilter("today");
                }}
                className="group inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-brand/20 transition duration-200 hover:-translate-y-0.5 hover:bg-brand-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-300"
              >
                <Users className="size-4" aria-hidden="true" /> Ver piso del gimnasio
                <ArrowUpRight
                  className="size-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                  aria-hidden="true"
                />
              </a>
              <a
                href="#directorio-entrenador"
                onClick={() => setActiveTab("personalized")}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm font-semibold text-white transition duration-200 hover:border-brand/40 hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-300"
              >
                <Award className="size-4 text-brand-300" aria-hidden="true" /> Mis personalizados (
                {personalized.length})
              </a>
            </div>
            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-white/10 pt-4 text-[0.75rem] text-mist">
              <span className="inline-flex items-center gap-2">
                <span
                  className="size-2 rounded-full bg-brand shadow-[0_0_12px_rgba(255,70,78,.8)]"
                  aria-hidden="true"
                />{" "}
                {todayFloorCount} {todayFloorCount === 1 ? "socio hoy en sala" : "socios hoy en sala"}
              </span>
              <span className="inline-flex items-center gap-2">
                <Ruler className="size-3.5 text-brand-300" aria-hidden="true" />{" "}
                {needsMeasureCount} sin medir (30+ días)
              </span>
            </div>
          </div>

          <div className="trainer-dashboard-photo relative aspect-[16/10] min-h-56 overflow-hidden rounded-2xl border border-white/10 bg-night-3 shadow-2xl sm:aspect-[16/9] lg:aspect-[5/4]">
            <Image
              src="/images/trainer-dashboard-hero.jpg"
              alt="Entrenador acompañando a una clienta durante un ejercicio de fuerza"
              fill
              priority
              sizes="(min-width: 1024px) 45vw, 100vw"
              className="trainer-dashboard-photo-image object-cover"
            />
            <div
              className="absolute inset-0 bg-gradient-to-t from-night via-night/15 to-night/5"
              aria-hidden="true"
            />
            <div className="absolute inset-x-4 bottom-4 rounded-2xl border border-white/15 bg-night/75 p-4 shadow-xl backdrop-blur-md sm:inset-x-5 sm:bottom-5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[0.65rem] font-bold tracking-[0.15em] text-brand-300 uppercase">
                    Asistencia en sala hoy
                  </p>
                  <p className="mt-1 text-sm font-semibold text-white">
                    {allActive.length > 0
                      ? `${todayFloorCount} de ${allActive.length} ${allActive.length === 1 ? "socio activo" : "socios activos"}`
                      : "Los socios activos aparecerán aquí"}
                  </p>
                </div>
                <span className="grid size-12 shrink-0 place-items-center rounded-full border border-brand/35 bg-brand/10 text-sm font-black tabular-nums text-white">
                  {attendanceRate}%
                </span>
              </div>
              <div
                className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10"
                role="img"
                aria-label={`${attendanceRate}% de socios activos asistieron hoy`}
              >
                <div
                  className="h-full rounded-full bg-gradient-to-r from-brand to-brand-300 transition-[width] duration-700"
                  style={{ width: `${attendanceRate}%` }}
                />
              </div>
            </div>
            <div className="absolute top-4 right-4 inline-flex items-center gap-2 rounded-full border border-white/15 bg-night/65 px-3 py-1.5 text-[0.65rem] font-semibold text-white shadow-lg backdrop-blur-md">
              <Dumbbell className="size-3.5 text-brand-300" aria-hidden="true" /> Piso y seguimiento
            </div>
          </div>
        </div>

        {todayNeedsMeasureCount > 0 ? (
          <div className="mt-6 flex items-start gap-3 rounded-2xl border border-brand/35 bg-brand/[0.09] p-4 sm:max-w-2xl">
            <CircleAlert className="mt-0.5 size-5 shrink-0 text-brand-300" aria-hidden="true" />
            <p className="text-[0.8125rem] leading-relaxed text-mist">
              <strong className="text-white">
                {todayNeedsMeasureCount}{" "}
                {todayNeedsMeasureCount === 1
                  ? "socio presente hoy lleva más de 30 días sin medirse"
                  : "socios presentes hoy llevan más de 30 días sin medirse"}
              </strong>{" "}
              (o aún no tienen primera medición). Aprovechá el saludo en sala para actualizar sus
              medidas y motivarlos.
            </p>
          </div>
        ) : null}
      </section>

      <section aria-label="Resumen de hoy" className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <SummaryCard icon={CalendarCheck} label="Hoy en sala" value={todayFloorCount} accent />
        <SummaryCard icon={Ruler} label="Sin medir (30+ días)" value={needsMeasureCount} />
        <SummaryCard icon={Award} label="Mis personalizados" value={personalized.length} />
        <SummaryCard icon={Users} label="Socios activos" value={allActive.length} />
      </section>

      <section
        id="directorio-entrenador"
        aria-labelledby="directorio-titulo"
        className="flex scroll-mt-24 flex-col gap-5"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[0.7rem] font-bold tracking-[0.14em] text-brand-300 uppercase">
              Seguimiento
            </p>
            <h2 id="directorio-titulo" className="mt-1 text-xl font-bold text-ink">
              {activeTab === "floor" ? "Piso del gimnasio" : "Mis personalizados"}
            </h2>
            <p className="mt-1 text-[0.8125rem] text-fog">
              {activeTab === "floor"
                ? "Solo se muestra nombre, plan (sin precios), asistencia y mediciones. No se muestran teléfonos, correos ni pagos."
                : "Socios con entrenamiento personal activo a tu cargo. Las sesiones 1-a-1 corresponden a tu turno contrario."}
            </p>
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

        {/* Pestañas principales */}
        <div
          role="tablist"
          aria-label="Cambiar vista de socios"
          className="inline-flex w-full flex-wrap gap-2 rounded-2xl border border-line bg-cloud p-1.5 sm:w-fit"
        >
          <button
            type="button"
            role="tab"
            id="tab-floor"
            aria-selected={activeTab === "floor"}
            aria-controls="panel-socios"
            onClick={() => {
              setActiveTab("floor");
              setListQuery("");
            }}
            className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-[0.8125rem] font-semibold transition-colors sm:flex-initial ${
              activeTab === "floor"
                ? "bg-brand text-white shadow-sm"
                : "text-mist hover:text-ink"
            }`}
          >
            <Users className="size-4" aria-hidden="true" />
            Piso del gimnasio
            <span
              className={`rounded-full px-2 py-0.5 text-[0.6875rem] tabular-nums ${
                activeTab === "floor" ? "bg-white/20 text-white" : "bg-card text-fog"
              }`}
            >
              {allActive.length}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            id="tab-personalized"
            aria-selected={activeTab === "personalized"}
            aria-controls="panel-socios"
            onClick={() => {
              setActiveTab("personalized");
              setListQuery("");
            }}
            className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-[0.8125rem] font-semibold transition-colors sm:flex-initial ${
              activeTab === "personalized"
                ? "bg-brand text-white shadow-sm"
                : "text-mist hover:text-ink"
            }`}
          >
            <Award className="size-4" aria-hidden="true" />
            Mis personalizados
            <span
              className={`rounded-full px-2 py-0.5 text-[0.6875rem] tabular-nums ${
                activeTab === "personalized" ? "bg-white/20 text-white" : "bg-card text-fog"
              }`}
            >
              {personalized.length}
            </span>
          </button>
        </div>

        <div
          id="panel-socios"
          role="tabpanel"
          aria-labelledby={activeTab === "floor" ? "tab-floor" : "tab-personalized"}
          className="flex flex-col gap-4"
        >
          {activeTab === "floor" && allActive.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-line bg-card px-5 py-8 text-center text-sm text-mist">
              Todavía no hay socios activos registrados en el gimnasio.
            </p>
          ) : activeTab === "personalized" && personalized.length === 0 ? (
            <div className="grid gap-4 rounded-2xl border border-dashed border-line bg-card p-5 sm:grid-cols-[auto_1fr] sm:items-center sm:p-6">
              <span className="grid size-14 place-items-center rounded-2xl bg-brand/10 text-brand">
                <Award className="size-7" aria-hidden="true" />
              </span>
              <div>
                <h3 className="font-semibold text-ink">Todavía no tenés socios personalizados</h3>
                <p className="mt-1 max-w-2xl text-[0.8125rem] leading-relaxed text-mist">
                  Cuando administración active un entrenamiento personal a tu cargo, ese socio
                  aparecerá aquí con acceso a rutina personalizada, metas y avisos de turno.
                </p>
                {searchEnabled ? (
                  <a
                    href="#pedir-acceso"
                    className="mt-3 inline-flex items-center gap-1 text-[0.8125rem] font-semibold text-brand-300 underline underline-offset-4"
                  >
                    Pedir asignación personalizada <ChevronRight className="size-4" aria-hidden="true" />
                  </a>
                ) : null}
              </div>
            </div>
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                <label className="relative block">
                  <span className="sr-only">
                    {activeTab === "floor"
                      ? "Buscar socio activo en piso"
                      : "Buscar entre mis personalizados"}
                  </span>
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fog"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={listQuery}
                    onChange={(event) => setListQuery(event.target.value)}
                    className="h-11 w-full rounded-xl border border-line bg-card pr-3 pl-10 text-sm text-ink placeholder:text-fog"
                    placeholder={
                      activeTab === "floor"
                        ? "Buscar por nombre en todo el piso…"
                        : "Buscar entre mis personalizados…"
                    }
                  />
                </label>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Filtrar socios">
                  {activeTab === "floor"
                    ? (
                        [
                          ["today", `Hoy en sala (${todayFloorCount})`],
                          ["needs-measure", `Sin medir · 30+ días (${needsMeasureCount})`],
                          ["all", `Todos (${allActive.length})`],
                        ] as const
                      ).map(([value, label]) => (
                        <button
                          key={value}
                          type="button"
                          aria-pressed={floorFilter === value}
                          onClick={() => setFloorFilter(value)}
                          className={`rounded-full border px-3 py-2 text-[0.75rem] font-semibold transition-colors ${
                            floorFilter === value
                              ? "border-brand bg-brand text-white"
                              : "border-line bg-card text-mist hover:border-brand/40 hover:text-ink"
                          }`}
                        >
                          {label}
                        </button>
                      ))
                    : (
                        [
                          ["all", "Todos"],
                          ["today", "Asistieron hoy"],
                          ["follow-up", "Sin visitas · 30 días"],
                        ] as const
                      ).map(([value, label]) => (
                        <button
                          key={value}
                          type="button"
                          aria-pressed={personalFilter === value}
                          onClick={() => setPersonalFilter(value)}
                          className={`rounded-full border px-3 py-2 text-[0.75rem] font-semibold transition-colors ${
                            personalFilter === value
                              ? "border-brand bg-brand text-white"
                              : "border-line bg-card text-mist hover:border-brand/40 hover:text-ink"
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                </div>
              </div>

              {visibleRows.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-line bg-card px-5 py-8 text-center">
                  <p className="text-sm text-mist">
                    {activeTab === "floor" && floorFilter === "today" && !listQuery.trim()
                      ? "Todavía no hay socios con entrada registrada hoy."
                      : "No hay socios que coincidan con esta búsqueda o filtro."}
                  </p>
                  {activeTab === "floor" && floorFilter === "today" && !listQuery.trim() ? (
                    <div className="mt-4 flex flex-wrap justify-center gap-2">
                      {needsMeasureCount > 0 ? (
                        <button
                          type="button"
                          onClick={() => setFloorFilter("needs-measure")}
                          className="h-9 rounded-full border border-brand/40 bg-brand/10 px-4 text-[0.75rem] font-semibold text-brand-300 hover:border-brand"
                        >
                          Ver sin medir 30+ días ({needsMeasureCount})
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => setFloorFilter("all")}
                        className="h-9 rounded-full border border-line bg-cloud px-4 text-[0.75rem] font-semibold text-mist hover:text-ink"
                      >
                        Ver todos los activos ({allActive.length})
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : (
                <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {visibleRows.map((row) => {
                    const pct = Math.min(100, Math.round((row.visits30d / MAX_VISITS_BAR) * 100));
                    const measureDue = needsMeasurementFollowUp(row.lastMeasuredOn, today);
                    return (
                      <li key={row.clientId}>
                        <Link
                          href={`/${locale}/panel/progreso/${row.clientId}`}
                          className="group flex h-full flex-col gap-3.5 rounded-2xl border border-line bg-card p-5 transition hover:-translate-y-0.5 hover:border-brand/50 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                        >
                          <div className="flex items-start gap-3">
                            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-brand/10 text-[0.875rem] font-bold text-brand">
                              {initials(row.fullName)}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-[0.9375rem] font-semibold text-ink">
                                {row.fullName}
                              </p>
                              <div className="mt-1 flex flex-wrap gap-1.5">
                                {row.visitedToday ? (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-brand/10 px-2 py-0.5 text-[0.6875rem] font-semibold text-brand-300">
                                    <CalendarCheck className="size-3" aria-hidden="true" /> Hoy en sala
                                  </span>
                                ) : (
                                  <span className="inline-flex rounded-full bg-cloud px-2 py-0.5 text-[0.6875rem] font-semibold text-fog">
                                    Sin entrada hoy
                                  </span>
                                )}
                                {row.isMyPersonalized && activeTab === "floor" ? (
                                  <span className="inline-flex items-center gap-1 rounded-full border border-brand/35 bg-brand/[0.08] px-2 py-0.5 text-[0.6875rem] font-semibold text-ink">
                                    <Award className="size-3 text-brand" aria-hidden="true" /> Personalizado
                                  </span>
                                ) : null}
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-[0.75rem]">
                            <span className="truncate text-fog">
                              Plan:{" "}
                              <strong className="font-semibold text-mist">
                                {row.planName ?? "Sin plan"}
                              </strong>
                            </span>
                            <span
                              className={
                                measureDue
                                  ? "inline-flex items-center gap-1 font-semibold text-brand-300"
                                  : "inline-flex items-center gap-1 text-mist"
                              }
                            >
                              <Ruler className="size-3" aria-hidden="true" />
                              {formatMeasuredAgo(row.lastMeasuredOn, today)}
                            </span>
                          </div>

                          <div>
                            <div className="flex items-baseline justify-between gap-2 text-[0.75rem] text-mist">
                              <span>Visitas · últimos 30 días</span>
                              <span className="shrink-0 font-semibold text-ink">
                                {row.visits30d} {row.visits30d === 1 ? "visita" : "visitas"}
                              </span>
                            </div>
                            <div
                              className="mt-1.5 h-2 overflow-hidden rounded-full bg-cloud"
                              role="img"
                              aria-label={`${row.visits30d} visitas en 30 días`}
                            >
                              <div
                                className="h-full rounded-full bg-brand"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>

                          <span className="mt-auto inline-flex items-center gap-1 text-[0.75rem] font-bold text-brand-300">
                            {row.isMyPersonalized ? "Abrir ficha personalizada" : "Abrir ficha y medir"}{" "}
                            <ChevronRight
                              className="size-4 transition-transform group-hover:translate-x-1"
                              aria-hidden="true"
                            />
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          )}
        </div>
      </section>

      <section
        id="pedir-acceso"
        aria-labelledby="pedir-titulo"
        className="flex scroll-mt-24 flex-col gap-3 rounded-2xl border border-line bg-cloud/50 p-5"
      >
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-brand/10 text-brand">
            <UserPlus className="size-5" aria-hidden />
          </span>
          <div>
            <h2 id="pedir-titulo" className="text-[1rem] font-semibold text-ink">
              Pedir asignación personalizada
            </h2>
            <p className="text-[0.8125rem] text-mist">
              Si un socio contrató entrenamiento personal aparte con vos, pedilo aquí para que
              administración lo apruebe y active sus permisos.
            </p>
          </div>
        </div>

        {!searchEnabled ? (
          <p className="rounded-xl border border-line bg-card px-4 py-3 text-[0.8125rem] text-mist">
            El administrador desactivó por ahora las solicitudes desde este panel. Pedile que te
            asigne al socio personalizado desde Administración.
          </p>
        ) : (
          <>
            <form onSubmit={search} className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <label className="flex w-full max-w-sm flex-col gap-1.5 text-[0.75rem] font-semibold text-fog">
                Nombre del socio (mínimo 3 letras)
                <span className="relative">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fog"
                    aria-hidden
                  />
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
                  text="No encontramos socios activos con ese nombre."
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
                      <li
                        key={item.clientId}
                        className="flex items-center justify-between gap-3 rounded-xl border border-line bg-card p-4"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-[0.875rem] font-semibold text-ink">
                            {item.fullName}
                          </p>
                          {item.myStatus ? (
                            <p className="text-[0.75rem] text-fog">
                              {STATUS_TEXT[item.myStatus] ?? item.myStatus}
                            </p>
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
    <div className="trainer-summary-card flex flex-col gap-3 rounded-2xl border border-line bg-card p-4 shadow-[0_14px_38px_-32px_rgba(0,0,0,0.8)]">
      <span
        className={
          accent
            ? "grid size-9 place-items-center rounded-xl bg-brand text-white"
            : "grid size-9 place-items-center rounded-xl bg-brand/10 text-brand"
        }
      >
        <Icon className="size-4.5" aria-hidden />
      </span>
      <div>
        <p className="text-[1.625rem] leading-none font-bold text-ink tabular-nums">{value}</p>
        <p className="mt-1 text-[0.75rem] text-mist">{label}</p>
      </div>
    </div>
  );
}
