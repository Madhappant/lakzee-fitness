import { addTelemetryBreadcrumb, reportClientError } from "../telemetry";
import {
  clearSecureRefreshToken,
  getSecureRefreshToken,
  setSecureRefreshToken,
} from "../native/secure-storage";
import { isNativeRuntime } from "@/utils/platform";
import type { ApiResponse, UserSummary } from "./types";

export const RUNTIME_API_STORAGE_KEY = "lakzee_api_base_url";

export function normalizeApiBaseUrl(rawUrl?: string | null): string {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return "";
    }
    let cleanPath = parsed.pathname.replace(/\/+$/, "");
    if (cleanPath.endsWith("/api/health")) {
      cleanPath = cleanPath.slice(0, -"/health".length);
    } else if (cleanPath.endsWith("/health")) {
      cleanPath = cleanPath.slice(0, -"/health".length);
    }
    if (!cleanPath.endsWith("/api")) {
      cleanPath = `${cleanPath}/api`;
    }
    parsed.pathname = cleanPath;
    parsed.search = "";
    parsed.hash = "";
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return "";
  }
}

export const DEFAULT_API_URL =
  normalizeApiBaseUrl(
    process.env.NEXT_PUBLIC_API_BASE_URL ||
      process.env.NEXT_PUBLIC_API_URL ||
      process.env.VITE_API_BASE_URL
  ) || "http://localhost:5000/api";

export const API_URL = DEFAULT_API_URL;
export const API_ORIGIN = API_URL.replace(/\/api\/?$/, "");

export function getRuntimeApiOverride(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(RUNTIME_API_STORAGE_KEY);
    if (!raw) return null;
    const normalized = normalizeApiBaseUrl(raw);
    return normalized || null;
  } catch {
    return null;
  }
}

export function setRuntimeApiUrl(rawUrl: string): string {
  const normalized = normalizeApiBaseUrl(rawUrl);
  if (!normalized) {
    throw new Error(
      "Enter a valid http:// or https:// backend URL (e.g. https://your-backend.onrender.com/api)."
    );
  }
  if (typeof window !== "undefined") {
    localStorage.setItem(RUNTIME_API_STORAGE_KEY, normalized);
  }
  return normalized;
}

export function clearRuntimeApiUrl(): void {
  if (typeof window !== "undefined") {
    localStorage.removeItem(RUNTIME_API_STORAGE_KEY);
  }
}

export function getApiUrl(): string {
  return getRuntimeApiOverride() || DEFAULT_API_URL;
}

export function getApiOrigin(): string {
  return getApiUrl().replace(/\/api\/?$/, "");
}

export function isLocalhostApiUrl(url = getApiUrl()): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  } catch {
    return false;
  }
}

export class ApiNetworkError extends Error {
  readonly targetUrl: string;
  readonly isLocalhostTarget: boolean;

  constructor(message: string, targetUrl: string) {
    super(message);
    this.name = "ApiNetworkError";
    this.targetUrl = targetUrl;
    this.isLocalhostTarget = isLocalhostApiUrl(targetUrl);
  }
}

export async function testApiConnection(rawUrl: string): Promise<{
  ok: boolean;
  normalizedUrl: string;
  message: string;
}> {
  const normalized = normalizeApiBaseUrl(rawUrl);
  if (!normalized) {
    return {
      ok: false,
      normalizedUrl: "",
      message: "Enter a valid http:// or https:// backend URL.",
    };
  }

  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  try {
    const controller = typeof AbortController !== "undefined" ? new AbortController() : undefined;
    if (controller) {
      timeoutId = setTimeout(() => controller.abort(), 45_000);
    }
    const res = await fetch(`${normalized}/health`, {
      method: "GET",
      credentials: "omit",
      signal: controller?.signal,
    });
    if (!res.ok) {
      return {
        ok: false,
        normalizedUrl: normalized,
        message: `Server replied HTTP ${res.status}. Verify this URL points to your Lakzee backend.`,
      };
    }
    const body = (await res.json().catch(() => null)) as { db?: string } | null;
    return {
      ok: true,
      normalizedUrl: normalized,
      message:
        body?.db === "up"
          ? "Connected to studio API & database."
          : "Connected to studio API.",
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return {
      ok: false,
      normalizedUrl: normalized,
      message: isAbort
        ? `Connection to ${normalized}/health timed out. Please retry.`
        : `Cannot reach ${normalized}/health. Check internet connection or server URL.`,
    };
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }
}

export const resolveMediaUrl = (path?: string | null): string => {
  if (!path) return "";
  if (path.startsWith("http://") || path.startsWith("https://") || path.startsWith("blob:")) {
    return path;
  }
  return `${getApiOrigin()}${path.startsWith("/") ? path : `/${path}`}`;
};

export const getAuthToken = (): string | null => {
  if (typeof window !== "undefined") {
    return localStorage.getItem("lakzee_token");
  }
  return null;
};

export const ACTIVE_BRANCH_STORAGE_KEY = "lakzee_active_branch_id";

export const getStoredActiveBranch = (): string => {
  if (typeof window === "undefined") return "all";
  return localStorage.getItem(ACTIVE_BRANCH_STORAGE_KEY) || "all";
};

export const setStoredActiveBranch = (branchId: string): void => {
  if (typeof window !== "undefined") {
    localStorage.setItem(ACTIVE_BRANCH_STORAGE_KEY, branchId);
  }
};

function getSuperAdminBranchHeader(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const rawUser = localStorage.getItem("lakzee_user");
    if (!rawUser) return null;
    const parsed = JSON.parse(rawUser) as { role?: string };
    if (parsed?.role !== "SUPER_ADMIN") return null;
    return getStoredActiveBranch();
  } catch {
    return null;
  }
}

export const clearClientSessionStorage = () => {
  if (typeof window !== "undefined") {
    localStorage.removeItem("lakzee_token");
    localStorage.removeItem("lakzee_user");
    localStorage.removeItem("lakzee_swr_cache_v1");
    localStorage.removeItem(ACTIVE_BRANCH_STORAGE_KEY);
    if (isNativeRuntime()) {
      void clearSecureRefreshToken();
    }
  }
};

function getSessionExpiredLoginUrl(): string {
  return isNativeRuntime() ? "/login/?session_expired=1" : "/login?session_expired=1";
}

export const redirectOnMissingToken = () => {
  const token = getAuthToken();
  if (!token && typeof window !== "undefined") {
    window.location.href = getSessionExpiredLoginUrl();
    throw new Error("No authentication token found. Please log in.");
  }
  return token;
};

export interface RefreshedSessionPayload {
  user: UserSummary;
  token: string;
  accessToken: string;
  refreshToken?: string;
}

const NO_REFRESH_PATHS = ["/auth/login", "/auth/register", "/auth/refresh", "/auth/logout"];
let activeRefreshPromise: Promise<RefreshedSessionPayload | null> | null = null;

/**
 * Single-flight refresh call using the HttpOnly refresh cookie (web) or OS secure storage
 * + `X-Client-Type: native` (Android/iOS/Windows) so concurrent expired requests recover once.
 */
export async function refreshSessionSingleFlight(): Promise<RefreshedSessionPayload | null> {
  if (typeof window === "undefined") return null;
  if (activeRefreshPromise) return activeRefreshPromise;

  activeRefreshPromise = (async () => {
    try {
      const nativeMode = isNativeRuntime();
      const requestHeaders: Record<string, string> = {};
      let requestBody: string | undefined;

      if (nativeMode) {
        requestHeaders["X-Client-Type"] = "native";
        requestHeaders["Content-Type"] = "application/json";
        const storedRefreshToken = await getSecureRefreshToken();
        if (!storedRefreshToken) return null;
        requestBody = JSON.stringify({ refreshToken: storedRefreshToken });
      }

      const res = await fetch(`${getApiUrl()}/auth/refresh`, {
        method: "POST",
        credentials: nativeMode ? "omit" : "include",
        headers: requestHeaders,
        body: requestBody,
      });
      if (!res.ok) return null;

      const json = (await res.json().catch(() => null)) as {
        data?: Partial<RefreshedSessionPayload>;
      } | null;
      const nextToken = json?.data?.accessToken || json?.data?.token;
      if (!nextToken || typeof nextToken !== "string") return null;

      localStorage.setItem("lakzee_token", nextToken);
      if (json?.data?.user) {
        localStorage.setItem("lakzee_user", JSON.stringify(json.data.user));
      }
      if (nativeMode && typeof json?.data?.refreshToken === "string") {
        await setSecureRefreshToken(json.data.refreshToken);
      }

      return {
        user: json?.data?.user as UserSummary,
        token: json?.data?.token || nextToken,
        accessToken: nextToken,
        refreshToken: json?.data?.refreshToken,
      };
    } catch {
      return null;
    } finally {
      activeRefreshPromise = null;
    }
  })();

  return activeRefreshPromise;
}

async function refreshAccessToken(): Promise<string | null> {
  const session = await refreshSessionSingleFlight();
  return session?.accessToken ?? null;
}

async function reportFailedResponse(
  res: Response,
  fallbackMessage: string,
  redirectOnUnauthorized: boolean
): Promise<never> {
  addTelemetryBreadcrumb("api", `${res.status} ${res.url.split("?")[0]}`);
  if (res.status >= 500 && typeof window !== "undefined") {
    reportClientError(new Error(`API ${res.status}: ${fallbackMessage}`), {
      route: window.location.pathname,
    });
  }
  if (redirectOnUnauthorized && res.status === 401 && typeof window !== "undefined") {
    clearClientSessionStorage();
    window.location.href = getSessionExpiredLoginUrl();
  }
  const err = (await res.json().catch(() => ({}))) as { message?: string };
  throw new Error(err.message || fallbackMessage);
}

export async function handleApiResponse<T = unknown>(
  res: Response,
  fallbackMessage: string,
  options: { redirectOnUnauthorized?: boolean } = {}
): Promise<T> {
  const { redirectOnUnauthorized = true } = options;
  if (!res.ok) {
    return reportFailedResponse(res, fallbackMessage, redirectOnUnauthorized);
  }
  return res.json() as Promise<T>;
}

export interface ApiRequestOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
  requireAuth?: boolean;
  includeAuth?: boolean;
  redirectOnUnauthorized?: boolean;
}

async function fetchWithAutoRefresh(
  path: string,
  options: ApiRequestOptions = {}
): Promise<{ res: Response; redirectOnUnauthorized: boolean }> {
  const {
    body,
    headers,
    requireAuth = true,
    includeAuth = requireAuth,
    redirectOnUnauthorized = requireAuth,
    ...rest
  } = options;

  let token = requireAuth
    ? redirectOnMissingToken()
    : includeAuth
      ? getAuthToken()
      : null;

  const buildHeaders = (bearerToken: string | null): Headers => {
    const h = new Headers(headers);
    if (bearerToken) {
      h.set("Authorization", `Bearer ${bearerToken}`);
    }
    if (isNativeRuntime() && path.includes("/auth/") && !h.has("X-Client-Type")) {
      h.set("X-Client-Type", "native");
    }
    const superAdminBranch = getSuperAdminBranchHeader();
    if (superAdminBranch && !h.has("X-Branch-Id") && (requireAuth || includeAuth)) {
      h.set("X-Branch-Id", superAdminBranch);
    }
    return h;
  };

  const resolvedHeaders = buildHeaders(token);

  let resolvedBody: BodyInit | undefined;
  if (body !== undefined && body !== null) {
    if (typeof FormData !== "undefined" && body instanceof FormData) {
      resolvedBody = body;
    } else if (typeof body === "string") {
      if (!resolvedHeaders.has("Content-Type")) {
        resolvedHeaders.set("Content-Type", "application/json");
      }
      resolvedBody = body;
    } else {
      if (!resolvedHeaders.has("Content-Type")) {
        resolvedHeaders.set("Content-Type", "application/json");
      }
      resolvedBody = JSON.stringify(body);
    }
  }

  const activeApiUrl = getApiUrl();
  const url = path.startsWith("http")
    ? path
    : `${activeApiUrl}${path.startsWith("/") ? path : `/${path}`}`;
  const nativeMode = isNativeRuntime();
  const requestCredentials: RequestCredentials = nativeMode ? "omit" : "include";

  const performFetch = async (fetchHeaders: Headers): Promise<Response> => {
    try {
      return await fetch(url, {
        ...rest,
        credentials: requestCredentials,
        headers: fetchHeaders,
        body: resolvedBody,
      });
    } catch {
      const origin = getApiOrigin();
      const diagnostic =
        nativeMode && isLocalhostApiUrl(activeApiUrl)
          ? `Cannot reach server at ${activeApiUrl}. Open Server Connection below and enter your live HTTPS backend URL.`
          : `Unable to reach server (${origin}). Check your internet connection or wait a moment if the backend is waking up.`;
      addTelemetryBreadcrumb("api", `network_error ${path.split("?")[0]}`);
      throw new ApiNetworkError(diagnostic, activeApiUrl);
    }
  };

  let res = await performFetch(resolvedHeaders);

  const canAttemptRefresh =
    res.status === 401 &&
    (requireAuth || includeAuth) &&
    !NO_REFRESH_PATHS.some((skip) => path.includes(skip));

  if (canAttemptRefresh) {
    const refreshedToken = await refreshAccessToken();
    if (refreshedToken) {
      token = refreshedToken;
      const retryHeaders = buildHeaders(token);
      if (
        resolvedBody !== undefined &&
        !(typeof FormData !== "undefined" && resolvedBody instanceof FormData) &&
        !retryHeaders.has("Content-Type")
      ) {
        retryHeaders.set("Content-Type", "application/json");
      }
      res = await performFetch(retryHeaders);
    }
  }

  return { res, redirectOnUnauthorized };
}

export async function apiRequest<T = ApiResponse<unknown>>(
  path: string,
  options: ApiRequestOptions = {},
  fallbackMessage = "Request failed"
): Promise<T> {
  const { res, redirectOnUnauthorized } = await fetchWithAutoRefresh(path, options);
  return handleApiResponse<T>(res, fallbackMessage, { redirectOnUnauthorized });
}

function resolveDownloadFilename(
  res: Response,
  explicitFilename?: string,
  fallbackFilename = "download.bin"
): string {
  if (explicitFilename?.trim()) return explicitFilename.trim();
  const disposition = res.headers.get("Content-Disposition") || "";
  const match = disposition.match(/filename\*?=(?:UTF-8''|")?([^";\r\n"]+)/i);
  if (match?.[1]) {
    try {
      return decodeURIComponent(match[1].trim());
    } catch {
      return match[1].trim();
    }
  }
  return fallbackFilename;
}

export async function apiDownloadBlob(
  path: string,
  options: ApiRequestOptions & {
    filename?: string;
    fallbackFilename?: string;
    fallbackMessage?: string;
  } = {}
): Promise<void> {
  const { filename, fallbackFilename, fallbackMessage = "Failed to download file", ...requestOptions } =
    options;
  const { res, redirectOnUnauthorized } = await fetchWithAutoRefresh(path, {
    method: "GET",
    ...requestOptions,
  });

  if (!res.ok) {
    await reportFailedResponse(res, fallbackMessage, redirectOnUnauthorized);
  }

  const blob = await res.blob();
  const resolvedName = resolveDownloadFilename(res, filename, fallbackFilename);
  const { saveOrShareBlob } = await import("../native/bridge");
  await saveOrShareBlob(blob, resolvedName);
}
