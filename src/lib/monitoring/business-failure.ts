import * as Sentry from "@sentry/nextjs";

const SAFE_TAG = /^[a-z0-9_-]{1,64}$/i;

/**
 * Registra un fallo operacional ya manejado sin adjuntar la excepción cruda,
 * payloads, identificadores de clientes ni mensajes de Postgres.
 */
export function captureBusinessFailure(area: string, operation: string, code: string) {
  const safeArea = SAFE_TAG.test(area) ? area : "unknown";
  const safeOperation = SAFE_TAG.test(operation) ? operation : "unknown";
  const safeCode = SAFE_TAG.test(code) ? code : "unknown";

  Sentry.withScope((scope) => {
    scope.setLevel("error");
    scope.setTag("business.area", safeArea);
    scope.setTag("business.operation", safeOperation);
    scope.setTag("business.code", safeCode);
    Sentry.captureMessage(`Business failure: ${safeArea}/${safeOperation}/${safeCode}`);
  });
}
