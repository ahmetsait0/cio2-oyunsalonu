import type React from 'react';
import { ChairProcedural, OkeyTableProcedural } from './procedural/OkeyTableAndChair';
import { WoodStoveProcedural } from './procedural/WoodStoveAsset';
import {
  TeaCounterProcedural,
  TeaGlassProcedural,
  TeapotProcedural,
  TeaTrayProcedural,
} from './procedural/TeaStationAssets';
import {
  CeilingLampProcedural,
  EntranceDoorProcedural,
  PaintingFrameProcedural,
  SideTableProcedural,
  WallClockProcedural,
  WallShelfProcedural,
} from './procedural/CafePropsAssets';
import { VintageRadioProcedural } from './procedural/VintageRadioAsset';
import {
  CafeSignProcedural,
  CeilingFanProcedural,
  CoatRackProcedural,
  CrtTvProcedural,
  DoorBellProcedural,
  LiveYazbozProcedural,
  MaarifCalendarProcedural,
  NewspaperProcedural,
  TespihProcedural,
  WallSwitchProcedural,
  ZigonSehpaProcedural,
} from './procedural/CafeLifeAssets';

export type AssetId =
  | 'furniture.okey_table'
  | 'furniture.chair'
  | 'furniture.side_table'
  | 'furniture.tea_counter'
  | 'prop.wood_stove'
  | 'prop.teapot'
  | 'prop.tea_glass'
  | 'prop.tea_tray'
  | 'prop.entrance_door'
  | 'prop.wall_clock'
  | 'prop.wall_shelf'
  | 'prop.painting_frame'
  | 'prop.ceiling_lamp'
  | 'prop.vintage_radio'
  | 'prop.crt_tv'
  | 'prop.ceiling_fan'
  | 'prop.wall_switch'
  | 'prop.cafe_sign'
  | 'prop.maarif_calendar'
  | 'prop.coat_rack'
  | 'prop.door_bell'
  | 'prop.zigon_sehpa'
  | 'prop.tespih'
  | 'prop.newspaper'
  | 'prop.live_yazboz';

export interface AssetRenderProps {
  variant?: string;
}

export interface ColliderSpec {
  shape: 'cuboid' | 'cylinder' | 'none';
  /** Cuboid için yarı-boyutlar [hx, hy, hz], Cylinder için [halfHeight, radius] */
  args: number[];
  offset?: [number, number, number];
}

export interface AssetDefinition {
  readonly id: AssetId;
  /** İleride .glb modele geçmek için tek yerden 'gltf' yapılabilir */
  readonly mode: 'procedural' | 'gltf';
  readonly gltfUrl?: string;
  readonly ProceduralComponent: React.FC<AssetRenderProps>;
  readonly transformOffset: {
    position: [number, number, number];
    rotation: [number, number, number];
    scale: [number, number, number];
  };
  readonly sockets?: Record<string, [number, number, number]>;
  readonly collider: ColliderSpec;
}

const IDENTITY_OFFSET = {
  position: [0, 0, 0] as [number, number, number],
  rotation: [0, 0, 0] as [number, number, number],
  scale: [1, 1, 1] as [number, number, number],
};

/**
 * KAFE 101 Merkezi 3D Asset Kayıt Defteri.
 * Tüm kahvehane mobilyaları ve aksesuarları bu kayıt üzerinden <ModelSlot /> ile render edilir.
 */
export const ASSET_REGISTRY: Record<AssetId, AssetDefinition> = {
  'furniture.okey_table': {
    id: 'furniture.okey_table',
    mode: 'procedural',
    gltfUrl: '/assets/models/okey_table.glb',
    ProceduralComponent: OkeyTableProcedural,
    transformOffset: IDENTITY_OFFSET,
    sockets: {
      centerDeck: [0, 0.77, 0],
      coaster0: [0.52, 0.77, 0.56],
      coaster1: [0.56, 0.77, -0.52],
      coaster2: [-0.52, 0.77, -0.56],
      coaster3: [-0.56, 0.77, 0.52],
    },
    collider: { shape: 'cuboid', args: [0.74, 0.384, 0.74], offset: [0, 0.384, 0] },
  },
  'furniture.chair': {
    id: 'furniture.chair',
    mode: 'procedural',
    gltfUrl: '/assets/models/chair.glb',
    ProceduralComponent: ChairProcedural,
    transformOffset: IDENTITY_OFFSET,
    sockets: {
      seatAnchor: [0, 0.49, 0],
    },
    collider: { shape: 'cuboid', args: [0.23, 0.47, 0.23], offset: [0, 0.47, 0] },
  },
  'furniture.side_table': {
    id: 'furniture.side_table',
    mode: 'procedural',
    gltfUrl: '/assets/models/side_table.glb',
    ProceduralComponent: SideTableProcedural,
    transformOffset: IDENTITY_OFFSET,
    collider: { shape: 'cylinder', args: [0.38, 0.49], offset: [0, 0.38, 0] },
  },
  'furniture.tea_counter': {
    id: 'furniture.tea_counter',
    mode: 'procedural',
    gltfUrl: '/assets/models/tea_counter.glb',
    ProceduralComponent: TeaCounterProcedural,
    transformOffset: IDENTITY_OFFSET,
    sockets: {
      teapotSpot: [0.1, 0.935, -0.15],
      traySpot: [0.06, 0.935, 0.32],
    },
    collider: { shape: 'cuboid', args: [0.5, 0.47, 1.6], offset: [0, 0.47, 0] },
  },
  'prop.wood_stove': {
    id: 'prop.wood_stove',
    mode: 'procedural',
    gltfUrl: '/assets/models/wood_stove.glb',
    ProceduralComponent: WoodStoveProcedural,
    transformOffset: IDENTITY_OFFSET,
    sockets: {
      burnerSlot: [-0.14, 0.885, 0.02],
    },
    collider: { shape: 'cuboid', args: [0.52, 0.46, 0.42], offset: [0.08, 0.46, 0] },
  },
  'prop.teapot': {
    id: 'prop.teapot',
    mode: 'procedural',
    gltfUrl: '/assets/models/teapot.glb',
    ProceduralComponent: TeapotProcedural,
    transformOffset: IDENTITY_OFFSET,
    sockets: {
      spout: [0.12, 0.24, 0],
    },
    collider: { shape: 'none', args: [] },
  },
  'prop.tea_glass': {
    id: 'prop.tea_glass',
    mode: 'procedural',
    gltfUrl: '/assets/models/tea_glass.glb',
    ProceduralComponent: TeaGlassProcedural,
    transformOffset: IDENTITY_OFFSET,
    collider: { shape: 'none', args: [] },
  },
  'prop.tea_tray': {
    id: 'prop.tea_tray',
    mode: 'procedural',
    gltfUrl: '/assets/models/tea_tray.glb',
    ProceduralComponent: TeaTrayProcedural,
    transformOffset: IDENTITY_OFFSET,
    collider: { shape: 'none', args: [] },
  },
  'prop.entrance_door': {
    id: 'prop.entrance_door',
    mode: 'procedural',
    gltfUrl: '/assets/models/entrance_door.glb',
    ProceduralComponent: EntranceDoorProcedural,
    transformOffset: IDENTITY_OFFSET,
    collider: { shape: 'cuboid', args: [0.65, 1.15, 0.05], offset: [0.65, 1.15, 0] },
  },
  'prop.wall_clock': {
    id: 'prop.wall_clock',
    mode: 'procedural',
    gltfUrl: '/assets/models/wall_clock.glb',
    ProceduralComponent: WallClockProcedural,
    transformOffset: IDENTITY_OFFSET,
    collider: { shape: 'none', args: [] },
  },
  'prop.wall_shelf': {
    id: 'prop.wall_shelf',
    mode: 'procedural',
    gltfUrl: '/assets/models/wall_shelf.glb',
    ProceduralComponent: WallShelfProcedural,
    transformOffset: IDENTITY_OFFSET,
    collider: { shape: 'none', args: [] },
  },
  'prop.painting_frame': {
    id: 'prop.painting_frame',
    mode: 'procedural',
    gltfUrl: '/assets/models/painting_frame.glb',
    ProceduralComponent: PaintingFrameProcedural,
    transformOffset: IDENTITY_OFFSET,
    collider: { shape: 'none', args: [] },
  },
  'prop.ceiling_lamp': {
    id: 'prop.ceiling_lamp',
    mode: 'procedural',
    gltfUrl: '/assets/models/ceiling_lamp.glb',
    ProceduralComponent: CeilingLampProcedural,
    transformOffset: IDENTITY_OFFSET,
    collider: { shape: 'none', args: [] },
  },
  'prop.vintage_radio': {
    id: 'prop.vintage_radio',
    mode: 'procedural',
    gltfUrl: '/assets/models/vintage_radio.glb',
    ProceduralComponent: VintageRadioProcedural,
    transformOffset: IDENTITY_OFFSET,
    collider: { shape: 'none', args: [] },
  },
  'prop.crt_tv': {
    id: 'prop.crt_tv',
    mode: 'procedural',
    gltfUrl: '/assets/models/crt_tv.glb',
    ProceduralComponent: CrtTvProcedural,
    transformOffset: IDENTITY_OFFSET,
    collider: { shape: 'none', args: [] },
  },
  'prop.ceiling_fan': {
    id: 'prop.ceiling_fan',
    mode: 'procedural',
    gltfUrl: '/assets/models/ceiling_fan.glb',
    ProceduralComponent: CeilingFanProcedural,
    transformOffset: IDENTITY_OFFSET,
    collider: { shape: 'none', args: [] },
  },
  'prop.wall_switch': {
    id: 'prop.wall_switch',
    mode: 'procedural',
    gltfUrl: '/assets/models/wall_switch.glb',
    ProceduralComponent: WallSwitchProcedural,
    transformOffset: IDENTITY_OFFSET,
    collider: { shape: 'none', args: [] },
  },
  'prop.cafe_sign': {
    id: 'prop.cafe_sign',
    mode: 'procedural',
    gltfUrl: '/assets/models/cafe_sign.glb',
    ProceduralComponent: CafeSignProcedural,
    transformOffset: IDENTITY_OFFSET,
    collider: { shape: 'none', args: [] },
  },
  'prop.maarif_calendar': {
    id: 'prop.maarif_calendar',
    mode: 'procedural',
    gltfUrl: '/assets/models/maarif_calendar.glb',
    ProceduralComponent: MaarifCalendarProcedural,
    transformOffset: IDENTITY_OFFSET,
    collider: { shape: 'none', args: [] },
  },
  'prop.coat_rack': {
    id: 'prop.coat_rack',
    mode: 'procedural',
    gltfUrl: '/assets/models/coat_rack.glb',
    ProceduralComponent: CoatRackProcedural,
    transformOffset: IDENTITY_OFFSET,
    collider: { shape: 'cylinder', args: [0.9, 0.24], offset: [0, 0.9, 0] },
  },
  'prop.door_bell': {
    id: 'prop.door_bell',
    mode: 'procedural',
    gltfUrl: '/assets/models/door_bell.glb',
    ProceduralComponent: DoorBellProcedural,
    transformOffset: IDENTITY_OFFSET,
    collider: { shape: 'none', args: [] },
  },
  'prop.zigon_sehpa': {
    id: 'prop.zigon_sehpa',
    mode: 'procedural',
    gltfUrl: '/assets/models/zigon_sehpa.glb',
    ProceduralComponent: ZigonSehpaProcedural,
    transformOffset: IDENTITY_OFFSET,
    collider: { shape: 'cuboid', args: [0.27, 0.27, 0.21], offset: [0, 0.27, 0] },
  },
  'prop.tespih': {
    id: 'prop.tespih',
    mode: 'procedural',
    gltfUrl: '/assets/models/tespih.glb',
    ProceduralComponent: TespihProcedural,
    transformOffset: IDENTITY_OFFSET,
    collider: { shape: 'none', args: [] },
  },
  'prop.newspaper': {
    id: 'prop.newspaper',
    mode: 'procedural',
    gltfUrl: '/assets/models/newspaper.glb',
    ProceduralComponent: NewspaperProcedural,
    transformOffset: IDENTITY_OFFSET,
    collider: { shape: 'none', args: [] },
  },
  'prop.live_yazboz': {
    id: 'prop.live_yazboz',
    mode: 'procedural',
    gltfUrl: '/assets/models/live_yazboz.glb',
    ProceduralComponent: LiveYazbozProcedural,
    transformOffset: IDENTITY_OFFSET,
    collider: { shape: 'none', args: [] },
  },
};
