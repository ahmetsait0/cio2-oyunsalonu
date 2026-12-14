import type { PlayerSeatIndex } from '@kafe101/okey-engine';

export type Vec3Tuple = readonly [number, number, number];

export interface SeatLayoutSpec {
  readonly seatIndex: PlayerSeatIndex;
  readonly id: string;
  readonly label: string;
  readonly chairPosition: Vec3Tuple;
  readonly chairRotationY: number;
  readonly seatedEyePosition: Vec3Tuple;
  readonly seatedLookTarget: Vec3Tuple;
  readonly standUpPosition: Vec3Tuple;
  readonly standUpYaw: number;
}

/**
 * KAFE 101 mekanik ve 3D yerleşim sabitleri (1 birim = 1 metre).
 * docs/ARCHITECTURE.md Bölüm 6.1 ile birebir eşleşir.
 */
export const CAFE_ROOM = {
  width: 12.0, // X: -6..+6
  height: 3.8, // Y: 0..3.8
  depth: 10.0, // Z: -5..+5
  wallThickness: 0.24,
} as const;

export const OKEY_TABLE = {
  position: [0, 0, 0] as Vec3Tuple,
  width: 1.48,
  height: 0.76,
  depth: 1.48,
} as const;

export const OKEY_RACK_LAYOUT = {
  feltY: 0.768,
  rackRadius: 0.565,
  rackTiltRad: -0.32,
  rackWidth: 0.62,
  cols: 15,
  rows: 2,
  slotStepX: 0.039,
  tileWidth: 0.035,
  tileHeight: 0.048,
  tileDepth: 0.011,
  /**
   * Koltuk-yerel koordinatlarda (+X sağ, +Z oyuncuya yakın):
   * Seat s sağa atar -> (s+1)%4 koltuğunun tam soludur.
   */
  discardLocalPos: [0.45, 0.008, 0.45] as Vec3Tuple,
} as const;

/**
 * 4 koltuk saat yönünün tersine dizilmiştir:
 * 0 (Güney) -> 1 (Doğu) -> 2 (Kuzey) -> 3 (Batı)
 */
export const OKEY_SEATS: readonly SeatLayoutSpec[] = [
  {
    seatIndex: 0,
    id: 'chair_seat_0',
    label: 'Güney Koltuğu (1)',
    chairPosition: [0, 0, 1.18],
    chairRotationY: 0,
    seatedEyePosition: [0, 1.25, 0.96],
    seatedLookTarget: [0, 0.78, 0.14],
    standUpPosition: [0, 0, 1.88],
    standUpYaw: 0,
  },
  {
    seatIndex: 1,
    id: 'chair_seat_1',
    label: 'Doğu Koltuğu (2)',
    chairPosition: [1.18, 0, 0],
    chairRotationY: Math.PI / 2,
    seatedEyePosition: [0.96, 1.25, 0],
    seatedLookTarget: [0.14, 0.78, 0],
    standUpPosition: [1.88, 0, 0],
    standUpYaw: Math.PI / 2,
  },
  {
    seatIndex: 2,
    id: 'chair_seat_2',
    label: 'Kuzey Koltuğu (3)',
    chairPosition: [0, 0, -1.18],
    chairRotationY: Math.PI,
    seatedEyePosition: [0, 1.25, -0.96],
    seatedLookTarget: [0, 0.78, -0.14],
    standUpPosition: [0, 0, -1.88],
    standUpYaw: Math.PI,
  },
  {
    seatIndex: 3,
    id: 'chair_seat_3',
    label: 'Batı Koltuğu (4)',
    chairPosition: [-1.18, 0, 0],
    chairRotationY: -Math.PI / 2,
    seatedEyePosition: [-0.96, 1.25, 0],
    seatedLookTarget: [-0.14, 0.78, 0],
    standUpPosition: [-1.88, 0, 0],
    standUpYaw: -Math.PI / 2,
  },
] as const;

export const ENTRANCE_DOOR = {
  id: 'entrance_door',
  width: 1.3,
  height: 2.3,
  thickness: 0.08,
  /** Menteşe noktası (Güney duvar sol pervazı) */
  hingePosition: [-0.65, 0, 4.94] as Vec3Tuple,
  openAngleRad: Math.PI * 0.47,
} as const;

export const CAFE_PROPS = {
  spawnPoint: [0, 0.9, 3.35] as Vec3Tuple,
  woodStove: [-4.55, 0, -3.55] as Vec3Tuple,
  teaCounter: [-5.1, 0, 1.15] as Vec3Tuple,
  sideTableNorth: [3.95, 0, -2.95] as Vec3Tuple,
  sideTableSouth: [3.95, 0, 2.75] as Vec3Tuple,
  wallClock: [0, 2.58, -4.86] as Vec3Tuple,
  vintageRadio: [-2.19, 1.87, -4.73] as Vec3Tuple,
  crtTv: [5.25, 2.48, -4.35] as Vec3Tuple,
  ceilingFan: [0, 3.58, 1.8] as Vec3Tuple,
  lightSwitch: [1.02, 1.38, 4.86] as Vec3Tuple,
  fanSwitch: [1.22, 1.38, 4.86] as Vec3Tuple,
  coatRack: [-1.35, 0, 4.35] as Vec3Tuple,
  doorBell: [0.35, 2.26, 4.82] as Vec3Tuple,
  liveYazboz: [3.72, 1.92, -4.85] as Vec3Tuple,
  maarifCalendar: [-5.86, 1.54, -1.65] as Vec3Tuple,
  zigonSehpa: [-1.65, 0, 1.55] as Vec3Tuple,
  firewoodBucket: [-3.92, 0, -3.72] as Vec3Tuple,
  stoveChestnuts: [-4.34, 0.875, -3.62] as Vec3Tuple,
  oraletOrangeJar: [-5.32, 0.933, 0.60] as Vec3Tuple,
  oraletKiwiJar: [-5.32, 0.933, 0.79] as Vec3Tuple,
  oraletKusburnuJar: [-5.32, 0.933, 0.98] as Vec3Tuple,
  coffeeStation: [-4.92, 0.933, 2.48] as Vec3Tuple,
} as const;

export const INTERACTION_CONSTANTS = {
  maxRaycastDistance: 2.5,
  eyeHeightStanding: 1.62,
  walkSpeed: 3.3,
  sprintSpeed: 5.4,
  jumpVelocity: 6.0,
} as const;

export interface SurfaceSlotSpec {
  readonly id: string;
  readonly surface: 'counter' | 'okey_table' | 'side_north' | 'side_south';
  readonly label: string;
  readonly position: Vec3Tuple;
  readonly seatIndex?: PlayerSeatIndex;
}

/**
 * Çay ocağı, odun sobası çaydanlık yuvası ve bardak/tepsi bırakma yüzeyleri.
 */
export const TEA_STATIONS = {
  /** Odun sobası döküm kuzine halkası üstü (dünya koordinatı) */
  stoveBurnerPos: [-4.66, 0.884, -3.46] as Vec3Tuple,
  /** Çay ocağı mermer tezgâh çaydanlık noktası */
  counterTeapotPos: [-5.0, 0.935, 0.97] as Vec3Tuple,
  /** Çay ocağı mermer tezgâh tepsi noktası */
  counterTrayPos: [-5.02, 0.935, 1.45] as Vec3Tuple,
} as const;

export const SURFACE_SLOTS: readonly SurfaceSlotSpec[] = [
  // Çay ocağı tezgâh bardak yuvaları
  {
    id: 'counter_glass_0',
    surface: 'counter',
    label: 'Çay Tezgâhı',
    position: [-4.86, 0.935, 1.23],
  },
  {
    id: 'counter_glass_1',
    surface: 'counter',
    label: 'Çay Tezgâhı',
    position: [-4.82, 0.935, 1.07],
  },
  {
    id: 'counter_glass_2',
    surface: 'counter',
    label: 'Çay Tezgâhı',
    position: [-5.16, 0.935, 1.77],
  },
  {
    id: 'counter_glass_3',
    surface: 'counter',
    label: 'Çay Tezgâhı',
    position: [-4.88, 0.935, 1.77],
  },
  // 101 Okey Masası 4 pirinç bardak altlığı (her koltuğun yanında)
  {
    id: 'okey_coaster_0',
    surface: 'okey_table',
    label: 'Okey Masası (Güney)',
    position: [0.52, 0.768, 0.56],
    seatIndex: 0,
  },
  {
    id: 'okey_coaster_1',
    surface: 'okey_table',
    label: 'Okey Masası (Doğu)',
    position: [0.56, 0.768, -0.52],
    seatIndex: 1,
  },
  {
    id: 'okey_coaster_2',
    surface: 'okey_table',
    label: 'Okey Masası (Kuzey)',
    position: [-0.52, 0.768, -0.56],
    seatIndex: 2,
  },
  {
    id: 'okey_coaster_3',
    surface: 'okey_table',
    label: 'Okey Masası (Batı)',
    position: [-0.56, 0.768, 0.52],
    seatIndex: 3,
  },
  // Yan masalar (Tavla ve NPC Kahvehane Masası)
  {
    id: 'side_north_0',
    surface: 'side_north',
    label: 'Tavla Masası',
    position: [4.13, 0.76, -2.83],
  },
  {
    id: 'side_south_0',
    surface: 'side_south',
    label: 'Arka Kahvehane Masası',
    position: [4.07, 0.768, 3.07],
  },
] as const;

export type BeverageKey =
  | 'tea'
  | 'oralet_orange'
  | 'oralet_kiwi'
  | 'oralet_banana'
  | 'kusburnu'
  | 'ihlamur'
  | 'turkish_coffee';

export interface BeverageCatalogItem {
  readonly id: BeverageKey;
  readonly label: string;
  readonly shortLabel: string;
  readonly emoji: string;
  readonly color: string;
  readonly emissive: string;
  readonly opacity: number;
}

export const BEVERAGE_CATALOG: Record<BeverageKey, BeverageCatalogItem> = {
  tea: {
    id: 'tea',
    label: 'Demli Çay',
    shortLabel: 'Çay',
    emoji: '☕',
    color: '#8a1a0d',
    emissive: '#3b0803',
    opacity: 0.92,
  },
  oralet_orange: {
    id: 'oralet_orange',
    label: 'Portakallı Oralet',
    shortLabel: 'Portakal Oralet',
    emoji: '🍊',
    color: '#ea580c',
    emissive: '#7c2d12',
    opacity: 0.88,
  },
  oralet_kiwi: {
    id: 'oralet_kiwi',
    label: 'Kivili Oralet',
    shortLabel: 'Kivi Oralet',
    emoji: '🥝',
    color: '#22c55e',
    emissive: '#14532d',
    opacity: 0.86,
  },
  oralet_banana: {
    id: 'oralet_banana',
    label: 'Muzlu Oralet',
    shortLabel: 'Muzlu',
    emoji: '🍌',
    color: '#facc15',
    emissive: '#713f12',
    opacity: 0.9,
  },
  kusburnu: {
    id: 'kusburnu',
    label: 'Kuşburnu',
    shortLabel: 'Kuşburnu',
    emoji: '🫐',
    color: '#be123c',
    emissive: '#4c0519',
    opacity: 0.9,
  },
  ihlamur: {
    id: 'ihlamur',
    label: 'Ihlamur',
    shortLabel: 'Ihlamur',
    emoji: '🌼',
    color: '#ca8a04',
    emissive: '#422006',
    opacity: 0.78,
  },
  turkish_coffee: {
    id: 'turkish_coffee',
    label: 'Türk Kahvesi',
    shortLabel: 'Kahve',
    emoji: '☕',
    color: '#3b1d12',
    emissive: '#1e0d07',
    opacity: 0.96,
  },
} as const;

export const TAVLA_TABLE_POS: Vec3Tuple = CAFE_PROPS.sideTableNorth;

export interface TavlaSeatLayoutSpec {
  readonly seatIndex: 0 | 1;
  readonly id: string;
  readonly color: 'white' | 'black';
  readonly label: string;
  readonly chairPosition: Vec3Tuple;
  readonly chairRotationY: number;
  readonly seatedEyePosition: Vec3Tuple;
  readonly seatedLookTarget: Vec3Tuple;
  readonly standUpPosition: Vec3Tuple;
  readonly standUpYaw: number;
}

export const TAVLA_SEATS: readonly TavlaSeatLayoutSpec[] = [
  {
    seatIndex: 0,
    id: 'tavla_chair_0',
    color: 'white',
    label: 'Tavla Masası (Beyaz Taş)',
    chairPosition: [3.1, 0, -2.95],
    chairRotationY: -Math.PI / 2,
    seatedEyePosition: [3.26, 1.28, -2.95],
    seatedLookTarget: [3.95, 0.76, -2.95],
    standUpPosition: [2.4, 0, -2.95],
    standUpYaw: -Math.PI / 2,
  },
  {
    seatIndex: 1,
    id: 'tavla_chair_1',
    color: 'black',
    label: 'Tavla Masası (Siyah Taş)',
    chairPosition: [4.8, 0, -2.95],
    chairRotationY: Math.PI / 2,
    seatedEyePosition: [4.64, 1.28, -2.95],
    seatedLookTarget: [3.95, 0.76, -2.95],
    standUpPosition: [4.75, 0, -2.05],
    standUpYaw: 0,
  },
] as const;

export const AMBIENT_NPC_TABLE_POS: Vec3Tuple = [3.65, 0, 2.65];

export const WAITER_WAYPOINTS: readonly {
  readonly position: Vec3Tuple;
  readonly pauseLabel: string;
}[] = [
  { position: [-3.9, 0, 1.15], pauseLabel: 'Çay ocağından tepsiyi tazeliyorum!' },
  { position: [-1.75, 0, 1.45], pauseLabel: 'Çay, oralet, muz, kuşburnu! Ne vereyim abime?' },
  { position: [1.75, 0, -1.75], pauseLabel: 'Tavla masasına taze içecek var mı?' },
  { position: [1.95, 0, 1.95], pauseLabel: 'Sıcak çay, portakal, kivi, muzlu oralet!' },
  { position: [-1.65, 0, -1.55], pauseLabel: 'Tavşan kanı çaylar tazelendi, ıhlamur hazır!' },
] as const;

export type QuickEmoteId = 1 | 2 | 3 | 4;

export const SOCIAL_CONSTANTS = {
  brewDurationMs: 15_000,
  chestnutCookDurationMs: 15_000,
  stoveFireBoostMs: 60_000,
  pourDurationMs: 1_300,
  slapMaxDistance: 1.8,
  slapCooldownMs: 3_000,
  offerMaxDistance: 2.5,
  dropMaxDistance: 2.6,
  quickEmotes: {
    1: 'Çaylar benden!',
    2: 'Yandın!',
    3: 'Okey geliyor...',
    4: 'Eline sağlık usta!',
  } as Record<QuickEmoteId, string>,
} as const;

