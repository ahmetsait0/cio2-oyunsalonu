'use client';

import { useEffect, useState } from 'react';
import {
  probeServerHealth,
  resetSavedServerUrl,
  resolveServerConfig,
  saveServerUrl,
  type ResolvedServerConfig,
} from '@/lib/server-connection';

const SOURCE_LABELS: Record<ResolvedServerConfig['source'], string> = {
  query: 'URL (?server=)',
  localStorage: 'Kayıtlı Ayar',
  env: 'NEXT_PUBLIC_WS_URL',
  devFallback: 'Yerel Geliştirme',
  unset: 'Ayarlı Değil',
};

/**
 * Giriş/duraklatma ekranı köşesinde yer alan küçük sunucu adresi ayar alanı.
 * Öncelik sırası: ?server= -> localStorage -> NEXT_PUBLIC_WS_URL -> localhost:3001 (dev)
 */
export function ServerSettingsPopover() {
  const [open, setOpen] = useState(false);
  const [resolved, setResolved] = useState<ResolvedServerConfig>({
    url: null,
    httpBaseUrl: null,
    source: 'unset',
  });
  const [inputValue, setInputValue] = useState('');
  const [status, setStatus] = useState<
    | { kind: 'idle' }
    | { kind: 'checking' }
    | { kind: 'online'; latencyMs: number }
    | { kind: 'offline'; error: string }
  >({ kind: 'idle' });

  const runHealthCheck = async (targetUrl: string | null) => {
    if (!targetUrl) {
      setStatus({ kind: 'offline', error: 'Sunucu adresi tanımsız' });
      return;
    }
    setStatus({ kind: 'checking' });
    const res = await probeServerHealth(targetUrl);
    if (res.ok) {
      setStatus({ kind: 'online', latencyMs: res.latencyMs });
    } else {
      setStatus({ kind: 'offline', error: res.error });
    }
  };

  useEffect(() => {
    const cfg = resolveServerConfig();
    setResolved(cfg);
    setInputValue(cfg.url ?? '');
    void runHealthCheck(cfg.url);
  }, []);

  const handleSave = () => {
    const updated = saveServerUrl(inputValue);
    setResolved(updated);
    setInputValue(updated.url ?? '');
    void runHealthCheck(updated.url);
  };

  const handleReset = () => {
    const updated = resetSavedServerUrl();
    setResolved(updated);
    setInputValue(updated.url ?? '');
    void runHealthCheck(updated.url);
  };

  const dotClass =
    status.kind === 'online'
      ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]'
      : status.kind === 'checking'
        ? 'bg-amber-300 animate-pulse'
        : 'bg-rose-400/80';

  return (
    <div className="fixed right-4 top-4 z-40">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex cursor-pointer items-center gap-2 rounded-xl border border-amber-300/25 bg-[#1b110a]/85 px-3 py-1.5 text-xs text-amber-100/90 shadow-lg backdrop-blur-md transition hover:border-amber-300/50 hover:bg-[#26170d]"
        title="Sunucu bağlantısını değiştir"
      >
        <span className={`h-2 w-2 rounded-full ${dotClass}`} />
        <span>Sunucu</span>
        {status.kind === 'online' && (
          <span className="font-mono text-[11px] text-emerald-300">{status.latencyMs}ms</span>
        )}
        <span className="opacity-70">⚙</span>
      </button>

      {open && (
        <div className="mt-2 w-80 rounded-2xl border border-amber-300/30 bg-[#170f09]/95 p-4 text-left text-amber-50 shadow-2xl backdrop-blur-xl">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-300">
              Sunucu Bağlantısı
            </h3>
            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-200">
              {SOURCE_LABELS[resolved.source]}
            </span>
          </div>

          <input
            type="text"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            placeholder="wss://tünel-adresi.trycloudflare.com"
            className="w-full rounded-lg border border-amber-200/20 bg-black/40 px-2.5 py-1.5 font-mono text-xs text-amber-50 placeholder:text-amber-200/35 focus:border-amber-400/60 focus:outline-none"
          />

          <div className="mt-2.5 flex items-center gap-2">
            <button
              type="button"
              onClick={handleSave}
              className="flex-1 cursor-pointer rounded-lg bg-amber-500/80 px-2.5 py-1.5 text-xs font-semibold text-[#1a0f07] transition hover:bg-amber-400"
            >
              Kaydet & Test Et
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="cursor-pointer rounded-lg border border-amber-200/20 bg-white/5 px-2.5 py-1.5 text-xs text-amber-100/80 transition hover:bg-white/10"
            >
              Sıfırla
            </button>
          </div>

          <div className="mt-2.5 flex items-center justify-between text-[11px] text-amber-200/75">
            <span>
              {status.kind === 'online'
                ? `Çevrimiçi (${status.latencyMs} ms)`
                : status.kind === 'checking'
                  ? 'Kontrol ediliyor...'
                  : status.kind === 'offline'
                    ? `Çevrimdışı: ${status.error}`
                    : 'Hazır'}
            </span>
            <button
              type="button"
              onClick={() => void runHealthCheck(resolved.url)}
              className="cursor-pointer underline decoration-amber-300/40 hover:text-amber-100"
            >
              Yenile
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
