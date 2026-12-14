export interface ApiFailureContext {
  /** Surface + recurso fijo; no contiene segmentos dinámicos, query ni IDs. */
  surface: string;
  method: string;
}

const SAFE_METHODS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE"]);

/**
 * Clasifica sólo llamadas a la API del mismo origen. Devuelve una etiqueta
 * acotada para telemetría: nunca incluye query strings ni IDs de la ruta.
 */
export function getApiFailureContext(
  requestUrl: string,
  baseUrl: string,
  method = "GET",
): ApiFailureContext | null {
  let url: URL;
  let base: URL;
  try {
    base = new URL(baseUrl);
    url = new URL(requestUrl, base);
  } catch {
    return null;
  }

  if (url.origin !== base.origin) return null;
  const segments = url.pathname.split("/").filter(Boolean);
  if (segments[0] !== "api" || segments.length < 2) return null;
  // El puente es servidor-servidor; no se debe reportar como una falla de UI.
  if (segments[1] === "alerts" && segments[2] === "sentry") return null;

  const area = /^[a-z0-9_-]{1,32}$/i.test(segments[1]) ? segments[1].toLowerCase() : "other";
  const resource = segments[2] && /^[a-z0-9_-]{1,32}$/i.test(segments[2])
    ? segments[2].toLowerCase()
    : "other";
  const normalizedMethod = method.toUpperCase();

  return {
    surface: `${area}/${resource}`,
    method: SAFE_METHODS.has(normalizedMethod) ? normalizedMethod : "OTHER",
  };
}

export function isUnexpectedApiStatus(status: number): boolean {
  return Number.isInteger(status) && status >= 500 && status <= 599;
}

export function isExpectedAbort(error: unknown): boolean {
  return typeof error === "object" && error !== null && "name" in error && error.name === "AbortError";
}
