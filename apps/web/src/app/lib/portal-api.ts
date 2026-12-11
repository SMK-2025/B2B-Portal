import {usageOutcome} from './usage-contract';
const configuredApiUrl = process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "");
export const portalApiUrl =
  configuredApiUrl ??
  (process.env.NODE_ENV === "development" ? "http://localhost:3001" : "");

export async function portalRequest<T>(
  path: string,
  options: {
    method?: "GET" | "POST";
    body?: unknown;
    token?: string;
    timeoutMs?: number;
  } = {},
): Promise<T> {
  if (!portalApiUrl) {
    throw new Error(
      "Die API-Adresse ist für diese Umgebung nicht konfiguriert. Bitte wenden Sie sich an den Support.",
    );
  }
  let response: Response;
  try {
    response = await fetch(`${portalApiUrl}/api${path}`, {
      signal: AbortSignal.timeout(options.timeoutMs || 20_000),
      method: options.method ?? (options.body === undefined ? "GET" : "POST"),
      headers: {
        accept: "application/json",
        ...(options.body === undefined
          ? {}
          : { "content-type": "application/json" }),
        ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
      },
      ...(options.body === undefined
        ? {}
        : { body: JSON.stringify(options.body) }),
    });
  } catch {
    throw new Error(
      "Der Portalserver ist momentan nicht erreichbar. Bitte versuchen Sie es gleich noch einmal.",
    );
  }

  const data = (await response.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  if (!response.ok) {
    if(typeof window!=='undefined'&&response.status===400&&usageOutcome(path,options.method||(options.body===undefined?'GET':'POST'),options.body))window.dispatchEvent(new CustomEvent('un-usage-action',{detail:'form_error'}));
    const message = Array.isArray(data.message)
      ? data.message.join(" ")
      : data.message;
    throw new Error(
      typeof message === "string"
        ? message
        : "Die Anfrage konnte nicht verarbeitet werden.",
    );
  }
  if(typeof window!=='undefined'){const action=usageOutcome(path,options.method||(options.body===undefined?'GET':'POST'),options.body);if(action)window.dispatchEvent(new CustomEvent('un-usage-action',{detail:action}));}
  return data as T;
}

export function savePortalSession(token: string, remember: boolean) {
  const target = remember ? localStorage : sessionStorage;
  const other = remember ? sessionStorage : localStorage;
  other.removeItem("b2b-matching-session");
  target.setItem("b2b-matching-session", token);
}

export function getPortalSession() {
  if (typeof window === "undefined") return null;
  return (
    localStorage.getItem("b2b-matching-session") ??
    sessionStorage.getItem("b2b-matching-session")
  );
}

export function clearPortalSession() {
  if (typeof window === "undefined") return;
  localStorage.removeItem("b2b-matching-session");
  sessionStorage.removeItem("b2b-matching-session");
}

export function routeForRole(role: "buyer" | "provider" | "both" | undefined) {
  return role === "provider" ? "/portal/dienstleister" : "/portal/unternehmen";
}
