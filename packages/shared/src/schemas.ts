import { z } from 'zod';

const seatIndexSchema = z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]);

export const playerActionStateSchema = z.enum([
  'idle',
  'walking',
  'running',
  'sitting',
  'holding_item',
  'slapping',
  'waving',
  'sipping',
]);

export const roomCreateSchema = z.object({
  playerName: z.string().trim().min(1, 'Oyuncu adı boş olamaz').max(20, 'En fazla 20 karakter'),
});

export const roomJoinSchema = z.object({
  roomCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{4,8}$/, 'Geçerli oda kodu giriniz'),
  playerName: z.string().trim().min(1, 'Oyuncu adı boş olamaz').max(20, 'En fazla 20 karakter'),
  reconnectToken: z.string().min(4).max(128).optional(),
});

export const posePacketSchema = z.object({
  position: z.tuple([
    z.number().finite(),
    z.number().finite(),
    z.number().finite(),
  ]),
  yaw: z.number().finite(),
  pitch: z.number().finite(),
  actionState: playerActionStateSchema,
});

export const sitSchema = z.object({
  seatIndex: seatIndexSchema,
});

const tileIdSchema = z.string().min(1).max(32);

export const okeyActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('DECLARE_INDICATOR'), seat: seatIndexSchema }),
  z.object({ type: z.literal('DRAW_FROM_DECK'), seat: seatIndexSchema }),
  z.object({ type: z.literal('TAKE_DISCARD'), seat: seatIndexSchema }),
  z.object({ type: z.literal('RETURN_TAKEN_DISCARD'), seat: seatIndexSchema }),
  z.object({
    type: z.literal('OPEN_HAND_RUNS'),
    seat: seatIndexSchema,
    groups: z.array(z.array(tileIdSchema).min(3).max(13)).min(1).max(8),
  }),
  z.object({
    type: z.literal('OPEN_HAND_PAIRS'),
    seat: seatIndexSchema,
    pairs: z.array(z.tuple([tileIdSchema, tileIdSchema])).min(1).max(12),
  }),
  z.object({
    type: z.literal('PLACE_MELD'),
    seat: seatIndexSchema,
    tileIds: z.array(tileIdSchema).min(2).max(13),
    kind: z.enum(['run', 'set', 'pair']).optional(),
  }),
  z.object({
    type: z.literal('LAYOFF_TILE'),
    seat: seatIndexSchema,
    tileId: tileIdSchema,
    targetMeldId: z.string().min(1).max(32),
    position: z.enum(['start', 'end']).optional(),
  }),
  z.object({
    type: z.literal('STEAL_OKEY'),
    seat: seatIndexSchema,
    targetMeldId: z.string().min(1).max(32),
    slotIndex: z.number().int().min(0).max(12),
    replacementTileId: tileIdSchema,
  }),
  z.object({
    type: z.literal('DISCARD_TILE'),
    seat: seatIndexSchema,
    tileId: tileIdSchema,
    nowMs: z.number().finite().optional(),
  }),
]);

export const rtcSdpPayloadSchema = z.object({
  type: z.enum(['offer', 'answer', 'pranswer', 'rollback']),
  sdp: z.string().max(65536).optional(),
});

export const rtcOfferSchema = z.object({
  toPlayerId: z.string().min(1).max(64),
  sdp: rtcSdpPayloadSchema,
});

export const rtcAnswerSchema = z.object({
  toPlayerId: z.string().min(1).max(64),
  sdp: rtcSdpPayloadSchema,
});

export const rtcIceSchema = z.object({
  toPlayerId: z.string().min(1).max(64),
  candidate: z.object({
    candidate: z.string().max(4096).optional(),
    sdpMid: z.string().max(64).nullable().optional(),
    sdpMLineIndex: z.number().int().min(0).max(32).nullable().optional(),
    usernameFragment: z.string().max(128).nullable().optional(),
  }),
});

export const rtcVoiceStateSchema = z.object({
  speaking: z.boolean(),
  muted: z.boolean(),
});

export const propPickupSchema = z.object({
  kind: z.enum(['teapot', 'tea_glass', 'tea_tray', 'firewood', 'tespih', 'newspaper']),
  id: z.string().min(1).max(32),
});

export const propPlaceSchema = z.object({
  targetSurface: z.enum(['stove', 'counter', 'surface']),
  slotId: z.string().min(1).max(32).optional(),
});

export const teaPourSchema = z.object({
  glassId: z.string().min(1).max(32).optional(),
});

export const teaSipSchema = z.object({
  glassId: z.string().min(1).max(32).optional(),
});

export const teaOfferSchema = z.object({
  targetPlayerId: z.string().min(1).max(64),
});

export const socialSlapSchema = z.object({
  targetPlayerId: z.string().min(1).max(64),
});

export const socialEmoteSchema = z.object({
  emoteId: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
});

export const beverageTypeSchema = z.enum([
  'tea',
  'oralet_orange',
  'oralet_kiwi',
  'oralet_banana',
  'kusburnu',
  'ihlamur',
  'turkish_coffee',
]);

export const beveragePrepareSchema = z.object({
  beverage: beverageTypeSchema,
});

export const teaOrderSchema = z.object({
  beverage: beverageTypeSchema,
});

export const chatSendSchema = z.object({
  text: z.string().trim().min(1, 'Mesaj boş olamaz').max(220, 'Mesaj en fazla 220 karakter olabilir'),
});

export const tavlaSitSchema = z.object({
  seatIndex: z.union([z.literal(0), z.literal(1)]),
});

export const tavlaMoveSchema = z.object({
  from: z.union([z.literal('bar'), z.number().int().min(0).max(23)]),
  to: z.union([z.literal('off'), z.number().int().min(0).max(23)]),
  die: z.number().int().min(1).max(6),
});

