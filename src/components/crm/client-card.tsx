"use client";

import { useCallback, useMemo, useRef, useState, useSyncExternalStore, type ChangeEvent } from "react";
import Image from "next/image";
import { QRCodeSVG } from "qrcode.react";
import { cardPayload } from "@/lib/crm/types";
import { Button } from "@/components/ui/button";
import { useDictionary } from "@/components/providers/dictionary-provider";
import { Dumbbell, Download, FileImage, ImagePlus, Printer, Trash2 } from "lucide-react";

const MAX_MEMBER_PHOTO_BYTES = 80 * 1024;
const MAX_SOURCE_PHOTO_BYTES = 12 * 1024 * 1024;
const MEMBER_PHOTO_EVENT = "strong-gym:member-card-photo-updated";

type MemberPhoto = { dataUrl: string; bytes: number };

function readStoredMemberPhoto(key: string) {
  try {
    const value = localStorage.getItem(key);
    return value?.startsWith("data:image/jpeg;base64,") ? value : null;
  } catch {
    return null;
  }
}

async function compressMemberPhoto(file: File): Promise<MemberPhoto> {
  if (!file.type.startsWith("image/")) throw new Error("unsupported-image");
  if (file.size > MAX_SOURCE_PHOTO_BYTES) throw new Error("source-too-large");

  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("canvas-unavailable");

    for (const maxDimension of [640, 480, 360, 280, 220]) {
      const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

      for (const quality of [0.82, 0.72, 0.62, 0.52, 0.42]) {
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, "image/jpeg", quality),
        );
        if (!blob || blob.type !== "image/jpeg") continue;
        if (blob.size > MAX_MEMBER_PHOTO_BYTES) continue;

        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () =>
            typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("read-failed"));
          reader.onerror = () => reject(new Error("read-failed"));
          reader.readAsDataURL(blob);
        });
        return { dataUrl, bytes: blob.size };
      }
    }
    throw new Error("compression-limit");
  } finally {
    bitmap.close();
  }
}

function storedPhotoSize(dataUrl: string) {
  const base64 = dataUrl.split(",", 2)[1] ?? "";
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

export function ClientCard({
  name,
  number,
  token,
  allowPhoto = false,
}: {
  name: string;
  number: number;
  token: string;
  /** Self-service photo is local to this device; staff CRM cards stay read-only. */
  allowPhoto?: boolean;
}) {
  const { locale } = useDictionary();
  const isSpanish = locale === "es";
  const cardRef = useRef<HTMLDivElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [exporting, setExporting] = useState<"image" | "pdf" | null>(null);
  const [exportError, setExportError] = useState("");
  const [photoOverride, setPhotoOverride] = useState<MemberPhoto | null | undefined>(undefined);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [photoStorageFailed, setPhotoStorageFailed] = useState(false);
  const photoStorageKey = `strong-gym:member-card-photo:${number}`;
  const subscribeToPhoto = useCallback((onStoreChange: () => void) => {
    const onChange = (event: Event) => {
      if (event.type === "storage" && "key" in event && event.key !== photoStorageKey) return;
      onStoreChange();
    };
    window.addEventListener("storage", onChange);
    window.addEventListener(MEMBER_PHOTO_EVENT, onChange);
    return () => {
      window.removeEventListener("storage", onChange);
      window.removeEventListener(MEMBER_PHOTO_EVENT, onChange);
    };
  }, [photoStorageKey]);
  const getStoredPhoto = useCallback(
    () => allowPhoto ? readStoredMemberPhoto(photoStorageKey) : null,
    [allowPhoto, photoStorageKey],
  );
  const storedPhotoData = useSyncExternalStore(subscribeToPhoto, getStoredPhoto, () => null);
  const storedPhoto = useMemo<MemberPhoto | null>(
    () => storedPhotoData ? { dataUrl: storedPhotoData, bytes: storedPhotoSize(storedPhotoData) } : null,
    [storedPhotoData],
  );
  const memberPhoto = photoOverride === undefined ? storedPhoto : photoOverride;

  async function handlePhotoChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = "";
    if (!file) return;

    setPhotoBusy(true);
    setPhotoError("");
    try {
      const compressed = await compressMemberPhoto(file);
      setPhotoOverride(compressed);
      setPhotoStorageFailed(false);
      try {
        localStorage.setItem(photoStorageKey, compressed.dataUrl);
        window.dispatchEvent(new Event(MEMBER_PHOTO_EVENT));
      } catch {
        setPhotoStorageFailed(true);
        setPhotoError(
          isSpanish
            ? "La foto se usa en este momento, pero el navegador no permitió guardarla para la próxima visita."
            : "The photo is available now, but this browser did not allow saving it for your next visit.",
        );
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : "";
      setPhotoError(
        reason === "source-too-large"
          ? isSpanish
            ? "La foto original supera 12 MB. Elegí una imagen más pequeña."
            : "The original photo is over 12 MB. Please choose a smaller image."
          : isSpanish
            ? "No se pudo comprimir la imagen por debajo de 80 KB. Probá con otra foto."
            : "The image could not be compressed below 80 KB. Try another photo.",
      );
    } finally {
      setPhotoBusy(false);
    }
  }

  function removePhoto() {
    try {
      localStorage.removeItem(photoStorageKey);
      setPhotoOverride(null);
      setPhotoStorageFailed(false);
      window.dispatchEvent(new Event(MEMBER_PHOTO_EVENT));
      setPhotoError("");
    } catch {
      setPhotoError(
        isSpanish
          ? "No se pudo quitar la foto guardada en este navegador."
          : "The photo could not be removed from this browser.",
      );
    }
  }

  async function downloadCard(format: "image" | "pdf") {
    const card = cardRef.current;
    if (!card || exporting) return;

    setExporting(format);
    setExportError("");
    try {
      const { toPng } = await import("html-to-image");
      const image = await toPng(card, {
        cacheBust: true,
        pixelRatio: 3,
        backgroundColor: "#101116",
      });
      const filename = `strong-gym-carnet-${number}`;

      if (format === "image") {
        const link = document.createElement("a");
        link.download = `${filename}.png`;
        link.href = image;
        link.click();
      } else {
        const { jsPDF } = await import("jspdf");
        const widthMm = 54;
        const heightMm = widthMm * (card.offsetHeight / card.offsetWidth);
        const pdf = new jsPDF({
          orientation: "portrait",
          unit: "mm",
          format: [widthMm, heightMm],
          compress: true,
        });
        pdf.addImage(image, "PNG", 0, 0, widthMm, heightMm, undefined, "FAST");
        pdf.save(`${filename}.pdf`);
      }
    } catch {
      setExportError(
        isSpanish
          ? "No se pudo preparar el archivo. Intentá de nuevo o usá Imprimir carnet."
          : "The file could not be prepared. Try again or use Print pass.",
      );
    } finally {
      setExporting(null);
    }
  }

  return (
    <div className="strong-card-export">
      <div className="strong-client-card" ref={cardRef}>
        <div className="strong-card-glow" aria-hidden="true" />
        <header className="strong-card-header">
          <div className="strong-card-brand">
            <span className="strong-card-emblem"><Dumbbell aria-hidden="true" /></span>
            <span className="strong-card-brand-copy">
              <strong>STRONG</strong>
              <small>FITNESS GYM</small>
            </span>
          </div>
          <span className="strong-card-status">
            <span className="strong-card-status-dot" aria-hidden="true" />
            {isSpanish ? "SOCIO DIGITAL" : "DIGITAL MEMBER"}
          </span>
        </header>

        <div className="strong-card-portrait">
          {memberPhoto ? (
            <Image
              src={memberPhoto.dataUrl}
              alt={isSpanish ? `Foto del carnet de ${name}` : `${name}'s member pass photo`}
              width={240}
              height={300}
              unoptimized
              className="strong-card-photo"
            />
          ) : (
            <span className="strong-card-photo-placeholder" aria-hidden="true">
              <Dumbbell />
            </span>
          )}
        </div>

        <div className="strong-card-member">
          <p className="strong-card-label">{isSpanish ? "CARNET DE SOCIO" : "MEMBER PASS"}</p>
          <h3 className="strong-card-name">{name}</h3>
          <div className="strong-card-number">
            <span>{isSpanish ? "NÚMERO DE SOCIO" : "MEMBER ID"}</span>
            <strong>#{number}</strong>
          </div>
        </div>

        <div className="strong-card-qr-wrap">
          <QRCodeSVG
            value={cardPayload(token)}
            size={160}
            level="M"
            marginSize={4}
            className="strong-card-qr"
            title={isSpanish ? "Código QR del carnet Strong" : "Strong member pass QR code"}
          />
          <span>{isSpanish ? "ESCANEAR EN RECEPCIÓN" : "SCAN AT FRONT DESK"}</span>
        </div>

        <footer className="strong-card-footer">
          <span>{isSpanish ? "IDENTIFICACIÓN · ACCESO" : "IDENTITY · ACCESS"}</span>
          <span>{isSpanish ? "NO ES COMPROBANTE DE PAGO" : "NOT A PAYMENT RECEIPT"}</span>
        </footer>
      </div>

      {allowPhoto ? (
        <div className="strong-card-photo-controls">
          <input
            ref={photoInputRef}
            className="sr-only"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label={isSpanish ? "Elegir foto para el carnet" : "Choose a pass photo"}
            onChange={(event) => void handlePhotoChange(event)}
          />
          <div className="strong-card-photo-buttons">
            <Button
              type="button"
              variant="outline-dark"
              size="sm"
              loading={photoBusy}
              onClick={() => photoInputRef.current?.click()}
            >
              <ImagePlus aria-hidden="true" size={16} />
              {memberPhoto
                ? isSpanish ? "Cambiar foto" : "Change photo"
                : isSpanish ? "Agregar mi foto" : "Add my photo"}
            </Button>
            {memberPhoto ? (
              <Button type="button" variant="ghost" size="sm" disabled={photoBusy} onClick={removePhoto}>
                <Trash2 aria-hidden="true" size={16} />
                {isSpanish ? "Quitar" : "Remove"}
              </Button>
            ) : null}
          </div>
          {photoError ? <p className="strong-card-export-error" role="alert">{photoError}</p> : null}
          <p className="strong-card-photo-note" aria-live="polite">
            {memberPhoto
              ? photoStorageFailed
                ? isSpanish
                  ? `Foto optimizada: ${Math.max(1, Math.ceil(memberPhoto.bytes / 1024))} KB. Solo estará disponible mientras esta pantalla siga abierta; no se sube a Supabase.`
                  : `Optimized photo: ${Math.max(1, Math.ceil(memberPhoto.bytes / 1024))} KB. Available only while this page stays open; it is not uploaded to Supabase.`
                : isSpanish
                  ? `Foto optimizada: ${Math.max(1, Math.ceil(memberPhoto.bytes / 1024))} KB. Se guarda solo en este dispositivo; no se sube a Supabase.`
                  : `Optimized photo: ${Math.max(1, Math.ceil(memberPhoto.bytes / 1024))} KB. Stored on this device only; it is not uploaded to Supabase.`
              : isSpanish
                ? "Opcional · Se comprime a 80 KB o menos y queda guardada en este dispositivo. No consume almacenamiento de Supabase."
                : "Optional · Compressed to 80 KB or less and saved on this device. It does not use Supabase storage."}
          </p>
        </div>
      ) : null}

      <div className="strong-card-actions" role="group" aria-label={isSpanish ? "Opciones del carnet" : "Pass options"}>
        <Button
          type="button"
          variant="outline-dark"
          size="sm"
          loading={exporting === "image"}
          disabled={Boolean(exporting)}
          onClick={() => void downloadCard("image")}
        >
          <FileImage aria-hidden="true" size={16} />
          {isSpanish ? "Descargar foto" : "Download image"}
        </Button>
        <Button
          type="button"
          variant="primary"
          size="sm"
          loading={exporting === "pdf"}
          disabled={Boolean(exporting)}
          onClick={() => void downloadCard("pdf")}
        >
          <Download aria-hidden="true" size={16} />
          {isSpanish ? "Descargar PDF" : "Download PDF"}
        </Button>
        <Button type="button" variant="dark" size="sm" onClick={() => window.print()}>
          <Printer aria-hidden="true" size={16} />
          {isSpanish ? "Imprimir / guardar PDF" : "Print / save as PDF"}
        </Button>
      </div>
      {exportError ? <p className="strong-card-export-error" role="alert">{exportError}</p> : null}
      <p className="strong-card-note">
        {isSpanish
          ? "Podés llevarlo en papel o mostrar el código QR en recepción. Si hace falta, también te buscan por nombre o número."
          : "Carry a printed copy or show the QR code at reception. Staff can also look you up by name or number."}
      </p>
    </div>
  );
}
