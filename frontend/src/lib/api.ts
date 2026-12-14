import { toHumanErrorMessage, toNetworkErrorMessage } from "@/lib/error-messages";

export class ApiError extends Error {
  status: number;
  code: string;
  rawMessage: string;

  constructor(status: number, code: string, message: string, rawMessage = "") {
    super(message);
    this.status = status;
    this.code = code;
    this.rawMessage = rawMessage;
  }
}

const API_BASE = process.env.NEXT_PUBLIC_API_BASE || "";

let csrfFallback = "";
let onUnauthorizedHandler: (() => void) | null = null;

export function setCsrfToken(token: string) {
  csrfFallback = token;
}

export function setOnUnauthorized(fn: () => void) {
  onUnauthorizedHandler = fn;
}

function readCookie(name: string): string {
  if (typeof document === "undefined") return "";
  const prefix = `${name}=`;
  const parts = document.cookie.split(";");
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length));
    }
  }
  return "";
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { skipAuthRedirect?: boolean } = {}
): Promise<T> {
  const { skipAuthRedirect, headers: extraHeaders, ...rest } = options;
  const method = (rest.method || "GET").toUpperCase();
  const headers = new Headers(extraHeaders);

  if (rest.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  if (["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    const csrf = readCookie("dlms_csrf") || csrfFallback;
    if (csrf) {
      headers.set("X-CSRF-Token", csrf);
    }
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...rest,
      method,
      headers,
      credentials: "include",
    });
  } catch {
    throw new ApiError(0, "network_error", toNetworkErrorMessage());
  }

  if (res.status === 401 && !skipAuthRedirect && onUnauthorizedHandler) {
    onUnauthorizedHandler();
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    const envelope = data as { error?: { code?: string; message?: string } } | null;
    const code = envelope?.error?.code || "request_failed";
    const rawMessage = envelope?.error?.message || "";
    const message = toHumanErrorMessage({ status: res.status, code, rawMessage });
    throw new ApiError(res.status, code, message, rawMessage);
  }

  return data as T;
}
