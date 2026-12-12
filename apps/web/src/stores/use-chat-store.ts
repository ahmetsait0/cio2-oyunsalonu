import { create } from 'zustand';
import type { ChatMessagePayload } from '@kafe101/shared';
import { getActiveSocket } from '@/lib/socket-client';
import { soundManager } from '@/lib/sound-manager';
import { useCafeStore } from './use-cafe-store';

const MAX_CHAT_MESSAGES = 80;

const SOLO_WAITER_REPLIES = [
  'Çaylar ocağın üzerinde demleniyor abim, isteyen söylesin!',
  'Portakallı, kivili, muzlu oraletimiz taze çıktı efendim.',
  'Afiyet olsun, oyunda bol şanslar!',
  'Kuşburnu ve ıhlamur da var, üşüyene birebir!',
] as const;

interface ChatStoreState {
  messages: ChatMessagePayload[];
  isOpen: boolean;
  unreadCount: number;

  setOpen: (open: boolean) => void;
  toggleOpen: () => void;
  resetChat: () => void;
  receiveMessage: (msg: ChatMessagePayload) => void;
  sendMessage: (
    text: string,
    playMode: 'menu' | 'solo' | 'multiplayer',
    localName: string
  ) => void;
}

let soloMsgSeq = 0;

export const useChatStore = create<ChatStoreState>((set, get) => ({
  messages: [
    {
      id: 'welcome_chat',
      senderId: 'npc_waiter',
      senderName: 'Çaycı Hüseyin Usta',
      text: 'KAFE 101’e hoş geldiniz! Çay, oralet, muz, kuşburnu veya ıhlamur isterseniz buradayım.',
      kind: 'waiter',
      timestampMs: Date.now(),
    },
  ],
  isOpen: true,
  unreadCount: 0,

  setOpen: (isOpen) =>
    set((s) => ({
      isOpen,
      unreadCount: isOpen ? 0 : s.unreadCount,
    })),

  toggleOpen: () =>
    set((s) => {
      const nextOpen = !s.isOpen;
      return {
        isOpen: nextOpen,
        unreadCount: nextOpen ? 0 : s.unreadCount,
      };
    }),

  resetChat: () =>
    set({
      messages: [
        {
          id: 'welcome_chat',
          senderId: 'npc_waiter',
          senderName: 'Çaycı Hüseyin Usta',
          text: 'KAFE 101’e hoş geldiniz! Çay, oralet, muz, kuşburnu veya ıhlamur isterseniz buradayım.',
          kind: 'waiter',
          timestampMs: Date.now(),
        },
      ],
      unreadCount: 0,
    }),

  receiveMessage: (msg) => {
    soundManager.play('chat_msg', undefined, 0.55);
    set((s) => ({
      messages: [...s.messages.slice(-(MAX_CHAT_MESSAGES - 1)), msg],
      unreadCount: s.isOpen ? 0 : s.unreadCount + 1,
    }));
  },

  sendMessage: (text, playMode, localName) => {
    const clean = text.trim();
    if (!clean) return;

    if (playMode === 'multiplayer') {
      const socket = getActiveSocket();
      if (!socket || !socket.connected) {
        useCafeStore.getState().showToast('Sunucu bağlantısı yok.');
        return;
      }
      socket.emit('chat:send', { text: clean }, (ack) => {
        if (ack && !ack.ok) {
          useCafeStore.getState().showToast(ack.error);
        }
      });
      return;
    }

    soloMsgSeq += 1;
    const playerMsg: ChatMessagePayload = {
      id: `solo_chat_${soloMsgSeq}`,
      senderId: 'local_solo',
      senderName: localName || 'Sen',
      text: clean,
      kind: 'player',
      timestampMs: Date.now(),
    };
    get().receiveMessage(playerMsg);

    const lower = clean.toLowerCase();
    if (
      lower.includes('çay') ||
      lower.includes('oralet') ||
      lower.includes('muz') ||
      lower.includes('ıhlamur') ||
      lower.includes('kuşburnu') ||
      lower.includes('selam')
    ) {
      setTimeout(() => {
        soloMsgSeq += 1;
        const reply =
          SOLO_WAITER_REPLIES[soloMsgSeq % SOLO_WAITER_REPLIES.length]!;
        get().receiveMessage({
          id: `solo_waiter_${soloMsgSeq}`,
          senderId: 'npc_waiter',
          senderName: 'Çaycı Hüseyin Usta',
          text: reply,
          kind: 'waiter',
          timestampMs: Date.now(),
        });
      }, 650);
    }
  },
}));
