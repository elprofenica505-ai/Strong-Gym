"use client";

import { useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { cardPayload } from "@/lib/crm/types";
import { Button } from "@/components/ui/button";
import { useDictionary } from "@/components/providers/dictionary-provider";
import { Dumbbell, Download, FileImage, Printer } from "lucide-react";

export function ClientCard({
  name,
  number,
  token,
}: {
  name: string;
  number: number;
  token: string;
}) {
  const { locale } = useDictionary();
  const isSpanish = locale === "es";
  const cardRef = useRef<HTMLDivElement>(null);
  const [exporting, setExporting] = useState<"image" | "pdf" | null>(null);
  const [exportError, setExportError] = useState("");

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
        const widthMm = 90;
        const heightMm = widthMm * (card.offsetHeight / card.offsetWidth);
        const pdf = new jsPDF({
          orientation: "landscape",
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

        <div className="strong-card-main">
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
              size={92}
              level="M"
              marginSize={2}
              className="strong-card-qr"
              title={isSpanish ? "Código QR del carnet Strong" : "Strong member pass QR code"}
            />
            <span>{isSpanish ? "ESCANEAR EN RECEPCIÓN" : "SCAN AT FRONT DESK"}</span>
          </div>
        </div>

        <footer className="strong-card-footer">
          <span>{isSpanish ? "IDENTIFICACIÓN · ACCESO" : "IDENTITY · ACCESS"}</span>
          <span>{isSpanish ? "NO ES COMPROBANTE DE PAGO" : "NOT A PAYMENT RECEIPT"}</span>
        </footer>
      </div>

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
