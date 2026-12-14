"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { FaceCameraCapture } from "@/components/face-attendance/face-camera-capture";

async function playAlertTone() {
  try {
    const AudioContextConstructor = window.AudioContext;
    if (!AudioContextConstructor) return;
    const audio = new AudioContextConstructor();
    await audio.resume();
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = 880;
    gain.gain.setValueAtTime(0.0001, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.08, audio.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + 0.32);
    oscillator.connect(gain);
    gain.connect(audio.destination);
    oscillator.start();
    oscillator.stop(audio.currentTime + 0.34);
    oscillator.onended = () => void audio.close();
  } catch {
    // El navegador puede bloquear audio: la alerta visual sigue siendo visible.
  }
}

type CheckInResult = {
  outcome: "authorized" | "not_authorized" | "unrecognized" | "ambiguous";
  client_id?: string;
  client_name?: string;
  reason?: string;
  already?: boolean;
};

export function FaceAttendanceKiosk({
  onOpenClient,
  onCreateClient,
}: {
  onOpenClient: (clientId: string) => void;
  onCreateClient: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [featureActive, setFeatureActive] = useState<boolean | null>(null);
  const [result, setResult] = useState<CheckInResult | null>(null);
  const [message, setMessage] = useState("");
  const [decision, setDecision] = useState("");

  useEffect(() => {
    let alive = true;
    void fetch("/api/face-attendance", { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json().catch(() => null) as { data?: { enabled?: boolean } } | null;
        if (alive) setFeatureActive(response.ok && payload?.data?.enabled === true);
      })
      .catch(() => { if (alive) setFeatureActive(false); });
    return () => { alive = false; };
  }, []);

  async function checkIn(descriptor: number[]) {
    setBusy(true);
    setMessage("");
    setDecision("");
    setResult(null);
    try {
      const response = await fetch("/api/face-attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "check-in", descriptor }),
      });
      const payload = await response.json().catch(() => null) as { data?: CheckInResult; error?: string } | null;
      if (!response.ok || !payload?.data) throw new Error(payload?.error ?? "No se pudo verificar el acceso. Usá el registro manual.");
      setResult(payload.data);
      if (payload.data.outcome === "not_authorized" || payload.data.outcome === "unrecognized" || payload.data.outcome === "ambiguous") {
        await playAlertTone();
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo verificar el acceso. Usá el registro manual.");
      await playAlertTone();
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="grid gap-4 rounded-2xl border border-line bg-card p-5" aria-labelledby="face-attendance-title">
      <div>
        <p className="text-xs font-bold uppercase tracking-wider text-brand-300">Piloto desactivado por defecto</p>
        <h2 id="face-attendance-title" className="mt-1 text-lg font-bold text-ink">Asistencia facial</h2>
        <p className="mt-2 text-sm text-fog">El navegador calcula el descriptor; Supabase compara la plantilla y valida la vigencia del día antes de guardar asistencia. No se autoriza por una decisión local del navegador.</p>
        <p className="mt-1 text-xs text-fog">Prueba supervisada: todavía no hay verificación de vida anti-foto. No usar como único mecanismo de una barrera física.</p>
      </div>

      {featureActive === null && <p role="status" className="text-sm text-fog">Consultando el interruptor de seguridad de Supabase…</p>}
      {featureActive === false && <p role="status" className="rounded-xl border border-amber-400/50 p-4 text-sm text-amber-100">El piloto está pausado en Supabase. No se abre la cámara ni se procesa ningún rostro.</p>}
      <FaceCameraCapture disabled={busy || featureActive !== true} captureLabel="Identificar y registrar asistencia" onCapture={checkIn} />

      {result?.outcome === "authorized" && (
        <p role="status" className="rounded-xl border border-green-500/50 bg-green-500/10 p-4 font-semibold text-green-200">
          Acceso autorizado · {result.client_name}{result.already ? " · asistencia de hoy ya estaba registrada" : " · asistencia registrada"}
        </p>
      )}
      {result?.outcome === "not_authorized" && (
        <div role="alert" className="grid gap-3 rounded-xl border border-red-500/60 bg-red-500/10 p-4 text-red-100">
          <p className="font-semibold">Acceso pendiente · {result.client_name}. {result.reason === "inactive" ? "La ficha no está activa." : "No hay una vigencia de gimnasio válida para hoy."} Revisá la ficha antes de permitir el paso.</p>
          <div className="flex flex-wrap gap-2">
            {result.client_id && <Button type="button" variant="outline" onClick={() => onOpenClient(result.client_id!)}>Abrir ficha para registrar pago o revisar</Button>}
            <Button type="button" variant="outline" onClick={() => setDecision("Acceso denegado por el personal. No se registró la entrada.")}>Denegar el paso</Button>
          </div>
        </div>
      )}
      {result?.outcome === "unrecognized" && (
        <div role="alert" className="grid gap-3 rounded-xl border border-red-500/60 bg-red-500/10 p-4 text-red-100">
          <p className="font-semibold">Rostro no enrolado o no reconocido. No se registró la asistencia.</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={onCreateClient}>Buscar o registrar cliente</Button>
            <Button type="button" variant="outline" onClick={() => setMessage("Usá la búsqueda por nombre o el escáner QR para verificar manualmente.")}>Usar búsqueda/QR</Button>
            <Button type="button" variant="outline" onClick={() => setDecision("Acceso denegado por el personal. No se registró la entrada.")}>Denegar el paso</Button>
          </div>
        </div>
      )}
      {result?.outcome === "ambiguous" && (
        <div role="alert" className="grid gap-3 rounded-xl border border-amber-400/60 bg-amber-400/10 p-4 text-amber-100">
          <p>La coincidencia es ambigua. No se registró la entrada; confirmá la identidad con QR o búsqueda manual.</p>
          <Button type="button" variant="outline" onClick={() => setDecision("Acceso denegado por el personal. No se registró la entrada.")}>Denegar el paso</Button>
        </div>
      )}
      {decision && <p role="status" className="rounded-xl border border-red-500/50 p-4 text-sm text-red-100">{decision}</p>}
      {message && <p role="alert" className="rounded-xl border border-red-500/50 p-4 text-sm text-red-100">{message}</p>}
    </section>
  );
}
