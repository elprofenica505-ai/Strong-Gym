import * as Sentry from "@sentry/nextjs";
import {
  getApiFailureContext,
  isExpectedAbort,
  isUnexpectedApiStatus,
} from "@/lib/monitoring/api-failure";

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;

Sentry.init({
  dsn,
  enabled: Boolean(dsn),
  environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV,
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: false,
    httpBodies: [],
    urlQueryParams: false,
    graphQL: { document: false, variables: false },
    genAI: { inputs: false, outputs: false },
    mcp: { inputs: false, outputs: false },
    databaseQueryData: false,
    queues: false,
    stackFrameVariables: false,
    frameContextLines: 0,
  },
  // Bajo muestreo de rendimiento; el envío de errores sigue habilitado.
  tracesSampleRate: 0.05,
  // No grabamos sesiones ni pantallas: el panel puede contener datos sensibles.
  replaysSessionSampleRate: 0,
  replaysOnErrorSampleRate: 0,
});

// Muchos botones convierten los fallos HTTP en mensajes de interfaz para que
// el usuario pueda continuar; esos errores ya manejados no llegan a onerror ni
// a los límites de React. Vigila respuestas 5xx de la API propia sin leer ni
// adjuntar el cuerpo, cabeceras, URL completa o datos de la petición.
const REPORT_COOLDOWN_MS = 60_000;
const lastReported = new Map<string, number>();

function reportApiFailure(
  context: NonNullable<ReturnType<typeof getApiFailureContext>>,
  kind: "http" | "network",
  status?: number,
) {
  const key = `${kind}:${context.method}:${context.surface}:${status ?? ""}`;
  const now = Date.now();
  const last = lastReported.get(key);
  if (last !== undefined && now - last < REPORT_COOLDOWN_MS) return;
  lastReported.set(key, now);
  if (lastReported.size > 256) {
    for (const [reportedKey, at] of lastReported) {
      if (now - at >= REPORT_COOLDOWN_MS) lastReported.delete(reportedKey);
    }
  }

  Sentry.withScope((scope) => {
    scope.setLevel("error");
    scope.setTag("api.surface", context.surface);
    scope.setTag("http.request.method", context.method);
    scope.setTag("failure.kind", kind);
    if (status !== undefined) scope.setTag("http.status_code", String(status));
    scope.setFingerprint([
      "strong-gym-api-failure",
      context.method,
      context.surface,
      String(status ?? "network"),
    ]);
    Sentry.captureMessage(kind === "http" ? "Unexpected API server response" : "API network request failed");
  });
}

if (typeof window !== "undefined") {
  const monitoredWindow = window as Window & { __strongGymSentryFetchPatched?: boolean };
  if (!monitoredWindow.__strongGymSentryFetchPatched) {
    monitoredWindow.__strongGymSentryFetchPatched = true;
    const nativeFetch = window.fetch.bind(window);
    window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
      const requestUrl = typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
      const requestMethod = init?.method ?? (input instanceof Request ? input.method : "GET");
      const context = getApiFailureContext(requestUrl, window.location.origin, requestMethod);

      try {
        const response = await nativeFetch(input, init);
        if (context && isUnexpectedApiStatus(response.status)) {
          reportApiFailure(context, "http", response.status);
        }
        return response;
      } catch (error) {
        if (context && !isExpectedAbort(error)) reportApiFailure(context, "network");
        throw error;
      }
    };
  }
}
