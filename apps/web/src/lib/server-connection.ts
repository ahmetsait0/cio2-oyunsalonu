import type { ServerHealthResponse } from '@kafe101/shared';

export const SERVER_URL_STORAGE_KEY = 'kafe101_server_url';

export type ServerUrlSource = 'query' | 'localStorage' | 'env' | 'devFallback' | 'unset';

export interface ResolvedServerConfig {
  url: string | null;
  httpBaseUrl: string | null;
  source: ServerUrlSource;
}

/**
 * Kullanıcının girdiği ws/wss/http/https sunucu adresini normalize eder.
 */
export function normalizeServerUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const withScheme = /^[a-z]+:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (!['http:', 'https:', 'ws:', 'wss:'].includes(parsed.protocol)) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export function toHttpBaseUrl(url: string | null): string | null {
  if (!url) return null;
  return url.replace(/^wss:/i, 'https:').replace(/^ws:/i, 'http:').replace(/\/+$/, '');
}

/**
 * Bağlantı önceliği:
 * 1) URL parametresi (?server=...)
 * 2) localStorage ('kafe101_server_url')
 * 3) NEXT_PUBLIC_WS_URL
 * 4) Yalnızca localhost üzerindeyken http://localhost:3001
 */
export function resolveServerConfig(): ResolvedServerConfig {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const fromQuery = normalizeServerUrl(params.get('server'));
    if (fromQuery) {
      return { url: fromQuery, httpBaseUrl: toHttpBaseUrl(fromQuery), source: 'query' };
    }

    try {
      const fromStorage = normalizeServerUrl(window.localStorage.getItem(SERVER_URL_STORAGE_KEY));
      if (fromStorage) {
        return { url: fromStorage, httpBaseUrl: toHttpBaseUrl(fromStorage), source: 'localStorage' };
      }
    } catch {
      // Gizli sekme veya depolama kısıtı durumunda devam et
    }
  }

  const fromEnv = normalizeServerUrl(
    process.env.NEXT_PUBLIC_WS_URL?.trim() || process.env.VITE_WS_URL?.trim()
  );
  if (fromEnv) {
    return { url: fromEnv, httpBaseUrl: toHttpBaseUrl(fromEnv), source: 'env' };
  }

  if (
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
  ) {
    const devUrl = 'http://localhost:3001';
    return { url: devUrl, httpBaseUrl: devUrl, source: 'devFallback' };
  }

  return { url: null, httpBaseUrl: null, source: 'unset' };
}

export function saveServerUrl(raw: string): ResolvedServerConfig {
  const normalized = normalizeServerUrl(raw);
  if (typeof window !== 'undefined') {
    try {
      if (normalized) {
        window.localStorage.setItem(SERVER_URL_STORAGE_KEY, normalized);
      } else {
        window.localStorage.removeItem(SERVER_URL_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }
  return resolveServerConfig();
}

export function resetSavedServerUrl(): ResolvedServerConfig {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(SERVER_URL_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  return resolveServerConfig();
}

export async function probeServerHealth(
  url: string
): Promise<{ ok: true; latencyMs: number; data: ServerHealthResponse } | { ok: false; error: string }> {
  const httpBase = toHttpBaseUrl(normalizeServerUrl(url));
  if (!httpBase) {
    return { ok: false, error: 'Geçersiz sunucu adresi' };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  const start = performance.now();

  try {
    const response = await fetch(`${httpBase}/health`, {
      method: 'GET',
      signal: controller.signal,
      cache: 'no-store',
    });
    if (!response.ok) {
      return { ok: false, error: `HTTP ${response.status}` };
    }
    const data = (await response.json()) as ServerHealthResponse;
    return {
      ok: true,
      latencyMs: Math.max(1, Math.round(performance.now() - start)),
      data,
    };
  } catch (err) {
    const message = err instanceof Error && err.name === 'AbortError' ? 'Zaman aşımı' : 'Bağlanılamadı';
    return { ok: false, error: message };
  } finally {
    clearTimeout(timeout);
  }
}
