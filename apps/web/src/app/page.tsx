'use client';

import dynamic from 'next/dynamic';
import { BeverageOrderModal } from '@/components/hud/BeverageOrderModal';
import { ChatPanel } from '@/components/hud/ChatPanel';
import { CrosshairAndPrompt } from '@/components/hud/CrosshairAndPrompt';
import { OkeyHud } from '@/components/hud/OkeyHud';
import { RadioNowPlayingToast } from '@/components/hud/RadioNowPlayingToast';
import { ScorepadModal } from '@/components/hud/ScorepadModal';
import { SocialHud } from '@/components/hud/SocialHud';
import { TavlaGameOverlay } from '@/components/hud/TavlaGameOverlay';
import { VoiceAndRoomHud } from '@/components/hud/VoiceAndRoomHud';
import { CafeOverlay } from '@/components/lobby/CafeOverlay';

const CafeCanvas = dynamic(
  () => import('@/scene/CafeCanvas').then((mod) => mod.CafeCanvas),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-screen w-screen flex-col items-center justify-center bg-[#160e09] text-amber-100">
        <p className="font-serif text-3xl font-bold tracking-wide text-amber-200">KAFE 101</p>
        <p className="mt-2 text-sm text-amber-200/70">Kahvehane hazırlanıyor...</p>
      </div>
    ),
  }
);

export default function HomePage() {
  return (
    <main className="relative h-screen w-screen overflow-hidden">
      <CafeCanvas />
      <CrosshairAndPrompt />
      <OkeyHud />
      <TavlaGameOverlay />
      <BeverageOrderModal />
      <ChatPanel />
      <RadioNowPlayingToast />
      <ScorepadModal />
      <SocialHud />
      <VoiceAndRoomHud />
      <CafeOverlay />
    </main>
  );
}
