import { create } from 'zustand';
import {
  BEVERAGE_CATALOG,
  CAFE_PROPS,
  OKEY_SEATS,
  SOCIAL_CONSTANTS,
  SURFACE_SLOTS,
  TEA_STATIONS,
  type BeverageType,
  type CafeEnvironmentState,
  type EmoteEventPayload,
  type EnvEffectPayload,
  type HeldItemKind,
  type HeldItemRef,
  type PourEventPayload,
  type QuickEmoteId,
  type SipEventPayload,
  type SlapEventPayload,
  type SurfaceSlotSpec,
  type TeaCupState,
  type TeaOfferEventPayload,
  type TeapotBrewStatus,
  type WaiterServedPayload,
  type WorldPropsState,
} from '@kafe101/shared';
import { getActiveSocket } from '@/lib/socket-client';
import { soundManager } from '@/lib/sound-manager';
import { useCafeStore } from './use-cafe-store';
import {
  transientMotion,
  triggerPourPulse,
  triggerRemoteSipAnim,
  triggerRemoteSlapAttackAnim,
  triggerRemoteSlapHitAnim,
  triggerRemoteTespihAnim,
  triggerRemoteWaveAnim,
  triggerSipPulse,
  triggerSlapHitTrauma,
  triggerSlapSwingPulse,
  triggerTespihClickPulse,
  triggerWavePulse,
} from './use-transient-store';

export interface ActiveSpeechBubble {
  id: number;
  text: string;
  kind: 'wave' | 'quick' | 'slap' | 'tea';
  expiresAtMs: number;
}

export interface SocialFeedItem {
  id: number;
  text: string;
  timestampMs: number;
}

export interface ActivePourVisual {
  glassId: string;
  position: [number, number, number];
  startedAtMs: number;
  endsAtMs: number;
}

function createInitialClientEnv(): CafeEnvironmentState {
  return {
    lightsOn: true,
    fanSpeed: 1,
    tvChannel: 'match',
    tvHitNonce: 0,
    stoveFireBoostUntilMs: null,
    stoveDoorOpenUntilMs: null,
    chestnuts: {
      count: 0,
      cookProgress: 0,
      isCooked: false,
    },
    tespihHolderId: null,
    newspaperHolderId: null,
  };
}

function createInitialClientProps(): WorldPropsState {
  return {
    teapot: {
      id: 'main_teapot',
      location: 'counter',
      holderId: null,
      waterLevel: 100,
      brewProgress: 0,
      brewStatus: 'cold',
      temperature: 24,
      isBrewed: false,
      pouringUntilMs: null,
    },
    tray: {
      id: 'main_tray',
      location: 'counter',
      holderId: null,
      surfaceSlotId: null,
    },
    glasses: [
      {
        id: 'glass_0',
        location: 'counter',
        holderId: null,
        surfaceSlotId: 'counter_glass_0',
        fillLevel: 0,
        temperature: 24,
        beverage: 'tea',
      },
      {
        id: 'glass_1',
        location: 'counter',
        holderId: null,
        surfaceSlotId: 'counter_glass_1',
        fillLevel: 0,
        temperature: 24,
        beverage: 'tea',
      },
      {
        id: 'glass_2',
        location: 'counter',
        holderId: null,
        surfaceSlotId: 'counter_glass_2',
        fillLevel: 0,
        temperature: 24,
        beverage: 'tea',
      },
      {
        id: 'glass_3',
        location: 'counter',
        holderId: null,
        surfaceSlotId: 'counter_glass_3',
        fillLevel: 0,
        temperature: 24,
        beverage: 'tea',
      },
    ],
  };
}

function distXZ(a: readonly [number, number, number], b: readonly [number, number, number]): number {
  return Math.hypot(a[0] - b[0], a[2] - b[2]);
}

function computeStatus(
  location: 'counter' | 'stove' | 'held',
  brewProgress: number,
  waterLevel: number,
  temperature: number
): TeapotBrewStatus {
  if (brewProgress >= 100 && waterLevel >= 15) return 'brewed';
  if ((location === 'stove' && waterLevel >= 15) || temperature >= 40 || brewProgress > 0) {
    return 'heating';
  }
  return 'cold';
}

export function getSlotPosition(slotId: string | null | undefined): [number, number, number] {
  const found = SURFACE_SLOTS.find((s) => s.id === slotId);
  if (found) return [found.position[0], found.position[1], found.position[2]];
  return [SURFACE_SLOTS[0]!.position[0], SURFACE_SLOTS[0]!.position[1], SURFACE_SLOTS[0]!.position[2]];
}

export function getBrewStatusLabel(status: TeapotBrewStatus, progress: number): string {
  if (status === 'brewed') return 'Demlendi';
  if (status === 'heating') return `Isınıyor %${Math.round(progress)}`;
  return 'Soğuk';
}

let feedSeq = 0;
let bubbleSeq = 0;
let slapFlashTimer: ReturnType<typeof setTimeout> | null = null;
let pourClearTimer: ReturnType<typeof setTimeout> | null = null;

interface SocialStoreState {
  props: WorldPropsState;
  env: CafeEnvironmentState;
  localHeldItem: HeldItemRef | null;
  activeBubbles: Record<string, ActiveSpeechBubble>;
  socialFeed: SocialFeedItem[];
  activePour: ActivePourVisual | null;
  slapFlashActive: boolean;
  slapCooldownUntilMs: number;
  soundMuted: boolean;
  beverageMenuOpen: boolean;
  waiterNearby: boolean;

  resetSocialState: () => void;
  setSoundMuted: (muted: boolean) => void;
  toggleSoundMuted: () => void;
  setBeverageMenuOpen: (open: boolean) => void;
  setWaiterNearby: (nearby: boolean) => void;
  applyServerProps: (props: WorldPropsState, localPlayerId: string | null) => void;
  applyServerEnv: (env: CafeEnvironmentState, localPlayerId: string | null) => void;
  handleServerEnvEffect: (payload: EnvEffectPayload, localPlayerId: string | null) => void;
  handleServerTeaPoured: (payload: PourEventPayload, localPlayerId: string | null) => void;
  handleServerTeaSipped: (payload: SipEventPayload, localPlayerId: string | null) => void;
  handleServerTeaOffered: (payload: TeaOfferEventPayload) => void;
  handleServerWaiterServed: (payload: WaiterServedPayload, localPlayerId: string | null) => void;
  handleServerSlapped: (payload: SlapEventPayload, localPlayerId: string | null) => void;
  handleServerEmoted: (payload: EmoteEventPayload, localPlayerId: string | null) => void;

  // İstemci aksiyonları (Solo & Multiplayer ortak API)
  pickupProp: (kind: HeldItemKind, id: string, playMode: 'menu' | 'solo' | 'multiplayer') => void;
  placeHeldProp: (
    targetSurface: 'stove' | 'counter' | 'surface',
    playMode: 'menu' | 'solo' | 'multiplayer',
    slotId?: string
  ) => void;
  dropHeldPropNearest: (playMode: 'menu' | 'solo' | 'multiplayer') => void;
  pourTea: (playMode: 'menu' | 'solo' | 'multiplayer', glassId?: string) => void;
  sipTea: (playMode: 'menu' | 'solo' | 'multiplayer', glassId?: string) => void;
  offerTea: (targetPlayerId: string, playMode: 'menu' | 'solo' | 'multiplayer') => void;
  orderBeverage: (
    beverage: BeverageType,
    playMode: 'menu' | 'solo' | 'multiplayer'
  ) => void;
  prepareBeverageAtCounter: (
    beverage: BeverageType,
    playMode: 'menu' | 'solo' | 'multiplayer'
  ) => void;
  toggleLights: (playMode: 'menu' | 'solo' | 'multiplayer') => void;
  cycleFan: (playMode: 'menu' | 'solo' | 'multiplayer') => void;
  cycleTvChannel: (playMode: 'menu' | 'solo' | 'multiplayer') => void;
  slapTv: (playMode: 'menu' | 'solo' | 'multiplayer') => void;
  addFirewoodToStove: (playMode: 'menu' | 'solo' | 'multiplayer') => void;
  interactChestnuts: (playMode: 'menu' | 'solo' | 'multiplayer') => void;
  clickTespih: (playMode: 'menu' | 'solo' | 'multiplayer') => void;
  slapPlayer: (
    targetPlayerId: string,
    targetName: string,
    targetPosition: [number, number, number],
    playMode: 'menu' | 'solo' | 'multiplayer'
  ) => void;
  wave: (playMode: 'menu' | 'solo' | 'multiplayer', localName: string) => void;
  sendQuickEmote: (
    emoteId: QuickEmoteId,
    playMode: 'menu' | 'solo' | 'multiplayer',
    localName: string
  ) => void;
  tickSoloSimulation: (dtSec: number) => void;
  pruneExpiredBubbles: () => void;
}

function deriveHeldItemFromProps(
  props: WorldPropsState,
  env: CafeEnvironmentState,
  localPlayerId: string | null,
  roomHeldItem?: HeldItemRef | null,
  prevHeld?: HeldItemRef | null
): HeldItemRef | null {
  if (!localPlayerId) return null;
  if (props.teapot.location === 'held' && props.teapot.holderId === localPlayerId) {
    return { kind: 'teapot', id: props.teapot.id };
  }
  if (props.tray.location === 'held' && props.tray.holderId === localPlayerId) {
    return { kind: 'tea_tray', id: props.tray.id };
  }
  const heldGlass = props.glasses.find(
    (g) => g.location === 'held' && g.holderId === localPlayerId
  );
  if (heldGlass) {
    return { kind: 'tea_glass', id: heldGlass.id };
  }
  if (env.tespihHolderId === localPlayerId) {
    return { kind: 'tespih', id: 'main_tespih' };
  }
  if (env.newspaperHolderId === localPlayerId) {
    return { kind: 'newspaper', id: 'main_newspaper' };
  }
  if (roomHeldItem?.kind === 'firewood') {
    return roomHeldItem;
  }
  if (prevHeld?.kind === 'firewood' && localPlayerId !== null) {
    return prevHeld;
  }
  return null;
}

function isSlotBusy(props: WorldPropsState, slotId: string): boolean {
  if (props.tray.location === 'surface' && props.tray.surfaceSlotId === slotId) return true;
  return props.glasses.some(
    (g) => (g.location === 'counter' || g.location === 'surface') && g.surfaceSlotId === slotId
  );
}

function findNearestFreeSlot(
  props: WorldPropsState,
  origin: readonly [number, number, number],
  maxDist: number
): SurfaceSlotSpec | null {
  let best: SurfaceSlotSpec | null = null;
  let bestDist = Infinity;
  for (const slot of SURFACE_SLOTS) {
    if (isSlotBusy(props, slot.id)) continue;
    const d = distXZ(origin, slot.position);
    if (d <= maxDist && d < bestDist) {
      bestDist = d;
      best = slot;
    }
  }
  return best;
}

export const useSocialStore = create<SocialStoreState>((set, get) => {
  const pushFeed = (text: string) => {
    feedSeq += 1;
    const item: SocialFeedItem = { id: feedSeq, text, timestampMs: Date.now() };
    set((s) => ({
      socialFeed: [...s.socialFeed.slice(-4), item],
    }));
  };

  const setBubble = (
    playerId: string,
    text: string,
    kind: ActiveSpeechBubble['kind'],
    durationMs = 3200
  ) => {
    bubbleSeq += 1;
    const entry: ActiveSpeechBubble = {
      id: bubbleSeq,
      text,
      kind,
      expiresAtMs: Date.now() + durationMs,
    };
    set((s) => ({
      activeBubbles: {
        ...s.activeBubbles,
        [playerId]: entry,
      },
    }));
  };

  const triggerLocalSlapFlash = () => {
    set({ slapFlashActive: true });
    if (slapFlashTimer) clearTimeout(slapFlashTimer);
    slapFlashTimer = setTimeout(() => {
      set({ slapFlashActive: false });
    }, 360);
  };

  return {
    props: createInitialClientProps(),
    env: createInitialClientEnv(),
    localHeldItem: null,
    activeBubbles: {},
    socialFeed: [],
    activePour: null,
    slapFlashActive: false,
    slapCooldownUntilMs: 0,
    soundMuted: false,
    beverageMenuOpen: false,
    waiterNearby: false,

    resetSocialState: () => {
      if (slapFlashTimer) {
        clearTimeout(slapFlashTimer);
        slapFlashTimer = null;
      }
      if (pourClearTimer) {
        clearTimeout(pourClearTimer);
        pourClearTimer = null;
      }
      set({
        props: createInitialClientProps(),
        env: createInitialClientEnv(),
        localHeldItem: null,
        activeBubbles: {},
        socialFeed: [],
        activePour: null,
        slapFlashActive: false,
        slapCooldownUntilMs: 0,
        beverageMenuOpen: false,
        waiterNearby: false,
      });
    },

    setSoundMuted: (muted) => {
      soundManager.setMuted(muted);
      set({ soundMuted: muted });
    },

    toggleSoundMuted: () => {
      const next = soundManager.toggleMuted();
      set({ soundMuted: next });
    },

    setBeverageMenuOpen: (beverageMenuOpen) => set({ beverageMenuOpen }),
    setWaiterNearby: (waiterNearby) => set({ waiterNearby }),

    applyServerProps: (props, localPlayerId) => {
      const prev = get().props;
      const curEnv = get().env;
      // Çay yeni demlendiğinde tüm salona sıcak bildirim + şıkırtı
      if (!prev.teapot.isBrewed && props.teapot.isBrewed) {
        useCafeStore.getState().showToast('☕ Çay demlendi! İnce belli bardakları doldurabilirsin.');
        soundManager.play('glass_clink', TEA_STATIONS.stoveBurnerPos, 0.7);
      }

      set((s) => ({
        props,
        localHeldItem: deriveHeldItemFromProps(props, curEnv, localPlayerId, undefined, s.localHeldItem),
      }));
    },

    applyServerEnv: (env, localPlayerId) => {
      const prevEnv = get().env;
      if (!prevEnv.chestnuts.isCooked && env.chestnuts.isCooked && env.chestnuts.count > 0) {
        useCafeStore.getState().showToast('🌰 Kestaneler nar gibi pişti! Sobadan alıp yiyebilirsin.');
      }
      set((s) => ({
        env,
        localHeldItem: deriveHeldItemFromProps(s.props, env, localPlayerId, undefined, s.localHeldItem),
      }));
    },

    handleServerEnvEffect: (payload, localPlayerId) => {
      switch (payload.kind) {
        case 'lights_toggled': {
          soundManager.play('light_switch', payload.position, 0.9);
          const msg =
            payload.detail === 'off'
              ? `💡 ${payload.actorName} tavan lambalarını kapattı!`
              : `💡 ${payload.actorName} lambaları tekrar yaktı.`;
          pushFeed(msg);
          if (payload.actorId === localPlayerId) {
            useCafeStore.getState().showToast(msg);
          }
          break;
        }
        case 'fan_changed': {
          soundManager.play('light_switch', payload.position, 0.8);
          const label =
            payload.detail === '0' ? 'Kapalı' : payload.detail === '1' ? 'Yavaş' : 'Hızlı';
          pushFeed(`🌀 Tavan vantilatörü: ${label}`);
          if (payload.actorId === localPlayerId) {
            useCafeStore.getState().showToast(`🌀 Tavan vantilatörü: ${label}`);
          }
          break;
        }
        case 'tv_changed': {
          soundManager.play('light_switch', payload.position, 0.75);
          break;
        }
        case 'tv_slapped': {
          soundManager.play('tv_slap', payload.position, 0.95);
          const msg =
            payload.detail === 'fixed'
              ? `📺 ${payload.actorName} TV'ye bir vurdu, yayın cam gibi düzeldi!`
              : `📺 ${payload.actorName} tüplü TV'yi şaplakladı!`;
          pushFeed(msg);
          useCafeStore.getState().showToast(msg);
          break;
        }
        case 'firewood_added': {
          soundManager.play('firewood_toss', payload.position, 0.95);
          const msg = `🔥 ${payload.actorName} sobaya meşe odunu attı — alev harlandı!`;
          pushFeed(msg);
          useCafeStore.getState().showToast(msg);
          break;
        }
        case 'chestnuts_placed': {
          soundManager.play('place', payload.position, 0.8);
          const msg = `🌰 ${payload.actorName} sobanın üstüne kestane koydu (15 sn).`;
          pushFeed(msg);
          if (payload.actorId === localPlayerId) {
            useCafeStore.getState().showToast('🌰 Kestaneler sobaya kondu — 15 sn pişiyor...');
          }
          break;
        }
        case 'chestnut_eaten': {
          soundManager.play('chestnut_eat', payload.position, 0.85);
          if (payload.actorId === localPlayerId) {
            useCafeStore.getState().showToast('🌰 Mis gibi sıcak köz kestane! Afiyet olsun.');
          }
          break;
        }
        case 'tespih_clicked': {
          soundManager.play('tespih_click', payload.position, 0.82);
          if (payload.actorId === localPlayerId) {
            triggerTespihClickPulse();
          } else {
            triggerRemoteTespihAnim(payload.actorId);
          }
          break;
        }
      }
    },

    handleServerTeaPoured: (payload, localPlayerId) => {
      soundManager.play('tea_pour', payload.position, 0.95);
      if (payload.actorId === localPlayerId) {
        triggerPourPulse();
      }
      const now = Date.now();
      const endsAtMs = now + payload.durationMs;
      set({
        activePour: {
          glassId: payload.glassId,
          position: payload.position,
          startedAtMs: now,
          endsAtMs,
        },
      });
      if (pourClearTimer) clearTimeout(pourClearTimer);
      pourClearTimer = setTimeout(() => {
        pourClearTimer = null;
        if (get().activePour?.endsAtMs === endsAtMs) {
          set({ activePour: null });
        }
      }, payload.durationMs + 50);
    },

    handleServerTeaSipped: (payload, localPlayerId) => {
      soundManager.play('tea_sip', payload.position, 0.9);
      if (payload.actorId === localPlayerId) {
        const sipGlass = get().props.glasses.find((g) => g.id === payload.glassId);
        const isSeated = useCafeStore.getState().posture === 'SEATED';
        triggerSipPulse(
          payload.glassId,
          isSeated && sipGlass
            ? { beverage: sipGlass.beverage, fillLevel: Math.max(0.15, payload.fillLevel) }
            : null
        );
      } else {
        triggerRemoteSipAnim(payload.actorId);
      }
      if (payload.fillLevel <= 0.01 && payload.actorId === localPlayerId) {
        useCafeStore.getState().showToast('Afiyet olsun! Bardak boşaldı.');
      }
    },

    handleServerTeaOffered: (payload) => {
      soundManager.play('glass_clink', payload.position, 0.95);
      const msg = `☕ ${payload.fromName}, ${payload.toName}'a sıcak çay ikram etti!`;
      pushFeed(msg);
      useCafeStore.getState().showToast(msg);
      setBubble(payload.fromPlayerId, 'Buyur afiyet olsun! ☕', 'tea', 2800);
      setBubble(payload.toPlayerId, 'Eyvallah usta! ☕', 'tea', 2800);
    },

    handleServerWaiterServed: (payload, localPlayerId) => {
      soundManager.play('glass_clink', payload.position, 0.95);
      const meta = BEVERAGE_CATALOG[payload.beverage] ?? BEVERAGE_CATALOG.tea;
      const msg = `${meta.emoji} Çaycı Hüseyin Usta, ${payload.targetName}'a ${meta.label} getirdi!`;
      pushFeed(msg);
      if (payload.targetPlayerId === localPlayerId) {
        useCafeStore.getState().showToast(`${meta.emoji} ${meta.label} hazır! Afiyet olsun.`);
      }
    },

    handleServerSlapped: (payload, localPlayerId) => {
      soundManager.play('slap', payload.position, 1.0);

      if (payload.attackerId === localPlayerId) {
        triggerSlapSwingPulse();
        set({ slapCooldownUntilMs: Date.now() + SOCIAL_CONSTANTS.slapCooldownMs });
      } else {
        triggerRemoteSlapAttackAnim(payload.attackerId);
      }

      if (payload.targetId === localPlayerId) {
        triggerSlapHitTrauma();
        triggerLocalSlapFlash();
        useCafeStore.getState().showToast(`👋 ${payload.attackerName} sana şaplak attı!`);
      } else {
        triggerRemoteSlapHitAnim(payload.targetId);
      }

      const msg = `👋 ${payload.attackerName}, ${payload.targetName}'a şaplak patlattı!`;
      pushFeed(msg);
      setBubble(payload.targetId, 'Aaa naptın be! 😵', 'slap', 2400);
    },

    handleServerEmoted: (payload, localPlayerId) => {
      soundManager.play('emote_pop', payload.position, 0.65);

      if (payload.kind === 'wave') {
        if (payload.playerId === localPlayerId) {
          triggerWavePulse();
        } else {
          triggerRemoteWaveAnim(payload.playerId);
        }
      }

      setBubble(payload.playerId, payload.text, payload.kind, 3200);
      pushFeed(`${payload.displayName}: "${payload.text}"`);
      if (payload.playerId === localPlayerId) {
        useCafeStore.getState().showToast(payload.text);
      }
    },

    pickupProp: (kind, id, playMode) => {
      if (playMode === 'multiplayer') {
        const socket = getActiveSocket();
        if (!socket || !socket.connected) return;
        socket.emit('prop:pickup', { kind, id }, (ack) => {
          if (!ack.ok) {
            useCafeStore.getState().showToast(ack.error);
          } else {
            soundManager.play('pickup', undefined, 0.85);
            if (kind === 'firewood') {
              set({ localHeldItem: { kind: 'firewood', id } });
            }
          }
        });
        return;
      }

      // Solo mod yerel simülasyon
      const state = get();
      if (state.localHeldItem !== null) {
        useCafeStore
          .getState()
          .showToast('Elinizde zaten bir nesne var. Önce [G] veya [Q] ile bırakın.');
        return;
      }

      if (kind === 'firewood') {
        soundManager.play('pickup', undefined, 0.85);
        set({ localHeldItem: { kind: 'firewood', id: 'firewood_log' } });
        useCafeStore.getState().showToast('🪵 Odun kütüğü aldın — sobaya yaklaşıp [E] ile at.');
        return;
      }
      if (kind === 'tespih') {
        soundManager.play('tespih_click', undefined, 0.7);
        set({
          env: { ...state.env, tespihHolderId: 'local_solo_player' },
          localHeldItem: { kind: 'tespih', id: 'main_tespih' },
        });
        useCafeStore.getState().showToast('📿 Tespihi aldın! Çekmek için [Sol Tık] yap.');
        return;
      }
      if (kind === 'newspaper') {
        soundManager.play('pickup', undefined, 0.85);
        set({
          env: { ...state.env, newspaperHolderId: 'local_solo_player' },
          localHeldItem: { kind: 'newspaper', id: 'main_newspaper' },
        });
        useCafeStore.getState().showToast('📰 Katlı kahvehane gazetesini aldın.');
        return;
      }

      const next: WorldPropsState = {
        teapot: { ...state.props.teapot },
        tray: { ...state.props.tray },
        glasses: state.props.glasses.map((g) => ({ ...g })),
      };

      if (kind === 'teapot') {
        next.teapot.location = 'held';
        next.teapot.holderId = 'local_solo_player';
      } else if (kind === 'tea_tray') {
        next.tray.location = 'held';
        next.tray.holderId = 'local_solo_player';
        next.tray.surfaceSlotId = null;
      } else {
        const glass = next.glasses.find((g) => g.id === id);
        if (!glass) return;
        glass.location = 'held';
        glass.holderId = 'local_solo_player';
        glass.surfaceSlotId = null;
      }

      soundManager.play('pickup', undefined, 0.85);
      set({
        props: next,
        localHeldItem: { kind, id },
      });
    },

    placeHeldProp: (targetSurface, playMode, slotId) => {
      const held = get().localHeldItem;
      if (!held) return;

      if (playMode === 'multiplayer') {
        const socket = getActiveSocket();
        if (!socket || !socket.connected) return;
        socket.emit('prop:place', { targetSurface, slotId }, (ack) => {
          if (!ack.ok) {
            useCafeStore.getState().showToast(ack.error);
          } else {
            soundManager.play('place', undefined, 0.85);
            if (held.kind === 'firewood') {
              set({ localHeldItem: null });
            }
          }
        });
        return;
      }

      // Solo mod yerel bırakma
      const state = get();
      const playerPos = transientMotion.position;

      if (held.kind === 'firewood') {
        if (targetSurface === 'stove' || distXZ(playerPos, CAFE_PROPS.woodStove) <= 3.2) {
          get().addFirewoodToStove(playMode);
        } else {
          soundManager.play('place', undefined, 0.8);
          set({ localHeldItem: null });
          useCafeStore.getState().showToast('Odun kovaya geri bırakıldı.');
        }
        return;
      }
      if (held.kind === 'tespih') {
        soundManager.play('place', undefined, 0.8);
        set({
          env: { ...state.env, tespihHolderId: null },
          localHeldItem: null,
        });
        return;
      }
      if (held.kind === 'newspaper') {
        soundManager.play('place', undefined, 0.8);
        set({
          env: { ...state.env, newspaperHolderId: null },
          localHeldItem: null,
        });
        return;
      }

      const next: WorldPropsState = {
        teapot: { ...state.props.teapot },
        tray: { ...state.props.tray },
        glasses: state.props.glasses.map((g) => ({ ...g })),
      };

      if (held.kind === 'teapot') {
        const nearStove = distXZ(playerPos, TEA_STATIONS.stoveBurnerPos) <= 3.2;
        const nearCounter = distXZ(playerPos, TEA_STATIONS.counterTeapotPos) <= 3.2;

        if (targetSurface === 'stove' || (targetSurface === 'surface' && nearStove && !nearCounter)) {
          if (!nearStove) {
            useCafeStore.getState().showToast('Odun sobasına biraz daha yaklaşın.');
            return;
          }
          next.teapot.location = 'stove';
          next.teapot.holderId = null;
          next.teapot.brewStatus = computeStatus(
            'stove',
            next.teapot.brewProgress,
            next.teapot.waterLevel,
            next.teapot.temperature
          );
          useCafeStore.getState().showToast('🔥 Çaydanlık sobaya kondu — demleniyor...');
        } else if (nearCounter) {
          next.teapot.location = 'counter';
          next.teapot.holderId = null;
          if (next.teapot.waterLevel < 15) {
            next.teapot.waterLevel = 100;
            next.teapot.brewProgress = 0;
            next.teapot.temperature = 24;
            next.teapot.isBrewed = false;
            next.teapot.brewStatus = 'cold';
            useCafeStore.getState().showToast('Çaydanlığa taze su dolduruldu.');
          }
        } else {
          useCafeStore
            .getState()
            .showToast('Çaydanlığı odun sobasına veya çay ocağı tezgâhına bırakabilirsiniz.');
          return;
        }
      } else if (held.kind === 'tea_tray') {
        const nearCounter = distXZ(playerPos, TEA_STATIONS.counterTrayPos) <= 3.2;
        if (targetSurface === 'counter' || (!slotId && nearCounter)) {
          next.tray.location = 'counter';
          next.tray.holderId = null;
          next.tray.surfaceSlotId = null;
        } else {
          const requested = slotId ? SURFACE_SLOTS.find((s) => s.id === slotId) : undefined;
          const slot =
            requested && !isSlotBusy(next, requested.id)
              ? requested
              : findNearestFreeSlot(next, playerPos, 3.2);
          if (!slot) {
            useCafeStore.getState().showToast('Tepsiyi bırakmak için bir masaya veya tezgâha yaklaşın.');
            return;
          }
          next.tray.location = slot.surface === 'counter' ? 'counter' : 'surface';
          next.tray.holderId = null;
          next.tray.surfaceSlotId = slot.surface === 'counter' ? null : slot.id;
        }
      } else {
        const glass = next.glasses.find((g) => g.id === held.id);
        if (!glass) return;
        const requested = slotId ? SURFACE_SLOTS.find((s) => s.id === slotId) : undefined;
        const slot =
          requested && !isSlotBusy(next, requested.id)
            ? requested
            : findNearestFreeSlot(next, playerPos, 3.2);
        if (!slot) {
          useCafeStore
            .getState()
            .showToast('Bardağı bırakmak için bir masaya veya çay tezgâhına yaklaşın.');
          return;
        }
        glass.holderId = null;
        glass.surfaceSlotId = slot.id;
        glass.location = slot.surface === 'counter' ? 'counter' : 'surface';
      }

      soundManager.play(held.kind === 'tea_glass' ? 'glass_clink' : 'place', undefined, 0.85);
      set({ props: next, localHeldItem: null });
    },

    dropHeldPropNearest: (playMode) => {
      const held = get().localHeldItem;
      if (!held) return;
      const pos = transientMotion.position;

      if (held.kind === 'firewood' || held.kind === 'tespih' || held.kind === 'newspaper') {
        get().placeHeldProp(
          held.kind === 'firewood' && distXZ(pos, CAFE_PROPS.woodStove) <= 3.2 ? 'stove' : 'surface',
          playMode
        );
        return;
      }

      if (held.kind === 'teapot') {
        const dStove = distXZ(pos, TEA_STATIONS.stoveBurnerPos);
        const dCounter = distXZ(pos, TEA_STATIONS.counterTeapotPos);
        if (dStove <= dCounter && dStove <= 3.0) {
          get().placeHeldProp('stove', playMode);
        } else {
          get().placeHeldProp('counter', playMode);
        }
        return;
      }

      const nearest = findNearestFreeSlot(get().props, pos, 3.0);
      if (nearest) {
        get().placeHeldProp(
          nearest.surface === 'counter' ? 'counter' : 'surface',
          playMode,
          nearest.id
        );
      } else if (held.kind === 'tea_tray' && distXZ(pos, TEA_STATIONS.counterTrayPos) <= 3.0) {
        get().placeHeldProp('counter', playMode);
      } else {
        get().placeHeldProp('surface', playMode);
      }
    },

    pourTea: (playMode, glassId) => {
      if (playMode === 'multiplayer') {
        const socket = getActiveSocket();
        if (!socket || !socket.connected) return;
        socket.emit('tea:pour', { glassId }, (ack) => {
          if (!ack.ok) {
            useCafeStore.getState().showToast(ack.error);
          }
        });
        return;
      }

      const state = get();
      const pot = state.props.teapot;
      if (!pot.isBrewed) {
        useCafeStore
          .getState()
          .showToast(
            pot.location === 'stove'
              ? `Çay henüz demlenmedi (%${Math.round(pot.brewProgress)}).`
              : 'Önce çaydanlığı odun sobasına koyup demlenmesini bekleyin.'
          );
        return;
      }
      if (pot.waterLevel < 15) {
        useCafeStore.getState().showToast('Çaydanlıkta su bitti — tezgâha bırakıp tazeleyin.');
        return;
      }

      const next: WorldPropsState = {
        teapot: { ...pot },
        tray: { ...state.props.tray },
        glasses: state.props.glasses.map((g) => ({ ...g })),
      };

      let targetGlass: TeaCupState | undefined;
      if (state.localHeldItem?.kind === 'tea_glass') {
        targetGlass = next.glasses.find((g) => g.id === state.localHeldItem?.id);
      } else if (glassId) {
        targetGlass = next.glasses.find((g) => g.id === glassId);
      }

      if (!targetGlass) {
        useCafeStore.getState().showToast('Çay doldurmak için elinize bir bardak alın.');
        return;
      }
      if (targetGlass.fillLevel >= 0.99) {
        useCafeStore.getState().showToast('Bu bardak zaten dolu!');
        return;
      }

      const now = Date.now();
      targetGlass.fillLevel = 1;
      targetGlass.beverage = 'tea';
      targetGlass.temperature = Math.max(85, next.teapot.temperature - 4);
      next.teapot.waterLevel = Math.max(0, next.teapot.waterLevel - 20);
      next.teapot.pouringUntilMs = now + SOCIAL_CONSTANTS.pourDurationMs;
      if (next.teapot.waterLevel < 15) {
        next.teapot.isBrewed = false;
        next.teapot.brewProgress = 0;
        next.teapot.brewStatus = 'cold';
      }

      const pourPos: [number, number, number] =
        targetGlass.location === 'held'
          ? [transientMotion.position[0], 1.25, transientMotion.position[2]]
          : getSlotPosition(targetGlass.surfaceSlotId);

      soundManager.play('tea_pour', pourPos, 0.95);
      triggerPourPulse();
      const endsAtMs = now + SOCIAL_CONSTANTS.pourDurationMs;
      set({
        props: next,
        activePour: {
          glassId: targetGlass.id,
          position: pourPos,
          startedAtMs: now,
          endsAtMs,
        },
      });
      if (pourClearTimer) clearTimeout(pourClearTimer);
      pourClearTimer = setTimeout(() => {
        pourClearTimer = null;
        if (get().activePour?.endsAtMs === endsAtMs) {
          set({ activePour: null });
        }
      }, SOCIAL_CONSTANTS.pourDurationMs + 50);
    },

    sipTea: (playMode, glassId) => {
      if (playMode === 'multiplayer') {
        const socket = getActiveSocket();
        if (!socket || !socket.connected) return;
        socket.emit('tea:sip', { glassId }, (ack) => {
          if (!ack.ok) {
            useCafeStore.getState().showToast(ack.error);
          }
        });
        return;
      }

      const state = get();
      const next: WorldPropsState = {
        teapot: { ...state.props.teapot },
        tray: { ...state.props.tray },
        glasses: state.props.glasses.map((g) => ({ ...g })),
      };

      const targetId =
        glassId ?? (state.localHeldItem?.kind === 'tea_glass' ? state.localHeldItem.id : undefined);
      const glass = next.glasses.find((g) => g.id === targetId);
      if (!glass || glass.fillLevel <= 0.01) {
        useCafeStore.getState().showToast('Bardakta çay kalmadı!');
        return;
      }

      glass.fillLevel = Math.max(0, Number((glass.fillLevel - 0.25).toFixed(2)));
      soundManager.play('tea_sip', undefined, 0.9);
      const isSeated = useCafeStore.getState().posture === 'SEATED';
      triggerSipPulse(
        glass.id,
        isSeated
          ? { beverage: glass.beverage, fillLevel: Math.max(0.15, glass.fillLevel) }
          : null
      );
      if (glass.fillLevel <= 0.01) {
        useCafeStore.getState().showToast('Afiyet olsun! Bardak boşaldı.');
      }
      set({ props: next });
    },

    offerTea: (targetPlayerId, playMode) => {
      if (playMode !== 'multiplayer') {
        useCafeStore.getState().showToast('Çay ikramı çok oyunculu odada diğer müşterilere yapılır!');
        return;
      }
      const socket = getActiveSocket();
      if (!socket || !socket.connected) return;
      socket.emit('tea:offer', { targetPlayerId }, (ack) => {
        if (!ack.ok) {
          useCafeStore.getState().showToast(ack.error);
        }
      });
    },

    orderBeverage: (beverage, playMode) => {
      set({ beverageMenuOpen: false });
      const meta = BEVERAGE_CATALOG[beverage];

      if (playMode === 'multiplayer') {
        const socket = getActiveSocket();
        if (!socket || !socket.connected) return;
        socket.emit('tea:order_beverage', { beverage }, (ack) => {
          if (!ack.ok) {
            useCafeStore.getState().showToast(ack.error);
          }
        });
        return;
      }

      // Solo mod yerel çaycı servisi
      const state = get();
      const cafe = useCafeStore.getState();
      const next: WorldPropsState = {
        teapot: { ...state.props.teapot },
        tray: { ...state.props.tray },
        glasses: state.props.glasses.map((g) => ({ ...g })),
      };

      let targetSlotId: string | null = null;
      let targetGlass: TeaCupState | undefined;

      if (cafe.posture === 'SEATED' && cafe.activeTable === 'okey' && cafe.activeSeatIndex !== null) {
        targetSlotId = `okey_coaster_${cafe.activeSeatIndex}`;
        targetGlass = next.glasses.find(
          (g) => g.location === 'surface' && g.surfaceSlotId === targetSlotId
        );
      } else if (cafe.posture === 'SEATED' && cafe.activeTable === 'tavla') {
        targetSlotId = 'side_north_0';
        targetGlass = next.glasses.find(
          (g) => g.location === 'surface' && g.surfaceSlotId === targetSlotId
        );
      } else if (state.localHeldItem?.kind === 'tea_glass') {
        targetGlass = next.glasses.find((g) => g.id === state.localHeldItem?.id);
      }

      if (!targetGlass) {
        targetGlass =
          next.glasses.find((g) => g.location !== 'held' && g.fillLevel <= 0.05) ??
          next.glasses.find((g) => g.location === 'counter') ??
          next.glasses.find((g) => g.location !== 'held');
      }

      if (!targetGlass) {
        cafe.showToast('Şu an boş bardak bulunamadı.');
        return;
      }

      targetGlass.beverage = beverage;
      targetGlass.fillLevel = 1;
      targetGlass.temperature = 92;

      let nextHeld = state.localHeldItem;
      if (targetSlotId) {
        targetGlass.location = 'surface';
        targetGlass.holderId = null;
        targetGlass.surfaceSlotId = targetSlotId;
      } else if (!state.localHeldItem) {
        targetGlass.location = 'held';
        targetGlass.holderId = 'local_solo_player';
        targetGlass.surfaceSlotId = null;
        nextHeld = { kind: 'tea_glass', id: targetGlass.id };
      }

      const soundPos: [number, number, number] =
        targetSlotId !== null
          ? getSlotPosition(targetSlotId)
          : cafe.activeTable === 'okey' && cafe.activeSeatIndex !== null
            ? [...OKEY_SEATS[cafe.activeSeatIndex]!.chairPosition]
            : [...transientMotion.position];

      soundManager.play('glass_clink', soundPos, 0.9);
      const feedMsg = `${meta.emoji} Çaycı Hüseyin Usta ${meta.label} servis etti!`;
      pushFeed(feedMsg);
      cafe.showToast(`${meta.emoji} ${meta.label} hazır! ${cafe.posture === 'SEATED' ? '[T] ile yudumlayabilirsin.' : '[F] ile yudumlayabilirsin.'}`);
      set({ props: next, localHeldItem: nextHeld });
    },

    prepareBeverageAtCounter: (beverage, playMode) => {
      if (playMode === 'multiplayer') {
        const socket = getActiveSocket();
        if (!socket || !socket.connected) return;
        socket.emit('beverage:prepare', { beverage }, (ack) => {
          if (!ack.ok) {
            useCafeStore.getState().showToast(ack.error);
          }
        });
        return;
      }

      const state = get();
      const meta = BEVERAGE_CATALOG[beverage];
      const next: WorldPropsState = {
        teapot: { ...state.props.teapot },
        tray: { ...state.props.tray },
        glasses: state.props.glasses.map((g) => ({ ...g })),
      };

      let targetGlass: TeaCupState | undefined;
      if (state.localHeldItem?.kind === 'tea_glass') {
        targetGlass = next.glasses.find((g) => g.id === state.localHeldItem?.id);
      } else if (state.localHeldItem === null) {
        targetGlass =
          next.glasses.find((g) => g.location === 'counter' && g.fillLevel <= 0.05) ??
          next.glasses.find((g) => g.location === 'counter') ??
          next.glasses.find((g) => g.location !== 'held');
        if (targetGlass) {
          targetGlass.location = 'held';
          targetGlass.holderId = 'local_solo_player';
          targetGlass.surfaceSlotId = null;
        }
      } else {
        useCafeStore.getState().showToast('Elinizde başka bir nesne varken yeni içecek alamazsınız.');
        return;
      }

      if (!targetGlass) {
        useCafeStore.getState().showToast('Tezgâhta boş bardak/fincan kalmadı.');
        return;
      }

      targetGlass.beverage = beverage;
      targetGlass.fillLevel = 1;
      targetGlass.temperature = 88;
      soundManager.play('tea_pour', TEA_STATIONS.counterTeapotPos, 0.9);
      triggerPourPulse();
      useCafeStore.getState().showToast(`${meta.emoji} Taze ${meta.label} hazır! [F] Yudumla.`);
      set({
        props: next,
        localHeldItem: { kind: 'tea_glass', id: targetGlass.id },
      });
    },

    toggleLights: (playMode) => {
      if (playMode === 'multiplayer') {
        const socket = getActiveSocket();
        if (!socket || !socket.connected) return;
        socket.emit('env:toggle_lights', (ack) => {
          if (ack && !ack.ok) useCafeStore.getState().showToast(ack.error);
        });
        return;
      }
      const nextOn = !get().env.lightsOn;
      soundManager.play('light_switch', CAFE_PROPS.lightSwitch, 0.9);
      set((s) => ({ env: { ...s.env, lightsOn: nextOn } }));
      const msg = nextOn ? '💡 Tavan lambaları açıldı.' : '💡 Tavan lambaları kapatıldı!';
      pushFeed(msg);
      useCafeStore.getState().showToast(msg);
    },

    cycleFan: (playMode) => {
      if (playMode === 'multiplayer') {
        const socket = getActiveSocket();
        if (!socket || !socket.connected) return;
        socket.emit('env:cycle_fan', (ack) => {
          if (ack && !ack.ok) useCafeStore.getState().showToast(ack.error);
        });
        return;
      }
      const cur = get().env.fanSpeed;
      const nextSpeed = cur === 0 ? 1 : cur === 1 ? 2 : 0;
      soundManager.play('light_switch', CAFE_PROPS.fanSwitch, 0.8);
      set((s) => ({ env: { ...s.env, fanSpeed: nextSpeed } }));
      const label = nextSpeed === 0 ? 'Kapalı' : nextSpeed === 1 ? 'Yavaş' : 'Hızlı';
      useCafeStore.getState().showToast(`🌀 Vantilatör: ${label}`);
    },

    cycleTvChannel: (playMode) => {
      if (playMode === 'multiplayer') {
        const socket = getActiveSocket();
        if (!socket || !socket.connected) return;
        socket.emit('env:tv_cycle', (ack) => {
          if (ack && !ack.ok) useCafeStore.getState().showToast(ack.error);
        });
        return;
      }
      const order: Array<CafeEnvironmentState['tvChannel']> = ['off', 'match', 'static', 'weather'];
      const cur = get().env.tvChannel;
      const next = order[(order.indexOf(cur) + 1) % order.length]!;
      soundManager.play('light_switch', CAFE_PROPS.crtTv, 0.75);
      set((s) => ({ env: { ...s.env, tvChannel: next } }));
    },

    slapTv: (playMode) => {
      if (playMode === 'multiplayer') {
        const socket = getActiveSocket();
        if (!socket || !socket.connected) return;
        socket.emit('env:tv_slap', (ack) => {
          if (ack && !ack.ok) useCafeStore.getState().showToast(ack.error);
        });
        return;
      }
      const env = get().env;
      if (env.tvChannel === 'off') {
        useCafeStore.getState().showToast('Televizyon kapalı — önce [E] ile aç.');
        return;
      }
      soundManager.play('tv_slap', CAFE_PROPS.crtTv, 0.95);
      const fixedStatic = env.tvChannel === 'static';
      set((s) => ({
        env: {
          ...s.env,
          tvHitNonce: s.env.tvHitNonce + 1,
          tvChannel: fixedStatic ? 'match' : s.env.tvChannel,
        },
      }));
      useCafeStore
        .getState()
        .showToast(fixedStatic ? '📺 TV’ye bir vurdun, yayın cam gibi düzeldi!' : '📺 Tüplü TV sarsıldı!');
    },

    addFirewoodToStove: (playMode) => {
      if (playMode === 'multiplayer') {
        const socket = getActiveSocket();
        if (!socket || !socket.connected) return;
        socket.emit('env:stove_add_wood', (ack) => {
          if (ack && !ack.ok) {
            useCafeStore.getState().showToast(ack.error);
          } else {
            set({ localHeldItem: null });
          }
        });
        return;
      }
      const state = get();
      if (state.localHeldItem?.kind !== 'firewood') {
        useCafeStore.getState().showToast('Önce sobanın yanındaki kovadan odun al.');
        return;
      }
      const now = Date.now();
      soundManager.play('firewood_toss', CAFE_PROPS.woodStove, 0.95);
      set({
        localHeldItem: null,
        env: {
          ...state.env,
          stoveFireBoostUntilMs: now + SOCIAL_CONSTANTS.stoveFireBoostMs,
          stoveDoorOpenUntilMs: now + 1400,
        },
      });
      pushFeed('🔥 Sobaya meşe odunu atıldı — ateş 60 sn harlandı!');
      useCafeStore.getState().showToast('🔥 Sobaya odun attın — korlar parladı!');
    },

    interactChestnuts: (playMode) => {
      if (playMode === 'multiplayer') {
        const socket = getActiveSocket();
        if (!socket || !socket.connected) return;
        socket.emit('env:stove_chestnuts', (ack) => {
          if (ack && !ack.ok) useCafeStore.getState().showToast(ack.error);
        });
        return;
      }
      const ch = get().env.chestnuts;
      if (ch.count === 0) {
        soundManager.play('place', CAFE_PROPS.stoveChestnuts, 0.8);
        set((s) => ({
          env: { ...s.env, chestnuts: { count: 5, cookProgress: 0, isCooked: false } },
        }));
        useCafeStore.getState().showToast('🌰 Sobanın üstüne kestane dizdin — 15 sn pişiyor...');
        return;
      }
      if (!ch.isCooked) {
        useCafeStore.getState().showToast(`🌰 Kestaneler pişiyor (%${Math.round(ch.cookProgress)})!`);
        return;
      }
      const remaining = Math.max(0, ch.count - 1);
      soundManager.play('chestnut_eat', CAFE_PROPS.stoveChestnuts, 0.85);
      set((s) => ({
        env: {
          ...s.env,
          chestnuts:
            remaining === 0
              ? { count: 0, cookProgress: 0, isCooked: false }
              : { ...ch, count: remaining },
        },
      }));
      useCafeStore.getState().showToast('🌰 Sıcacık köz kestane! Afiyet olsun.');
    },

    clickTespih: (playMode) => {
      if (get().localHeldItem?.kind !== 'tespih') return;
      if (playMode === 'multiplayer') {
        const socket = getActiveSocket();
        if (!socket || !socket.connected) return;
        socket.emit('social:tespih_click', () => {});
        return;
      }
      soundManager.play('tespih_click', undefined, 0.82);
      triggerTespihClickPulse();
    },

    slapPlayer: (targetPlayerId, targetName, targetPosition, playMode) => {
      const now = Date.now();
      if (now < get().slapCooldownUntilMs) {
        const waitSec = Math.ceil((get().slapCooldownUntilMs - now) / 1000);
        useCafeStore.getState().showToast(`Biraz sakin ol! (${waitSec} sn bekle)`);
        return;
      }

      if (playMode === 'multiplayer') {
        const socket = getActiveSocket();
        if (!socket || !socket.connected) return;
        socket.emit('social:slap', { targetPlayerId }, (ack) => {
          if (!ack.ok) {
            useCafeStore.getState().showToast(ack.error);
          }
        });
        return;
      }

      // Solo modda botlara şakasına şaplak desteği
      set({ slapCooldownUntilMs: now + SOCIAL_CONSTANTS.slapCooldownMs });
      triggerSlapSwingPulse();
      soundManager.play('slap', targetPosition, 1.0);
      const msg = `👋 ${targetName}'a şaplak patlattın!`;
      pushFeed(msg);
      useCafeStore.getState().showToast(msg);
    },

    wave: (playMode, localName) => {
      if (playMode === 'multiplayer') {
        const socket = getActiveSocket();
        if (!socket || !socket.connected) return;
        socket.emit('social:wave', (ack) => {
          if (ack && !ack.ok) {
            useCafeStore.getState().showToast(ack.error);
          }
        });
        return;
      }

      triggerWavePulse();
      soundManager.play('emote_pop', undefined, 0.65);
      const text = 'Selamünaleyküm! 👋';
      pushFeed(`${localName}: "${text}"`);
      useCafeStore.getState().showToast(text);
    },

    sendQuickEmote: (emoteId, playMode, localName) => {
      if (playMode === 'multiplayer') {
        const socket = getActiveSocket();
        if (!socket || !socket.connected) return;
        socket.emit('social:emote', { emoteId }, (ack) => {
          if (ack && !ack.ok) {
            useCafeStore.getState().showToast(ack.error);
          }
        });
        return;
      }

      const text = SOCIAL_CONSTANTS.quickEmotes[emoteId];
      if (!text) return;
      soundManager.play('emote_pop', undefined, 0.65);
      pushFeed(`${localName}: "${text}"`);
      useCafeStore.getState().showToast(text);
    },

    tickSoloSimulation: (dtSec) => {
      const state = get();
      const pot = state.props.teapot;
      const now = Date.now();
      let changed = false;

      const nextPot = { ...pot };
      if (nextPot.pouringUntilMs !== null && now >= nextPot.pouringUntilMs) {
        nextPot.pouringUntilMs = null;
        changed = true;
      }

      const prevBrewed = pot.isBrewed;
      if (nextPot.location === 'stove' && nextPot.waterLevel >= 15) {
        const rate = 100 / (SOCIAL_CONSTANTS.brewDurationMs / 1000);
        const nextProgress = Math.min(100, nextPot.brewProgress + rate * dtSec);
        const nextTemp = Math.min(99, nextPot.temperature + 5.2 * dtSec);
        const nextBrewed = nextProgress >= 100;
        const nextStatus = computeStatus('stove', nextProgress, nextPot.waterLevel, nextTemp);
        if (
          Math.abs(nextProgress - nextPot.brewProgress) >= 0.4 ||
          nextBrewed !== nextPot.isBrewed ||
          nextStatus !== nextPot.brewStatus
        ) {
          nextPot.brewProgress = nextProgress;
          nextPot.temperature = nextTemp;
          nextPot.isBrewed = nextBrewed;
          nextPot.brewStatus = nextStatus;
          changed = true;
        }
      } else if (nextPot.temperature > 24) {
        const nextTemp = Math.max(24, nextPot.temperature - 0.35 * dtSec);
        if (Math.abs(nextTemp - nextPot.temperature) >= 0.4) {
          nextPot.temperature = nextTemp;
          nextPot.brewStatus = computeStatus(
            nextPot.location,
            nextPot.brewProgress,
            nextPot.waterLevel,
            nextTemp
          );
          changed = true;
        }
      }

      if (state.activePour && now >= state.activePour.endsAtMs) {
        set({ activePour: null });
      }

      if (changed) {
        if (!prevBrewed && nextPot.isBrewed) {
          useCafeStore.getState().showToast('☕ Çay demlendi! Bardaklara doldurabilirsin.');
          soundManager.play('glass_clink', TEA_STATIONS.stoveBurnerPos, 0.7);
        }
        set((s) => ({
          props: {
            ...s.props,
            teapot: nextPot,
          },
        }));
      }

      // Solo soba odun/kestane ilerlemesi
      const curEnv = get().env;
      let nextEnv = curEnv;
      let envChanged = false;
      if (curEnv.stoveFireBoostUntilMs !== null && now >= curEnv.stoveFireBoostUntilMs) {
        nextEnv = { ...nextEnv, stoveFireBoostUntilMs: null };
        envChanged = true;
      }
      if (curEnv.stoveDoorOpenUntilMs !== null && now >= curEnv.stoveDoorOpenUntilMs) {
        nextEnv = { ...nextEnv, stoveDoorOpenUntilMs: null };
        envChanged = true;
      }
      if (curEnv.chestnuts.count > 0 && !curEnv.chestnuts.isCooked) {
        const rate = 100 / (SOCIAL_CONSTANTS.chestnutCookDurationMs / 1000);
        const nextCook = Math.min(100, curEnv.chestnuts.cookProgress + rate * dtSec);
        const cooked = nextCook >= 100;
        if (nextCook - curEnv.chestnuts.cookProgress >= 0.4 || cooked !== curEnv.chestnuts.isCooked) {
          nextEnv = {
            ...nextEnv,
            chestnuts: {
              ...curEnv.chestnuts,
              cookProgress: nextCook,
              isCooked: cooked,
            },
          };
          envChanged = true;
          if (cooked) {
            useCafeStore.getState().showToast('🌰 Kestaneler pişti! Sobadan alıp yiyebilirsin.');
            soundManager.play('glass_clink', CAFE_PROPS.stoveChestnuts, 0.65);
          }
        }
      }
      if (envChanged) {
        set({ env: nextEnv });
      }
    },

    pruneExpiredBubbles: () => {
      const bubbles = get().activeBubbles;
      const now = Date.now();
      let hasExpired = false;
      for (const key of Object.keys(bubbles)) {
        if (bubbles[key]!.expiresAtMs <= now) {
          hasExpired = true;
          break;
        }
      }
      if (!hasExpired) return;
      const next: Record<string, ActiveSpeechBubble> = {};
      for (const [k, v] of Object.entries(bubbles)) {
        if (v.expiresAtMs > now) next[k] = v;
      }
      set({ activeBubbles: next });
    },
  };
});
