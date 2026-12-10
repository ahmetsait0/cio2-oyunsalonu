const LOCALHOST_ORIGIN_RE = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i;
const VERCEL_ORIGIN_RE = /^https:\/\/[a-z0-9-]+(\.[a-z0-9-]+)*\.vercel\.app$/i;

function parseExtraOrigins(): Set<string> {
  const raw = process.env.ALLOWED_ORIGINS ?? '';
  return new Set(
    raw
      .split(',')
      .map((item) => item.trim().replace(/\/+$/, ''))
      .filter(Boolean)
  );
}

/**
 * Sunucu CORS doğrulayıcısı:
 * - localhost & 127.0.0.1 (tüm portlar)
 * - *.vercel.app (üretim ve preview dağıtımları)
 * - ALLOWED_ORIGINS ortam değişkeninde tanımlanan özel alan adları
 */
export function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return true;
  const normalized = origin.trim().replace(/\/+$/, '');
  if (LOCALHOST_ORIGIN_RE.test(normalized)) return true;
  if (VERCEL_ORIGIN_RE.test(normalized)) return true;
  return parseExtraOrigins().has(normalized);
}
