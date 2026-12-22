import type { Position, Application, CreateApplicationData } from "./types";

export function getAPIURL() {
  const envApiUrl = process.env.NEXT_PUBLIC_API_URL;
  if (envApiUrl) return envApiUrl;

  // During SSR, `window` is not available; use a relative fallback.
  if (typeof window === "undefined") return "/api";

  return window.location.hostname === "localhost"
    ? "http://localhost:8000/api"
    : "/api";
}

export function getCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const prefix = `${name}=`;
  let value: string | null = null;
  // Iterate over every cookie and keep the last match. Browsers can hold
  // multiple cookies with the same name.
  for (const part of document.cookie.split("; ")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      value = trimmed.slice(prefix.length);
    }
  }
  return value || null;
}

/**
 * Return a CSRF token usable in the X-CSRFToken header.
 *
 * Reads the readable csrftoken cookie first; if it is missing, asks the
 * backend for one (which also sets a fresh csrftoken cookie on the response).
 */
export async function getCsrfToken(): Promise<string | null> {
  const fromCookie = getCookie("csrftoken");
  if (fromCookie) return fromCookie;

  try {
    const response = await fetch(`${getAPIURL()}/auth/csrf`, {
      method: "GET",
      credentials: "include",
    });
    if (response.ok) {
      const data = await response.json();
      return getCookie("csrftoken") || data?.csrf_token || null;
    }
  } catch {
    // Ignore. The subsequent request will surface any server-side CSRF error.
  }
  return null;
}

async function fetchAPI(endpoint: string, options: RequestInit = {}) {
  const API_URL = getAPIURL();
  const url = `${API_URL}${endpoint}`;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  const method = (options.method || "GET").toUpperCase();
  if (["POST", "PUT", "PATCH", "DELETE"].includes(method)) {
    const csrfToken = await getCsrfToken();
    if (csrfToken) {
      headers["X-CSRFToken"] = csrfToken;
    }
  }

  // Merge with provided headers
  if (options.headers) {
    Object.entries(options.headers).forEach(([key, value]) => {
      if (value) headers[key] = String(value);
    });
  }

  const response = await fetch(url, {
    ...options,
    headers,
    credentials: "include",
  });

  if (!response.ok) {
    const errorData = await response
      .json()
      .catch(() => ({ message: "Request failed" }));
    const errorObj = new Error(
      errorData.message || errorData.detail || `HTTP ${response.status}`,
    ) as Error & { fieldErrors?: Record<string, unknown>; status: number };
    errorObj.status = response.status;
    errorObj.fieldErrors = errorData;
    throw errorObj;
  }

  return response.json();
}

export const positionAPI = {
  async getAll() {
    return fetchAPI("/positions/") as Promise<{
      open_positions: Position[];
      my_positions: Position[];
    }>;
  },

  async getOpen() {
    return fetchAPI("/open-positions/") as Promise<Position[]>;
  },

  async getById(id: number) {
    return fetchAPI(`/positions/${id}/`) as Promise<Position>;
  },
};

export const applicationAPI = {
  async getAll() {
    return fetchAPI("/applications/") as Promise<Application[]>;
  },

  async getByPositionId(id: number) {
    return fetchAPI(`/applications/by-position/${id}/`) as Promise<Application>;
  },

  async create(data: CreateApplicationData) {
    return fetchAPI("/applications/", {
      method: "POST",
      body: JSON.stringify(data),
    }) as Promise<Application>;
  },

  async update(id: number, data: Partial<CreateApplicationData>) {
    return fetchAPI(`/applications/${id}/`, {
      method: "PATCH",
      body: JSON.stringify(data),
    }) as Promise<Application>;
  },

  async delete(id: number) {
    return fetchAPI(`/applications/${id}/`, {
      method: "DELETE",
    });
  },
};
