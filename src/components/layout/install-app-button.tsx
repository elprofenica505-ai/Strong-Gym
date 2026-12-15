"use client";

import { useEffect, useRef, useState } from "react";
import { Download, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useDictionary } from "@/components/providers/dictionary-provider";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

function isAppInstalled() {
  const standaloneNavigator = navigator as Navigator & { standalone?: boolean };
  return window.matchMedia("(display-mode: standalone)").matches || standaloneNavigator.standalone === true;
}

export function InstallAppButton() {
  const { locale } = useDictionary();
  const isSpanish = locale === "es";
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    const onInstalled = () => {
      setInstalled(true);
      setInstallPrompt(null);
    };
    const onDisplayModeChange = () => setInstalled(isAppInstalled());
    const initialCheck = window.setTimeout(onDisplayModeChange, 0);
    const displayMode = window.matchMedia("(display-mode: standalone)");

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    displayMode.addEventListener?.("change", onDisplayModeChange);

    return () => {
      window.clearTimeout(initialCheck);
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
      displayMode.removeEventListener?.("change", onDisplayModeChange);
    };
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (helpOpen && dialog && !dialog.open) dialog.showModal();
    if (!helpOpen && dialog?.open) dialog.close();
  }, [helpOpen]);

  async function installOrShowHelp() {
    if (!installPrompt) {
      setHelpOpen(true);
      return;
    }

    const prompt = installPrompt;
    setInstallPrompt(null);
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      if (choice.outcome === "accepted") setInstalled(true);
      else setHelpOpen(true);
    } catch {
      setHelpOpen(true);
    }
  }

  if (installed) return null;

  return (
    <>
      <Button
        type="button"
        variant="outline-dark"
        size="sm"
        onClick={() => void installOrShowHelp()}
        aria-label={isSpanish ? "Instalar Strong Gym" : "Install Strong Gym"}
        title={isSpanish ? "Instalar aplicación" : "Install app"}
        className="pwa-install-button size-10 px-0 sm:size-9 sm:px-3"
      >
        <Download className="size-4" aria-hidden="true" />
        <span className="hidden md:inline">{isSpanish ? "Instalar app" : "Install app"}</span>
      </Button>

      <dialog
        ref={dialogRef}
        className="pwa-install-dialog"
        aria-labelledby="pwa-install-title"
        onCancel={(event) => {
          event.preventDefault();
          setHelpOpen(false);
        }}
        onClose={() => setHelpOpen(false)}
      >
        <div className="pwa-install-dialog-inner">
          <div className="pwa-install-dialog-heading">
            <div>
              <p className="eyebrow">{isSpanish ? "STRONG · APP WEB" : "STRONG · WEB APP"}</p>
              <h2 id="pwa-install-title" className="mt-2 text-xl font-bold text-ink">
                {isSpanish ? "Instalar Strong Gym" : "Install Strong Gym"}
              </h2>
            </div>
            <button
              type="button"
              className="pwa-install-close"
              onClick={() => setHelpOpen(false)}
              aria-label={isSpanish ? "Cerrar" : "Close"}
            >
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>

          {isSpanish ? (
            <div className="pwa-install-steps">
              <section>
                <h3>Android y tablet</h3>
                <p>En Chrome, tocá ⋮ y elegí «Instalar aplicación». Si no aparece, elegí «Agregar a pantalla principal».</p>
              </section>
              <section>
                <h3>iPhone y iPad</h3>
                <p>Abrí esta página en Safari, tocá Compartir <span aria-label="botón compartir">□↑</span>, luego «Añadir a pantalla de inicio» y confirmá «Añadir».</p>
              </section>
              <section>
                <h3>PC (Windows o Linux)</h3>
                <p>En Chrome o Edge, usá el ícono de instalar junto a la dirección o el menú ⋮ → «Instalar Strong Fitness Gym».</p>
              </section>
              <section>
                <h3>Mac</h3>
                <p>En Safari, usá Archivo → «Añadir al Dock»; también podés instalarla desde el menú de Chrome o Edge.</p>
              </section>
            </div>
          ) : (
            <div className="pwa-install-steps">
              <section>
                <h3>Android and tablets</h3>
                <p>In Chrome, tap ⋮ and choose “Install app”. If it is not shown, choose “Add to Home screen”.</p>
              </section>
              <section>
                <h3>iPhone and iPad</h3>
                <p>Open this page in Safari, tap Share <span aria-label="share button">□↑</span>, then “Add to Home Screen” and confirm.</p>
              </section>
              <section>
                <h3>PC (Windows or Linux)</h3>
                <p>In Chrome or Edge, use the install icon by the address bar or ⋮ → “Install Strong Fitness Gym”.</p>
              </section>
              <section>
                <h3>Mac</h3>
                <p>In Safari, use File → “Add to Dock”; you can also install it from Chrome or Edge.</p>
              </section>
            </div>
          )}

          <p className="pwa-install-dialog-note">
            {isSpanish
              ? "La app se instala desde el navegador; no hace falta descargarla de una tienda."
              : "Install the app from your browser; there is no app-store download needed."}
          </p>
          <Button type="button" className="mt-5 w-full" onClick={() => setHelpOpen(false)}>
            {isSpanish ? "Entendido" : "Got it"}
          </Button>
        </div>
      </dialog>
    </>
  );
}
