"use client";
import { useEffect, useState } from "react";
import { ClientCard } from "./client-card";
import { useApp } from "@/components/providers/app-provider";
import { useDictionary } from "@/components/providers/dictionary-provider";
import { IdCard, ScanLine } from "lucide-react";
export function ClientPass() {
  const { user, isDemo } = useApp();
  const { locale } = useDictionary();
  const isSpanish = locale === "es";
  const [pass, setPass] = useState<{
    name: string;
    number: number;
    token: string;
  } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!user || isDemo) return;
    const ctl = new AbortController();
    fetch("/api/account/pass", { cache: "no-store", signal: ctl.signal })
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok)
          throw new Error(
            isSpanish
              ? "Carnet no disponible. Pedí búsqueda manual en recepción."
              : "Pass unavailable. Please ask reception to find your account manually.",
          );
        setPass(body.data);
        setError("");
      })
      .catch(() => {
        if (!ctl.signal.aborted)
          setError(isSpanish
            ? "Carnet no disponible. Pedí búsqueda manual en recepción."
            : "Pass unavailable. Please ask reception to find your account manually.");
      });
    return () => ctl.abort();
  }, [user?.id, isDemo, user, isSpanish]);
  if (!user || isDemo) return null;
  return (
    <section id="carnet" className="account-pass-panel account-card-hover">
      <div className="account-pass-heading">
        <span className="account-pass-icon"><IdCard aria-hidden="true" /></span>
        <div>
          <p className="account-section-kicker">{isSpanish ? "MIEMBRO DIGITAL" : "DIGITAL MEMBER"}</p>
          <h2 className="account-section-title">{isSpanish ? "Mi carnet Strong" : "My Strong pass"}</h2>
          <p className="account-section-copy">{isSpanish ? "Tu acceso al gimnasio, siempre a mano." : "Your gym pass, always close at hand."}</p>
        </div>
        <ScanLine className="account-pass-scan" aria-hidden="true" />
      </div>
      <div className="account-pass-content">
        {pass ? (
          <ClientCard {...pass} allowPhoto />
        ) : (
          <p className="account-pass-empty">
            {error || (isSpanish
              ? "Si tu ficha está vinculada a esta cuenta, aquí aparecerá tu carnet. También podés solicitarlo en recepción."
              : "If your member profile is linked to this account, your pass will appear here. You can also ask for it at reception.")}
          </p>
        )}
      </div>
    </section>
  );
}
