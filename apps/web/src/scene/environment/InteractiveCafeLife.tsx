'use client';

import { memo, useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { CuboidCollider, CylinderCollider, RigidBody } from '@react-three/rapier';
import { CAFE_PROPS, type BeverageType } from '@kafe101/shared';
import { ModelSlot } from '@/assets/ModelSlot';
import { ChestnutBatchProcedural } from '@/assets/procedural/CafeLifeAssets';
import { interactionRegistry } from '@/interaction/registry';
import { useCafeStore } from '@/stores/use-cafe-store';
import { useMultiplayerStore } from '@/stores/use-multiplayer-store';
import { useSocialStore } from '@/stores/use-social-store';

const TV_LABELS = {
  off: 'Kapalı',
  match: 'Spor Kanalı (Maç)',
  static: 'Karıncalı Ekran ([R] Vur!)',
  weather: 'Hava Durumu',
} as const;

function InteractiveCrtTv() {
  useEffect(() => {
    return interactionRegistry.register({
      id: 'prop_crt_tv',
      kind: 'crt_tv',
      maxDistance: 3.1,
      getPrompt(ctx) {
        if (ctx.posture !== 'STANDING') return null;
        const ch = useSocialStore.getState().env.tvChannel;
        return {
          targetId: 'prop_crt_tv',
          primaryKey: 'E',
          primaryLabel: ch === 'off' ? 'Televizyonu Aç' : 'Kanal Değiştir',
          secondaryKey: ch !== 'off' ? 'R' : undefined,
          secondaryLabel: ch === 'static' ? 'TV’ye Vur (Düzelt)' : ch !== 'off' ? 'TV’ye Vur' : undefined,
          subtitle: `📺 ${TV_LABELS[ch]}`,
        };
      },
      canInteract(ctx) {
        return ctx.posture === 'STANDING';
      },
      onInteract() {
        const playMode = useMultiplayerStore.getState().playMode;
        useSocialStore.getState().cycleTvChannel(playMode);
      },
      onSecondaryInteract() {
        const playMode = useMultiplayerStore.getState().playMode;
        useSocialStore.getState().slapTv(playMode);
      },
    });
  }, []);

  return (
    <group
      position={[CAFE_PROPS.crtTv[0], CAFE_PROPS.crtTv[1], CAFE_PROPS.crtTv[2]]}
      rotation={[0, -0.68, 0]}
    >
      <ModelSlot assetId="prop.crt_tv" interactableId="prop_crt_tv" />
      <mesh position={[0, -0.02, 0.02]} userData={{ interactableId: 'prop_crt_tv' }}>
        <boxGeometry args={[0.74, 0.58, 0.44]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}

function InteractiveLightSwitch() {
  useEffect(() => {
    return interactionRegistry.register({
      id: 'prop_switch_lights',
      kind: 'wall_switch',
      maxDistance: 2.4,
      getPrompt(ctx) {
        if (ctx.posture !== 'STANDING') return null;
        const on = useSocialStore.getState().env.lightsOn;
        return {
          targetId: 'prop_switch_lights',
          primaryKey: 'E',
          primaryLabel: on ? 'Tavan Lambalarını Kapat' : 'Tavan Lambalarını Yak',
          subtitle: on ? '💡 Salon Aydınlık' : '🌙 Sadece Soba & Pencere Işığı',
        };
      },
      canInteract(ctx) {
        return ctx.posture === 'STANDING';
      },
      onInteract() {
        const playMode = useMultiplayerStore.getState().playMode;
        useSocialStore.getState().toggleLights(playMode);
      },
    });
  }, []);

  return (
    <group
      position={[CAFE_PROPS.lightSwitch[0], CAFE_PROPS.lightSwitch[1], CAFE_PROPS.lightSwitch[2]]}
      rotation={[0, Math.PI, 0]}
    >
      <ModelSlot assetId="prop.wall_switch" interactableId="prop_switch_lights" />
      <mesh position={[0, 0, 0.04]} userData={{ interactableId: 'prop_switch_lights' }}>
        <boxGeometry args={[0.16, 0.22, 0.12]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}

function InteractiveFanSwitch() {
  useEffect(() => {
    return interactionRegistry.register({
      id: 'prop_switch_fan',
      kind: 'wall_switch',
      maxDistance: 2.4,
      getPrompt(ctx) {
        if (ctx.posture !== 'STANDING') return null;
        const sp = useSocialStore.getState().env.fanSpeed;
        const label = sp === 0 ? 'Kapalı' : sp === 1 ? 'Yavaş' : 'Hızlı';
        return {
          targetId: 'prop_switch_fan',
          primaryKey: 'E',
          primaryLabel: 'Vantilatör Hızını Değiştir',
          subtitle: `🌀 Tavan Vantilatörü: ${label}`,
        };
      },
      canInteract(ctx) {
        return ctx.posture === 'STANDING';
      },
      onInteract() {
        const playMode = useMultiplayerStore.getState().playMode;
        useSocialStore.getState().cycleFan(playMode);
      },
    });
  }, []);

  return (
    <group
      position={[CAFE_PROPS.fanSwitch[0], CAFE_PROPS.fanSwitch[1], CAFE_PROPS.fanSwitch[2]]}
      rotation={[0, Math.PI, 0]}
    >
      <ModelSlot assetId="prop.wall_switch" variant="fan" interactableId="prop_switch_fan" />
      <mesh position={[0, 0, 0.04]} userData={{ interactableId: 'prop_switch_fan' }}>
        <boxGeometry args={[0.16, 0.22, 0.12]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}

function InteractiveFirewoodBucket() {
  useEffect(() => {
    return interactionRegistry.register({
      id: 'prop_firewood_bucket',
      kind: 'firewood_bucket',
      maxDistance: 2.5,
      getPrompt(ctx) {
        if (ctx.posture !== 'STANDING') return null;
        if (ctx.heldItem?.kind === 'firewood') {
          return {
            targetId: 'prop_firewood_bucket',
            primaryKey: 'E',
            primaryLabel: 'Odunu Kovaya Geri Koy',
            subtitle: 'Veya sobaya yaklaşıp [E] ile ateşe at',
          };
        }
        if (ctx.heldItem !== null) return null;
        return {
          targetId: 'prop_firewood_bucket',
          primaryKey: 'E',
          primaryLabel: 'Odun Al',
          subtitle: '🪵 Meşe Odunu Kovası · Sobayı 60 sn harlar',
        };
      },
      canInteract(ctx) {
        if (ctx.posture !== 'STANDING') return false;
        return ctx.heldItem === null || ctx.heldItem.kind === 'firewood';
      },
      onInteract(ctx) {
        const playMode = useMultiplayerStore.getState().playMode;
        const social = useSocialStore.getState();
        if (ctx.heldItem?.kind === 'firewood') {
          social.placeHeldProp('surface', playMode);
        } else {
          social.pickupProp('firewood', 'firewood_log', playMode);
        }
      },
    });
  }, []);

  return (
    <group
      position={[
        CAFE_PROPS.firewoodBucket[0],
        CAFE_PROPS.firewoodBucket[1],
        CAFE_PROPS.firewoodBucket[2],
      ]}
    >
      <mesh position={[0, 0.2, 0]} userData={{ interactableId: 'prop_firewood_bucket' }}>
        <cylinderGeometry args={[0.24, 0.24, 0.44, 12]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}

function InteractiveStoveChestnuts() {
  const chestnuts = useSocialStore((s) => s.env.chestnuts);
  const badgeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    return interactionRegistry.register({
      id: 'prop_stove_chestnuts',
      kind: 'stove_chestnuts',
      maxDistance: 2.5,
      getPrompt(ctx) {
        if (ctx.posture !== 'STANDING') return null;
        const ch = useSocialStore.getState().env.chestnuts;
        if (ch.count === 0) {
          return {
            targetId: 'prop_stove_chestnuts',
            primaryKey: 'E',
            primaryLabel: 'Sobanın Üstüne Kestane Koy',
            subtitle: '🌰 15 sn közde pişer',
          };
        }
        if (!ch.isCooked) {
          return {
            targetId: 'prop_stove_chestnuts',
            primaryKey: '—',
            primaryLabel: `Kestane Pişiyor (%${Math.round(ch.cookProgress)})`,
            disabledReason: 'Nar gibi olunca [E] ile alabilirsin',
          };
        }
        return {
          targetId: 'prop_stove_chestnuts',
          primaryKey: 'E',
          primaryLabel: `Pişmiş Kestane Ye (${ch.count} kaldı)`,
          subtitle: '🌰 Sıcacık Köz Kestane',
        };
      },
      canInteract(ctx) {
        if (ctx.posture !== 'STANDING') return false;
        const ch = useSocialStore.getState().env.chestnuts;
        return ch.count === 0 || ch.isCooked;
      },
      onInteract() {
        const playMode = useMultiplayerStore.getState().playMode;
        useSocialStore.getState().interactChestnuts(playMode);
      },
    });
  }, []);

  useFrame(({ camera }) => {
    if (!badgeRef.current) return;
    const dx = camera.position.x - CAFE_PROPS.stoveChestnuts[0];
    const dz = camera.position.z - CAFE_PROPS.stoveChestnuts[2];
    const show =
      useCafeStore.getState().hasEnteredCafe &&
      chestnuts.count > 0 &&
      dx * dx + dz * dz <= 20;
    badgeRef.current.style.display = show ? 'flex' : 'none';
  });

  return (
    <group
      position={[
        CAFE_PROPS.stoveChestnuts[0],
        CAFE_PROPS.stoveChestnuts[1],
        CAFE_PROPS.stoveChestnuts[2],
      ]}
    >
      <mesh position={[0, 0.06, 0]} userData={{ interactableId: 'prop_stove_chestnuts' }}>
        <cylinderGeometry args={[0.14, 0.14, 0.14, 10]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      {chestnuts.count > 0 && (
        <group userData={{ interactableId: 'prop_stove_chestnuts' }}>
          <ChestnutBatchProcedural
            count={chestnuts.count}
            cookProgress={chestnuts.cookProgress}
            isCooked={chestnuts.isCooked}
          />
          <Html position={[0, 0.22, 0]} center distanceFactor={5.2}>
            <div
              ref={badgeRef}
              style={{ display: 'none' }}
              className={`pointer-events-none items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold whitespace-nowrap shadow ${
                chestnuts.isCooked
                  ? 'border-emerald-300/60 bg-emerald-950/90 text-emerald-100'
                  : 'border-amber-300/50 bg-[#1e120a]/90 text-amber-100'
              }`}
            >
              <span>🌰</span>
              <span>
                {chestnuts.isCooked
                  ? `Hazır (${chestnuts.count})`
                  : `%${Math.round(chestnuts.cookProgress)}`}
              </span>
            </div>
          </Html>
        </group>
      )}
    </group>
  );
}

const COUNTER_BEVERAGE_STATIONS: ReadonlyArray<{
  id: string;
  beverage: BeverageType;
  label: string;
  subtitle: string;
  position: readonly [number, number, number];
}> = [
  {
    id: 'prop_bev_oralet_orange',
    beverage: 'oralet_orange',
    label: 'Portakal Oralet Hazırla',
    subtitle: '🍊 Cam Kavanoz · Sıcak Suyla Karıştır',
    position: CAFE_PROPS.oraletOrangeJar,
  },
  {
    id: 'prop_bev_oralet_kiwi',
    beverage: 'oralet_kiwi',
    label: 'Kivi Oralet Hazırla',
    subtitle: '🥝 Cam Kavanoz · Parlak Yeşil Oralet',
    position: CAFE_PROPS.oraletKiwiJar,
  },
  {
    id: 'prop_bev_oralet_kusburnu',
    beverage: 'kusburnu',
    label: 'Kuşburnu Hazırla',
    subtitle: '🫐 Cam Kavanoz · Sıcak Kuşburnu',
    position: CAFE_PROPS.oraletKusburnuJar,
  },
  {
    id: 'prop_bev_turkish_coffee',
    beverage: 'turkish_coffee',
    label: 'Türk Kahvesi Pişir',
    subtitle: '☕ Bakır Cezve · Fincan & Soğuk Suyla',
    position: CAFE_PROPS.coffeeStation,
  },
];

function InteractiveBeverageStation({
  station,
}: {
  station: (typeof COUNTER_BEVERAGE_STATIONS)[number];
}) {
  useEffect(() => {
    return interactionRegistry.register({
      id: station.id,
      kind: 'beverage_station',
      maxDistance: 2.6,
      getPrompt(ctx) {
        if (ctx.posture !== 'STANDING') return null;
        if (ctx.heldItem !== null && ctx.heldItem.kind !== 'tea_glass') {
          return {
            targetId: station.id,
            primaryKey: '—',
            primaryLabel: station.label,
            disabledReason: 'Önce elindeki nesneyi [G]/[Q] ile bırak',
          };
        }
        return {
          targetId: station.id,
          primaryKey: 'E',
          primaryLabel: station.label,
          subtitle: station.subtitle,
        };
      },
      canInteract(ctx) {
        return (
          ctx.posture === 'STANDING' &&
          (ctx.heldItem === null || ctx.heldItem.kind === 'tea_glass')
        );
      },
      onInteract() {
        const playMode = useMultiplayerStore.getState().playMode;
        useSocialStore.getState().prepareBeverageAtCounter(station.beverage, playMode);
      },
    });
  }, [station]);

  return (
    <group position={[station.position[0], station.position[1], station.position[2]]}>
      <mesh position={[0, 0.1, 0]} userData={{ interactableId: station.id }}>
        <cylinderGeometry args={[0.1, 0.1, 0.24, 10]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </group>
  );
}

function InteractiveTespihAndNewspaper() {
  const tespihHolderId = useSocialStore((s) => s.env.tespihHolderId);
  const newspaperHolderId = useSocialStore((s) => s.env.newspaperHolderId);

  useEffect(() => {
    const unregTespih = interactionRegistry.register({
      id: 'prop_sehpa_tespih',
      kind: 'tespih',
      maxDistance: 2.5,
      getPrompt(ctx) {
        if (ctx.posture !== 'STANDING') return null;
        if (ctx.heldItem?.kind === 'tespih') {
          return {
            targetId: 'prop_sehpa_tespih',
            primaryKey: 'E',
            primaryLabel: 'Tespihi Sehpaya Bırak',
          };
        }
        if (ctx.heldItem !== null) return null;
        if (useSocialStore.getState().env.tespihHolderId !== null) return null;
        return {
          targetId: 'prop_sehpa_tespih',
          primaryKey: 'E',
          primaryLabel: 'Kehribar Tespihi Al',
          subtitle: '📿 Alınca [Sol Tık] ile çekebilirsin',
        };
      },
      canInteract(ctx) {
        if (ctx.posture !== 'STANDING') return false;
        if (ctx.heldItem?.kind === 'tespih') return true;
        return ctx.heldItem === null && useSocialStore.getState().env.tespihHolderId === null;
      },
      onInteract(ctx) {
        const playMode = useMultiplayerStore.getState().playMode;
        const social = useSocialStore.getState();
        if (ctx.heldItem?.kind === 'tespih') {
          social.placeHeldProp('surface', playMode);
        } else {
          social.pickupProp('tespih', 'main_tespih', playMode);
        }
      },
    });

    const unregNewspaper = interactionRegistry.register({
      id: 'prop_sehpa_newspaper',
      kind: 'newspaper',
      maxDistance: 2.5,
      getPrompt(ctx) {
        if (ctx.posture !== 'STANDING') return null;
        if (ctx.heldItem?.kind === 'newspaper') {
          return {
            targetId: 'prop_sehpa_newspaper',
            primaryKey: 'E',
            primaryLabel: 'Gazeteyi Sehpaya Bırak',
          };
        }
        if (ctx.heldItem !== null) return null;
        if (useSocialStore.getState().env.newspaperHolderId !== null) return null;
        return {
          targetId: 'prop_sehpa_newspaper',
          primaryKey: 'E',
          primaryLabel: 'Katlı Gazeteyi Al',
          subtitle: '📰 KAFE Gazetesi · Günlük Baskı',
        };
      },
      canInteract(ctx) {
        if (ctx.posture !== 'STANDING') return false;
        if (ctx.heldItem?.kind === 'newspaper') return true;
        return ctx.heldItem === null && useSocialStore.getState().env.newspaperHolderId === null;
      },
      onInteract(ctx) {
        const playMode = useMultiplayerStore.getState().playMode;
        const social = useSocialStore.getState();
        if (ctx.heldItem?.kind === 'newspaper') {
          social.placeHeldProp('surface', playMode);
        } else {
          social.pickupProp('newspaper', 'main_newspaper', playMode);
        }
      },
    });

    return () => {
      unregTespih();
      unregNewspaper();
    };
  }, []);

  return (
    <group
      position={[CAFE_PROPS.zigonSehpa[0], CAFE_PROPS.zigonSehpa[1], CAFE_PROPS.zigonSehpa[2]]}
    >
      {/* Zigon Sehpa + Cam Küllük (Fiziksel Collider) */}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[0.27, 0.27, 0.21]} position={[0, 0.27, 0]} />
        <ModelSlot assetId="prop.zigon_sehpa" />
      </RigidBody>

      {/* Sehpa Üstü Etkileşimli Kehribar Tespih */}
      <group position={[-0.14, 0.522, 0.08]}>
        <mesh position={[0, 0.025, 0]} userData={{ interactableId: 'prop_sehpa_tespih' }}>
          <cylinderGeometry args={[0.09, 0.09, 0.08, 10]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        {tespihHolderId === null && (
          <group userData={{ interactableId: 'prop_sehpa_tespih' }}>
            <ModelSlot assetId="prop.tespih" />
          </group>
        )}
      </group>

      {/* Sehpa Üstü Etkileşimli Katlı Gazete */}
      <group position={[0.02, 0.526, -0.02]} rotation={[0, -0.3, 0]}>
        <mesh position={[0, 0.025, 0]} userData={{ interactableId: 'prop_sehpa_newspaper' }}>
          <boxGeometry args={[0.28, 0.07, 0.34]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
        {newspaperHolderId === null && (
          <group userData={{ interactableId: 'prop_sehpa_newspaper' }}>
            <ModelSlot assetId="prop.newspaper" />
          </group>
        )}
      </group>
    </group>
  );
}

const StaticCafeLifeDecor = memo(function StaticCafeLifeDecor() {
  return (
    <>
      {/* Esprili Kahvehane Duvar Tabelaları (3 adet) */}
      <ModelSlot
        assetId="prop.cafe_sign"
        variant="veresiye"
        position={[-4.55, 2.52, -4.86]}
      />
      <ModelSlot
        assetId="prop.cafe_sign"
        variant="sirketten"
        position={[-5.86, 2.58, 1.15]}
        rotation={[0, Math.PI / 2, 0]}
      />
      <ModelSlot
        assetId="prop.cafe_sign"
        variant="tas_calan"
        position={[0, 2.95, 4.86]}
        rotation={[0, Math.PI, 0]}
      />

      {/* Saatli Maarif Takvimi (Çay Ocağı Kuzeyi, Batı Duvarı) */}
      <ModelSlot
        assetId="prop.maarif_calendar"
        position={[
          CAFE_PROPS.maarifCalendar[0],
          CAFE_PROPS.maarifCalendar[1],
          CAFE_PROPS.maarifCalendar[2],
        ]}
        rotation={[0, Math.PI / 2, 0]}
      />

      {/* Canlı 3D Yazboz (Kuzey Duvarı, Sağ Taraf) */}
      <ModelSlot
        assetId="prop.live_yazboz"
        position={[CAFE_PROPS.liveYazboz[0], CAFE_PROPS.liveYazboz[1], CAFE_PROPS.liveYazboz[2]]}
      />

      {/* Giriş Yanı Ahşap Palto & Şapka Askılığı */}
      <RigidBody
        type="fixed"
        colliders={false}
        position={[CAFE_PROPS.coatRack[0], CAFE_PROPS.coatRack[1], CAFE_PROPS.coatRack[2]]}
      >
        <CylinderCollider args={[0.9, 0.24]} position={[0, 0.9, 0]} />
        <ModelSlot assetId="prop.coat_rack" />
      </RigidBody>
    </>
  );
});

/**
 * Kahvehanenin yeni canlı varlıkları ve çok oyunculu etkileşimleri:
 * - Tüplü TV (kanal + [R] vurarak düzeltme), Tavan Vantilatörü, Işık & Vantilatör Anahtarları
 * - Kapı Çıngırağı, Odun Kovası, Soba Üstü Kestane, Oralet & Türk Kahvesi İstasyonları
 * - Zigon Sehpa + Tespih Çekme + Gazete, Duvar Tabelaları, Saatli Maarif Takvimi & Canlı Yazboz
 */
export const InteractiveCafeLife = memo(function InteractiveCafeLife() {
  return (
    <group name="interactive_cafe_life">
      <StaticCafeLifeDecor />
      <InteractiveCrtTv />
      <InteractiveLightSwitch />
      <InteractiveFanSwitch />
      <ModelSlot
        assetId="prop.ceiling_fan"
        position={[CAFE_PROPS.ceilingFan[0], CAFE_PROPS.ceilingFan[1], CAFE_PROPS.ceilingFan[2]]}
      />
      <ModelSlot
        assetId="prop.door_bell"
        position={[CAFE_PROPS.doorBell[0], CAFE_PROPS.doorBell[1], CAFE_PROPS.doorBell[2]]}
      />
      <InteractiveFirewoodBucket />
      <InteractiveStoveChestnuts />
      {COUNTER_BEVERAGE_STATIONS.map((station) => (
        <InteractiveBeverageStation key={station.id} station={station} />
      ))}
      <InteractiveTespihAndNewspaper />
    </group>
  );
});
