"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error, {
      tags: { error_boundary: "root" },
    });
  }, [error]);

  return (
    <html lang="es">
      <body style={{ margin: 0, background: "#090909", color: "#f4f4f4", fontFamily: "sans-serif" }}>
        <main style={{ maxWidth: 640, margin: "12vh auto", padding: 24 }}>
          <h1>Algo salió mal</h1>
          <p>El equipo fue notificado. Probá de nuevo en un momento.</p>
          <button
            type="button"
            onClick={() => reset()}
            style={{ cursor: "pointer", padding: "10px 16px" }}
          >
            Reintentar
          </button>
        </main>
      </body>
    </html>
  );
}
