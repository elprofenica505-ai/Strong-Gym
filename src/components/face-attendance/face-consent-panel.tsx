"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { FaceCameraCapture } from "@/components/face-attendance/face-camera-capture";
import { FACE_ATTENDANCE_CONSENT_EN, FACE_ATTENDANCE_CONSENT_ES, FACE_ATTENDANCE_CONSENT_VERSION } from "@/lib/face-attendance/config";

type ConsentStatus = { feature_enabled: boolean; consented: boolean; enrolled: boolean; version: string | null };

export function FaceConsentPanel({ locale, canEnroll }: { locale: "es" | "en"; canEnroll: boolean }) {
  const [status, setStatus] = useState<ConsentStatus | null>(null);
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState("");
  const english = locale === "en";

  async function send(body?: unknown) {
    const response = await fetch("/api/face-attendance", body
      ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
      : { cache: "no-store" });
    const payload = await response.json().catch(() => null) as { data?: ConsentStatus; error?: string } | null;
    if (!response.ok) throw new Error(payload?.error ?? (english ? "Could not complete the request." : "No se pudo completar la solicitud."));
    return payload?.data;
  }

  useEffect(() => {
    let alive = true;
    void fetch("/api/face-attendance", { cache: "no-store" }).then(async (response) => {
      const payload = await response.json().catch(() => null) as { data?: ConsentStatus; error?: string } | null;
      if (!response.ok) throw new Error(payload?.error ?? (english ? "Could not load consent status." : "No se pudo cargar el estado del consentimiento."));
      return payload?.data;
    }).then((next) => {
      if (!alive) return;
      setStatus(next ?? { feature_enabled: false, consented: false, enrolled: false, version: null });
      setMessage("");
      setBusy(false);
    }).catch((error: unknown) => {
      if (!alive) return;
      setMessage(error instanceof Error ? error.message : (english ? "Service unavailable." : "Servicio no disponible."));
      setBusy(false);
    });
    return () => { alive = false; };
  }, [english]);

  async function accept() {
    setBusy(true);
    try {
      await send({ action: "accept-consent", version: FACE_ATTENDANCE_CONSENT_VERSION });
      setStatus({ feature_enabled: true, consented: true, enrolled: false, version: FACE_ATTENDANCE_CONSENT_VERSION });
      setChecked(false);
      setMessage(english ? "Consent recorded. You can now enroll your face." : "Consentimiento registrado. Ahora podés enrolar tu rostro.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : (english ? "Could not save consent." : "No se pudo guardar el consentimiento."));
    } finally {
      setBusy(false);
    }
  }

  async function enroll(descriptor: number[]) {
    setBusy(true);
    try {
      await send({ action: "enroll", descriptor });
      setStatus({ feature_enabled: true, consented: true, enrolled: true, version: FACE_ATTENDANCE_CONSENT_VERSION });
      setMessage(english ? "Your face template was enrolled. The image was not uploaded or stored." : "Tu plantilla facial quedó registrada. La imagen no se subió ni se guardó.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : (english ? "Could not enroll your face." : "No se pudo enrolar el rostro."));
      throw error;
    } finally {
      setBusy(false);
    }
  }

  async function revoke() {
    const confirmed = window.confirm(english
      ? "Withdraw facial consent and delete the stored face template? You can still register attendance manually."
      : "¿Retirar el consentimiento facial y borrar la plantilla guardada? Podés seguir registrando asistencia de forma manual.");
    if (!confirmed) return;
    setBusy(true);
    try {
      await send({ action: "revoke-consent" });
      setStatus({ feature_enabled: status?.feature_enabled ?? false, consented: false, enrolled: false, version: null });
      setMessage(english ? "Consent withdrawn and face template deleted." : "Consentimiento retirado y plantilla facial eliminada.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : (english ? "Could not withdraw consent." : "No se pudo retirar el consentimiento."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="grid gap-4 rounded-2xl border border-line bg-card p-5" aria-labelledby="face-consent-title">
      <div>
        <p className="text-xs font-bold uppercase tracking-wider text-brand-300">{english ? "Optional pilot" : "Prueba opcional"}</p>
        <h2 id="face-consent-title" className="mt-1 text-lg font-bold text-ink">{english ? "Facial attendance (draft)" : "Asistencia con reconocimiento facial (borrador)"}</h2>
        <p className="mt-2 text-sm text-fog">
          {english
            ? "This pilot is disabled unless explicitly enabled by the gym. The text and biometric process still require owner and legal approval. Manual attendance remains available."
            : "Esta prueba permanece desactivada salvo que el gimnasio la habilite expresamente. El texto y el tratamiento biométrico aún requieren aprobación del dueño y revisión legal. La asistencia manual sigue disponible."}
        </p>
      </div>

      {!status ? (
        <p role="status" className="text-sm text-fog">{busy ? (english ? "Loading consent status…" : "Cargando el estado del consentimiento…") : message}</p>
      ) : status.consented ? (
        <>
          <p className="text-sm text-ink" role="status">
            {status.enrolled
              ? (english ? "Consent is active and a face template is enrolled." : "El consentimiento está vigente y hay una plantilla facial registrada.")
              : (english ? "Consent is active, but your face is not enrolled yet." : "El consentimiento está vigente, pero todavía no enrolaste tu rostro.")}
          </p>
          {status.feature_enabled && !status.enrolled && canEnroll && (
            <FaceCameraCapture disabled={busy} captureLabel={english ? "Enroll face" : "Enrolar rostro"} onCapture={enroll} />
          )}
          {status.feature_enabled && !status.enrolled && !canEnroll && (
            <p className="text-sm text-fog">{english ? "Enrollment requires a verified date of birth showing the client is an adult. Use manual attendance for now." : "Para enrolar, la fecha de nacimiento debe confirmar que el cliente es adulto. Por ahora, usá asistencia manual."}</p>
          )}
          {!status.feature_enabled && (
            <p className="text-sm text-fog">{english ? "Enrollment and recognition are paused by the gym. You can still withdraw consent and erase the template." : "El gimnasio pausó el enrolamiento y el reconocimiento. Aún podés retirar el consentimiento y borrar la plantilla."}</p>
          )}
          <Button type="button" variant="outline" disabled={busy} onClick={() => void revoke()}>
            {english ? "Withdraw consent and delete template" : "Retirar consentimiento y borrar plantilla"}
          </Button>
        </>
      ) : status.feature_enabled && canEnroll ? (
        <>
          <label className="flex items-start gap-3 text-sm text-fog">
            <input type="checkbox" className="mt-1 size-4 accent-brand" checked={checked} disabled={busy} onChange={(event) => setChecked(event.target.checked)} />
            <span>{english ? FACE_ATTENDANCE_CONSENT_EN : FACE_ATTENDANCE_CONSENT_ES}</span>
          </label>
          <Button type="button" disabled={busy || !checked} onClick={() => void accept()}>
            {english ? "I consent and want to enroll" : "Acepto y quiero enrolarme"}
          </Button>
        </>
      ) : status.feature_enabled && !canEnroll ? (
        <p role="status" className="text-sm text-fog">{english ? "Facial enrollment is not available until the client’s adult age is verified. Manual attendance remains available." : "El enrolamiento facial no está disponible hasta verificar que el cliente es adulto. La asistencia manual sigue disponible."}</p>
      ) : (
        <p role="status" className="text-sm text-fog">{english ? "This pilot is not active. No consent or face data has been requested." : "Esta prueba no está activa. No se solicita consentimiento ni se registra información facial."}</p>
      )}

      {message && <p role="status" className="text-sm text-fog">{message}</p>}
      <p className="text-xs text-fog">{english ? `Draft consent version: ${FACE_ATTENDANCE_CONSENT_VERSION}.` : `Versión provisional del consentimiento: ${FACE_ATTENDANCE_CONSENT_VERSION}.`}</p>
    </section>
  );
}
