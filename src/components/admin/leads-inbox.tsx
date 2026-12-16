"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CalendarClock,
  Loader2,
  Mail,
  MailCheck,
  MessageCircle,
  Phone,
  RefreshCw,
  UserPlus,
} from "lucide-react";
import { useApp } from "@/components/providers/app-provider";
import { useDictionary } from "@/components/providers/dictionary-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDateNumeric } from "@/lib/schedule";
import { cn } from "@/lib/utils";

type Lead = {
  id: string;
  full_name: string;
  phone: string;
  email: string | null;
  source: string;
  interest: string | null;
  status: string;
  notes: string;
  next_follow_up: string | null;
  invited_at?: string | null;
  created_at: string;
};

type StatusKey =
  | "nuevo"
  | "contactado"
  | "interesado"
  | "visitado"
  | "cliente"
  | "descartado";

const STATUS_KEYS: StatusKey[] = [
  "nuevo",
  "contactado",
  "interesado",
  "visitado",
  "cliente",
  "descartado",
];

const ACTIVE_STATUSES: StatusKey[] = [
  "nuevo",
  "contactado",
  "interesado",
  "visitado",
];

interface Props {
  isDemo: boolean;
  /** Mantiene el badge de la pestaña al día tras cada cambio. */
  onPendingChange: (pending: number) => void;
}

function waNumber(phone: string) {
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("505")) return digits;
  if (digits.length === 8) return `505${digits}`;
  return digits;
}

/**
 * Bandeja de interesados (Módulo Ventas): pipeline por estados, fecha de
 * seguimiento con badge de «pendiente de hoy», notas, botón de WhatsApp y
 * «convertir a cliente» (reutiliza el CRM existente). Todo vive en el panel;
 * los datos salen de /api/admin/leads con la sesión del personal.
 */
export function LeadsInbox({ isDemo, onPendingChange }: Props) {
  const { dict, locale } = useDictionary();
  const { toast } = useApp();
  const L = dict.admin.leads;

  const [leads, setLeads] = useState<Lead[]>([]);
  // En demo no hay nada que cargar: el estado inicial ya lo sabe.
  const [loading, setLoading] = useState(!isDemo);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<StatusKey | "all">("all");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [invitingId, setInvitingId] = useState<string | null>(null);

  const computePending = useCallback((rows: Lead[]) => {
    const today = new Date().toISOString().slice(0, 10);
    return rows.filter(
      (lead) =>
        lead.next_follow_up != null &&
        lead.next_follow_up <= today &&
        ACTIVE_STATUSES.includes(lead.status as StatusKey),
    ).length;
  }, []);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/leads", { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as { leads: Lead[] };
      setLeads(data.leads);
      setFailed(false);
      onPendingChange(computePending(data.leads));
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [computePending, onPendingChange]);

  useEffect(() => {
    if (isDemo) return;
    let alive = true;
    fetch("/api/admin/leads", { cache: "no-store" })
      .then((res) =>
        res.ok
          ? (res.json() as Promise<{ leads: Lead[] }>)
          : Promise.reject(new Error(String(res.status))),
      )
      .then((data) => {
        if (!alive) return;
        setLeads(data.leads);
        setFailed(false);
        onPendingChange(computePending(data.leads));
      })
      .catch(() => {
        if (alive) setFailed(true);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [isDemo, onPendingChange, computePending]);

  async function postAction(body: Record<string, unknown>): Promise<boolean> {
    try {
      const res = await fetch("/api/admin/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      return res.ok;
    } catch {
      return false;
    }
  }

  async function changeStatus(lead: Lead, status: StatusKey) {
    setBusyId(lead.id);
    const ok = await postAction({
      action: "status",
      id: lead.id,
      status,
      nextFollowUp: lead.next_follow_up,
      notes: lead.notes,
    });
    setBusyId(null);
    if (!ok) {
      toast(L.saveFailed, "error");
      return;
    }
    await refresh();
  }

  async function changeFollowUp(lead: Lead, value: string) {
    setBusyId(lead.id);
    const ok = await postAction({
      action: "status",
      id: lead.id,
      status: lead.status,
      nextFollowUp: value || null,
      clearFollowUp: !value,
      notes: lead.notes,
    });
    setBusyId(null);
    if (!ok) {
      toast(L.saveFailed, "error");
      return;
    }
    await refresh();
  }

  async function saveNotes(lead: Lead, notes: string) {
    setBusyId(lead.id);
    const ok = await postAction({
      action: "status",
      id: lead.id,
      status: lead.status,
      nextFollowUp: lead.next_follow_up,
      notes,
    });
    setBusyId(null);
    if (!ok) {
      toast(L.saveFailed, "error");
      return;
    }
    toast(L.saved, "success");
    await refresh();
  }

  async function sendInvite(lead: Lead) {
    if (!lead.email) return;
    setInvitingId(lead.id);
    setBusyId(lead.id);
    try {
      const res = await fetch("/api/admin/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "invite", id: lead.id }),
      });
      if (res.ok) {
        toast(L.inviteSent, "success");
        await refresh();
        return;
      }
      const data = (await res.json().catch(() => null)) as { error?: string } | null;
      if (res.status === 409 || data?.error === "ALREADY_REGISTERED") {
        toast(L.inviteAlreadyRegistered, "error");
      } else if (res.status === 429 || data?.error === "RATE_LIMIT") {
        toast(L.inviteRateLimited, "error");
      } else if (data?.error === "INVITE_UNCONFIGURED") {
        toast(L.inviteUnconfigured, "error");
      } else {
        toast(L.inviteFailed, "error");
      }
    } catch {
      toast(L.inviteFailed, "error");
    } finally {
      setInvitingId(null);
      setBusyId(null);
    }
  }

  async function convert(lead: Lead) {
    setBusyId(lead.id);
    try {
      const res = await fetch("/api/admin/clients", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create",
          name: lead.full_name,
          phone: lead.phone,
          email: lead.email ?? "",
          plan: "",
          confirmDuplicate: false,
        }),
      });
      if (res.ok || res.status === 409) {
        // 409 = ya tenía ficha: el lead igual pasa a «cliente».
        await postAction({
          action: "status",
          id: lead.id,
          status: "cliente",
          nextFollowUp: lead.next_follow_up,
          clearFollowUp: true,
          notes: lead.notes,
        });
        toast(res.ok ? L.converted : L.alreadyClient, "success");
        await refresh();
      } else {
        toast(L.convertFailed, "error");
      }
    } catch {
      toast(L.convertFailed, "error");
    } finally {
      setBusyId(null);
    }
  }

  if (isDemo) {
    return (
      <p className="rounded-2xl border border-line bg-card px-5 py-14 text-center text-[0.875rem] text-fog">
        {dict.admin.demoNotice}
      </p>
    );
  }

  if (loading) {
    return (
      <p
        role="status"
        className="flex items-center justify-center gap-2 rounded-2xl border border-line bg-card px-5 py-14 text-[0.875rem] text-fog"
      >
        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        {L.loading}
      </p>
    );
  }

  if (failed) {
    return (
      <div className="rounded-2xl border border-line bg-card px-5 py-10 text-center">
        <p className="text-[0.875rem] text-fog">{L.error}</p>
        <Button
          variant="outline"
          size="sm"
          className="mt-4"
          onClick={() => {
            setLoading(true);
            void refresh();
          }}
        >
          <RefreshCw className="size-4" aria-hidden="true" />
          {L.save}
        </Button>
      </div>
    );
  }

  const visible =
    filter === "all" ? leads : leads.filter((lead) => lead.status === filter);
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="display-xl text-[1.5rem] leading-none text-ink">
          {L.title}
          <span className="ml-2 text-[0.875rem] font-normal text-fog">
            ({leads.length})
          </span>
        </h2>
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setLoading(true);
            void refresh();
          }}
          aria-label={L.title}
        >
          <RefreshCw className="size-4" aria-hidden="true" />
        </Button>
      </header>

      {/* Filtros por estado */}
      <div
        className="flex flex-wrap gap-2"
        role="group"
        aria-label={L.title}
      >
        {(["all", ...STATUS_KEYS] as const).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            aria-pressed={filter === key}
            className={cn(
              "rounded-full border px-3 py-1.5 text-[0.75rem] font-semibold transition-colors",
              filter === key
                ? "border-brand bg-brand text-onbrand"
                : "border-line text-mist hover:border-brand/50 hover:text-ink",
            )}
          >
            {key === "all" ? L.all : L.status[key]}
          </button>
        ))}
      </div>

      {visible.length === 0 ? (
        <p className="rounded-2xl border border-line bg-card px-5 py-14 text-center text-[0.875rem] text-fog">
          {L.empty}
        </p>
      ) : (
        visible.map((lead) => {
          const statusKey = STATUS_KEYS.includes(lead.status as StatusKey)
            ? (lead.status as StatusKey)
            : "nuevo";
          const dueToday =
            lead.next_follow_up != null &&
            lead.next_follow_up <= today &&
            ACTIVE_STATUSES.includes(statusKey);
          const busy = busyId === lead.id;

          return (
            <article
              key={lead.id}
              className={cn(
                "rounded-2xl border bg-card p-5 transition-colors",
                dueToday ? "border-brand/55" : "border-line",
              )}
            >
              <header className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[0.9375rem] font-semibold text-ink">
                    {lead.full_name}
                  </p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.75rem] text-fog">
                    <a
                      href={`tel:${lead.phone}`}
                      className="inline-flex items-center gap-1 hover:text-brand"
                    >
                      <Phone className="size-3.5" aria-hidden="true" />
                      {lead.phone}
                    </a>
                    {lead.email ? (
                      <a
                        href={`mailto:${lead.email}`}
                        className="inline-flex items-center gap-1 hover:text-brand"
                      >
                        <Mail className="size-3.5" aria-hidden="true" />
                        {lead.email}
                      </a>
                    ) : null}
                    {lead.invited_at ? (
                      <span
                        title={formatDateNumeric(new Date(lead.invited_at), locale)}
                        className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-[0.6875rem] font-semibold text-emerald-300"
                      >
                        <MailCheck className="size-3" aria-hidden="true" />
                        {L.invited}
                      </span>
                    ) : null}
                    {lead.interest ? <span>{lead.interest}</span> : null}
                    <Badge className="border-line py-0.5 text-fog">
                      {L.source[lead.source as keyof typeof L.source] ??
                        lead.source}
                    </Badge>
                    <span>
                      {formatDateNumeric(new Date(lead.created_at), locale)}
                    </span>
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {dueToday ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-brand/45 bg-brand-soft px-2.5 py-1 text-[0.6875rem] font-bold text-brand-300">
                      <CalendarClock className="size-3" aria-hidden="true" />
                      {L.pendingToday}
                    </span>
                  ) : null}

                  <label className="sr-only" htmlFor={`status-${lead.id}`}>
                    {L.title}
                  </label>
                  <select
                    id={`status-${lead.id}`}
                    value={statusKey}
                    disabled={busy}
                    onChange={(event) =>
                      void changeStatus(lead, event.target.value as StatusKey)
                    }
                    className="rounded-lg border border-line bg-paper px-2 py-1.5 text-[0.75rem] font-semibold text-ink disabled:opacity-50"
                  >
                    {STATUS_KEYS.map((key) => (
                      <option key={key} value={key}>
                        {L.status[key]}
                      </option>
                    ))}
                  </select>
                </div>
              </header>

              <div className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-2">
                {/* Fecha de seguimiento */}
                <div>
                  <label
                    htmlFor={`follow-${lead.id}`}
                    className="block text-[0.6875rem] font-semibold tracking-[0.12em] text-fog uppercase"
                  >
                    {L.followUpLabel}
                  </label>
                  <div className="mt-1.5 flex gap-2">
                    <input
                      id={`follow-${lead.id}`}
                      type="date"
                      value={lead.next_follow_up ?? ""}
                      disabled={busy}
                      onChange={(event) =>
                        void changeFollowUp(lead, event.target.value)
                      }
                      className="w-full rounded-lg border border-line bg-paper px-2.5 py-2 text-[0.8125rem] text-ink disabled:opacity-50"
                    />
                    {lead.next_follow_up ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void changeFollowUp(lead, "")}
                        className="shrink-0 rounded-lg border border-line px-2.5 text-[0.75rem] text-fog transition-colors hover:border-brand/50 hover:text-ink disabled:opacity-50"
                      >
                        {L.clearFollowUp}
                      </button>
                    ) : null}
                  </div>
                </div>

                {/* Notas */}
                <div>
                  <label
                    htmlFor={`notes-${lead.id}`}
                    className="block text-[0.6875rem] font-semibold tracking-[0.12em] text-fog uppercase"
                  >
                    {L.notesLabel}
                  </label>
                  <div className="mt-1.5 flex gap-2">
                    <input
                      id={`notes-${lead.id}`}
                      type="text"
                      defaultValue={lead.notes}
                      key={`${lead.id}-${lead.notes}`}
                      disabled={busy}
                      placeholder={L.notesLabel}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          void saveNotes(
                            lead,
                            (event.target as HTMLInputElement).value,
                          );
                        }
                      }}
                      className="w-full rounded-lg border border-line bg-paper px-2.5 py-2 text-[0.8125rem] text-ink placeholder:text-fog/60 disabled:opacity-50"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={(event) => {
                        const input = (
                          event.currentTarget.parentElement
                            ?.querySelector("input") as HTMLInputElement | null
                        );
                        void saveNotes(lead, input?.value ?? lead.notes);
                      }}
                      className="shrink-0 rounded-lg border border-line px-3 text-[0.75rem] font-semibold text-mist transition-colors hover:border-brand/50 hover:text-ink disabled:opacity-50"
                    >
                      {busy ? (
                        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        L.save
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {/* Acciones */}
              <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
                <a
                  href={`https://wa.me/${waNumber(lead.phone)}?text=${encodeURIComponent(
                    `Hola ${lead.full_name}, te escribimos de Strong Fitness Gym.`,
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full border border-brand/45 px-3.5 py-1.5 text-[0.75rem] font-semibold text-brand-300 transition-colors hover:bg-brand/10"
                >
                  <MessageCircle className="size-3.5" aria-hidden="true" />
                  WhatsApp
                </a>

                {lead.email ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void sendInvite(lead)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-line px-3.5 py-1.5 text-[0.75rem] font-semibold text-mist transition-colors hover:border-brand/50 hover:text-ink disabled:opacity-50"
                  >
                    {invitingId === lead.id ? (
                      <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Mail className="size-3.5" aria-hidden="true" />
                    )}
                    {invitingId === lead.id
                      ? L.inviting
                      : lead.invited_at
                        ? L.resendInvite
                        : L.invite}
                  </button>
                ) : null}

                {statusKey !== "cliente" ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void convert(lead)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-brand px-3.5 py-1.5 text-[0.75rem] font-bold text-onbrand transition-opacity hover:opacity-90 disabled:opacity-50"
                  >
                    {busy && invitingId !== lead.id ? (
                      <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <UserPlus className="size-3.5" aria-hidden="true" />
                    )}
                    {busy && invitingId !== lead.id ? L.converting : L.convert}
                  </button>
                ) : null}
              </div>
            </article>
          );
        })
      )}
    </div>
  );
}
