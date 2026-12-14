import type { PlayerSeatIndex } from '@kafe101/okey-engine';
import type { HeldItemRef, PlayerPosture } from '@kafe101/shared';

export type InteractableKind =
  | 'chair'
  | 'door'
  | 'stove_burner'
  | 'teapot'
  | 'tea_glass'
  | 'tea_tray'
  | 'surface_slot'
  | 'player_avatar'
  | 'okey_table'
  | 'waiter_npc'
  | 'vintage_radio'
  | 'crt_tv'
  | 'wall_switch'
  | 'firewood_bucket'
  | 'stove_chestnuts'
  | 'beverage_station'
  | 'tespih'
  | 'newspaper'
  | 'prop_inspect';

export interface InteractionContext {
  posture: PlayerPosture;
  activeSeatIndex: PlayerSeatIndex | null;
  heldItem: HeldItemRef | null;
  distance: number;
  doorOpen: boolean;
}

export interface InteractionPrompt {
  targetId: string;
  primaryKey: string;
  primaryLabel: string;
  secondaryKey?: string;
  secondaryLabel?: string;
  subtitle?: string;
  disabledReason?: string;
}

/**
 * Kahvehanedeki tüm etkileşimli 3D objelerin uyguladığı ortak arayüz.
 */
export interface IInteractable {
  readonly id: string;
  readonly kind: InteractableKind;
  readonly maxDistance: number;
  getPrompt(ctx: InteractionContext): InteractionPrompt | null;
  canInteract(ctx: InteractionContext): boolean;
  onInteract(ctx: InteractionContext): void;
  onSecondaryInteract?(ctx: InteractionContext): void;
}
