'use client';

import { useEffect, useRef, useState } from 'react';
import { useCafeStore } from '@/stores/use-cafe-store';
import { useChatStore } from '@/stores/use-chat-store';
import { useMultiplayerStore } from '@/stores/use-multiplayer-store';

/**
 * Kahvehane içi canlı sohbet paneli (sağ alt köşe).
 * [Enter] veya [Y] ile mesaj yazma açılır, [ESC] ile oyuna dönülür.
 */
export function ChatPanel() {
  const hasEnteredCafe = useCafeStore((s) => s.hasEnteredCafe);
  const isPaused = useCafeStore((s) => s.isPaused);
  const posture = useCafeStore((s) => s.posture);
  const setChatInputFocused = useCafeStore((s) => s.setChatInputFocused);

  const playMode = useMultiplayerStore((s) => s.playMode);
  const localPlayerName = useMultiplayerStore((s) => s.localPlayerName);

  const messages = useChatStore((s) => s.messages);
  const isOpen = useChatStore((s) => s.isOpen);
  const unreadCount = useChatStore((s) => s.unreadCount);
  const setOpen = useChatStore((s) => s.setOpen);
  const toggleOpen = useChatStore((s) => s.toggleOpen);
  const sendMessage = useChatStore((s) => s.sendMessage);

  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const listEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) {
      listEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [isOpen, messages.length]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLElement &&
        (e.target.tagName === 'INPUT' ||
          e.target.tagName === 'TEXTAREA' ||
          e.target.tagName === 'SELECT' ||
          e.target.isContentEditable)
      ) {
        return;
      }

      const cafe = useCafeStore.getState();
      if (!cafe.hasEnteredCafe || cafe.isPaused) return;

      if (e.code === 'KeyY' && !e.repeat) {
        e.preventDefault();
        setOpen(true);
        if (document.pointerLockElement) {
          document.exitPointerLock();
        }
        requestAnimationFrame(() => inputRef.current?.focus());
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setOpen]);

  if (!hasEnteredCafe || isPaused) {
    return null;
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) {
      inputRef.current?.blur();
      return;
    }
    sendMessage(draft, playMode, localPlayerName);
    setDraft('');
  };

  return (
    <div
      className={`pointer-events-auto fixed right-3 z-20 flex flex-col items-end select-none ${
        posture === 'SEATED' ? 'bottom-16' : 'bottom-3'
      }`}
    >
      {!isOpen ? (
        <button
          type="button"
          onClick={() => toggleOpen()}
          className="flex cursor-pointer items-center gap-2 rounded-2xl border border-amber-300/35 bg-[#180f09]/88 px-3.5 py-2 text-xs font-semibold text-amber-100 shadow-xl backdrop-blur-md transition hover:border-amber-300/65"
        >
          <span>💬 Kahvehane Sohbeti</span>
          {unreadCount > 0 && (
            <span className="rounded-full bg-emerald-500 px-1.5 py-0.5 text-[10px] font-extrabold text-zinc-950">
              {unreadCount}
            </span>
          )}
          <kbd className="rounded bg-amber-300/15 px-1.5 py-0.5 font-mono text-[10px] text-amber-200">
            Y
          </kbd>
        </button>
      ) : (
        <div className="flex w-72 flex-col overflow-hidden rounded-2xl border border-amber-300/30 bg-[#170e09]/88 text-xs text-amber-50 shadow-2xl backdrop-blur-md sm:w-80">
          {/* Başlık */}
          <div className="flex items-center justify-between border-b border-amber-300/15 bg-black/25 px-3 py-1.5">
            <div className="flex items-center gap-1.5 font-bold text-amber-200">
              <span>💬</span>
              <span>Kahvehane Sohbeti</span>
            </div>
            <button
              type="button"
              onClick={() => toggleOpen()}
              className="cursor-pointer rounded px-1.5 py-0.5 text-[11px] text-amber-200/75 hover:bg-white/10 hover:text-amber-100"
            >
              Küçült
            </button>
          </div>

          {/* Mesaj Listesi */}
          <div className="max-h-40 min-h-[92px] space-y-1.5 overflow-y-auto px-3 py-2 text-[11px]">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={
                  msg.kind === 'waiter'
                    ? 'rounded-lg border border-amber-400/20 bg-amber-500/10 px-2 py-1 text-amber-100'
                    : msg.kind === 'system'
                      ? 'text-emerald-300/90 italic'
                      : 'text-amber-50/95'
                }
              >
                <span
                  className={`mr-1.5 font-bold ${
                    msg.kind === 'waiter'
                      ? 'text-amber-300'
                      : msg.kind === 'system'
                        ? 'text-emerald-300'
                        : 'text-sky-300'
                  }`}
                >
                  {msg.senderName}:
                </span>
                <span className="break-words">{msg.text}</span>
              </div>
            ))}
            <div ref={listEndRef} />
          </div>

          {/* Mesaj Yazma Kutusu */}
          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-1.5 border-t border-amber-300/15 bg-black/30 p-1.5"
          >
            <input
              ref={inputRef}
              type="text"
              maxLength={220}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onFocus={() => setChatInputFocused(true)}
              onBlur={() => setChatInputFocused(false)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  inputRef.current?.blur();
                }
              }}
              placeholder="Sohbete yaz... ([Y])"
              className="min-w-0 flex-1 rounded-lg border border-amber-300/20 bg-black/35 px-2.5 py-1 text-[11px] text-amber-50 placeholder-amber-200/40 outline-none focus:border-amber-400"
            />
            <button
              type="submit"
              className="cursor-pointer rounded-lg bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-[#1a0f07] transition hover:bg-amber-400"
            >
              Gönder
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
