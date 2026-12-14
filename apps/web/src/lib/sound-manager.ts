import * as THREE from 'three';
import { AMBIENT_NPC_TABLE_POS, CAFE_PROPS, TEA_STATIONS } from '@kafe101/shared';

export type SoundEffectId =
  | 'tile_clack'
  | 'dice_roll'
  | 'chair_scrape'
  | 'footstep'
  | 'door_creak'
  | 'tea_pour'
  | 'tea_sip'
  | 'glass_clink'
  | 'slap'
  | 'emote_pop'
  | 'pickup'
  | 'place'
  | 'turn_warning'
  | 'chat_msg'
  | 'tavla_move'
  | 'radio_click'
  | 'radio_static'
  | 'door_bell'
  | 'light_switch'
  | 'tv_slap'
  | 'tespih_click'
  | 'firewood_toss'
  | 'chestnut_eat';

export type AmbientLoopId = 'stove_crackle' | 'teapot_boil' | 'cafe_ambience';
export type SoundAssetId = SoundEffectId | AmbientLoopId;

const TEMP_FORWARD = new THREE.Vector3();
const TEMP_UP = new THREE.Vector3();

/**
 * İleride harici .mp3 / .ogg ses dosyaları eklendiğinde tek satırla bağlanabilir.
 * Dosya tanımlı değilse veya yüklenemezse otomatik olarak temiz Web Audio prosedürel senteze düşer.
 */
const DEFAULT_AUDIO_URLS: Partial<Record<SoundAssetId, string>> = {};

interface LoopingSourceHandle {
  gain: GainNode;
  panner: PannerNode | null;
  stop: () => void;
}

class CafeSoundManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private radioGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;

  private assetUrls = new Map<SoundAssetId, string>();
  private decodedBuffers = new Map<SoundAssetId, AudioBuffer>();
  private loadingUrls = new Set<string>();
  private failedUrls = new Set<string>();

  private stoveLoop: LoopingSourceHandle | null = null;
  private boilLoop: LoopingSourceHandle | null = null;
  private ambienceLoop: LoopingSourceHandle | null = null;
  private fanLoop: LoopingSourceHandle | null = null;
  private crackleTimer: ReturnType<typeof setInterval> | null = null;
  private hallAmbienceTimer: ReturnType<typeof setInterval> | null = null;

  private muted = false;
  private masterVolume = 0.8;
  private ambientVolume = 0.7;
  private radioVolume = 0.65;
  private ambienceActive = false;
  private stoveFireBoosted = false;
  private currentFanSpeed: 0 | 1 | 2 = 0;
  private footstepToggle = false;
  private currentBoilTargetGain = 0;

  constructor() {
    for (const [key, url] of Object.entries(DEFAULT_AUDIO_URLS)) {
      if (url) this.assetUrls.set(key as SoundAssetId, url);
    }
  }

  /**
   * Harici bir .mp3 / .ogg dosyasını belirli bir ses efektine bağlar.
   */
  public registerSoundAsset(id: SoundAssetId, url: string): void {
    this.assetUrls.set(id, url);
    this.decodedBuffers.delete(id);
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        muted ? 0 : this.masterVolume,
        this.ctx.currentTime,
        0.04
      );
    }
  }

  public toggleMuted(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public setMasterVolume(volume: number): void {
    this.masterVolume = Math.max(0, Math.min(1, volume));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.04);
    }
  }

  public setAmbientVolume(volume: number): void {
    this.ambientVolume = Math.max(0, Math.min(1, volume));
    if (this.ambientGain && this.ctx) {
      this.ambientGain.gain.setTargetAtTime(this.ambientVolume, this.ctx.currentTime, 0.05);
    }
  }

  public setRadioVolume(volume: number): void {
    this.radioVolume = Math.max(0, Math.min(1, volume));
    if (this.radioGain && this.ctx) {
      this.radioGain.gain.setTargetAtTime(this.radioVolume, this.ctx.currentTime, 0.05);
    }
  }

  public getRadioVolume(): number {
    return this.radioVolume;
  }

  public getAudioContext(): AudioContext | null {
    return this.ctx;
  }

  public getRadioOutputNode(): GainNode | null {
    this.unlock();
    return this.radioGain;
  }

  public getPinkNoiseBuffer(): AudioBuffer | null {
    this.unlock();
    return this.pinkNoiseBuffer;
  }

  public unlock(): AudioContext | null {
    if (typeof window === 'undefined') return null;

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;

      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;
      this.masterGain.connect(this.ctx.destination);

      this.ambientGain = this.ctx.createGain();
      this.ambientGain.gain.value = this.ambientVolume;
      this.ambientGain.connect(this.masterGain);

      this.radioGain = this.ctx.createGain();
      this.radioGain.gain.value = this.radioVolume;
      this.radioGain.connect(this.masterGain);

      this.noiseBuffer = this.createWhiteNoiseBuffer(this.ctx, 2.0);
      this.pinkNoiseBuffer = this.createPinkNoiseBuffer(this.ctx, 3.0);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }

    return this.ctx;
  }

  /**
   * Kamera pozisyonu ve yönünü her karede Web Audio 3D AudioListener ile senkronlar.
   */
  public updateListener(camera: THREE.Camera): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;

    const listener = ctx.listener;
    const now = ctx.currentTime;
    const pos = camera.position;

    camera.getWorldDirection(TEMP_FORWARD);
    TEMP_UP.set(0, 1, 0).applyQuaternion(camera.quaternion).normalize();

    if ('positionX' in listener && listener.positionX) {
      listener.positionX.setTargetAtTime(pos.x, now, 0.015);
      listener.positionY.setTargetAtTime(pos.y, now, 0.015);
      listener.positionZ.setTargetAtTime(pos.z, now, 0.015);
      listener.forwardX.setTargetAtTime(TEMP_FORWARD.x, now, 0.015);
      listener.forwardY.setTargetAtTime(TEMP_FORWARD.y, now, 0.015);
      listener.forwardZ.setTargetAtTime(TEMP_FORWARD.z, now, 0.015);
      listener.upX.setTargetAtTime(TEMP_UP.x, now, 0.015);
      listener.upY.setTargetAtTime(TEMP_UP.y, now, 0.015);
      listener.upZ.setTargetAtTime(TEMP_UP.z, now, 0.015);
    } else if (typeof listener.setPosition === 'function') {
      listener.setPosition(pos.x, pos.y, pos.z);
      listener.setOrientation(
        TEMP_FORWARD.x,
        TEMP_FORWARD.y,
        TEMP_FORWARD.z,
        TEMP_UP.x,
        TEMP_UP.y,
        TEMP_UP.z
      );
    }
  }

  /**
   * Sürekli 3D ortam seslerini (soba çıtırtısı, çaydanlık kaynama, hafif kahvehane uğultusu) başlatır.
   */
  public startAmbience(): void {
    const ctx = this.unlock();
    if (!ctx || !this.masterGain || this.ambienceActive) return;
    this.ambienceActive = true;

    // 1) Odun Sobası — sobanın 3D koordinatına sabitlenmiş ılık ateş uğultusu + çıtırtı
    this.stoveLoop = this.createStoveCrackleLoop(ctx, [
      CAFE_PROPS.woodStove[0],
      0.55,
      CAFE_PROPS.woodStove[2],
    ]);

    // 2) Çaydanlık Kaynama — dinamik pozisyonlu, ısıya göre açılan fokurdama
    this.boilLoop = this.createTeapotBoilLoop(ctx, [
      TEA_STATIONS.stoveBurnerPos[0],
      TEA_STATIONS.stoveBurnerPos[1] + 0.16,
      TEA_STATIONS.stoveBurnerPos[2],
    ]);

    // 3) Hafif Arka Plan Kahvehane Uğultusu (stereo yumuşak oda atmosferi)
    this.ambienceLoop = this.createCafeAmbienceLoop(ctx);

    // 4) Tavan Vantilatörü hafif uğultusu
    this.fanLoop = this.createCeilingFanLoop(ctx, CAFE_PROPS.ceilingFan);
    this.updateFanHum(this.currentFanSpeed);

    // Rastgele odun çıtırtısı kıvılcımları (soba 3D konumundan; odun atılınca sıklaşır)
    this.crackleTimer = setInterval(() => {
      if (!this.ambienceActive || this.muted || !this.ctx || this.ctx.state !== 'running') return;
      const prob = this.stoveFireBoosted ? 0.92 : 0.58;
      if (Math.random() < prob) {
        this.playStoveCracklePop([
          CAFE_PROPS.woodStove[0] + (Math.random() - 0.5) * 0.2,
          0.5 + Math.random() * 0.25,
          CAFE_PROPS.woodStove[2] + (Math.random() - 0.5) * 0.2,
        ]);
      }
    }, 340);

    // Kahvehane salonu canlı ortam sesleri: çay ocağı kaşık/bardak şıkırtısı & yan masa okey taşı tıkırtısı
    this.hallAmbienceTimer = setInterval(() => {
      if (!this.ambienceActive || this.muted || !this.ctx || this.ctx.state !== 'running') return;
      if (this.ambientVolume <= 0.02) return;
      const roll = Math.random();
      if (roll < 0.35) {
        this.playAmbientEvent('glass_clink', TEA_STATIONS.counterTeapotPos, 0.24 * this.ambientVolume);
      } else if (roll < 0.72) {
        this.playAmbientEvent(
          'tile_clack',
          [AMBIENT_NPC_TABLE_POS[0], 0.8, AMBIENT_NPC_TABLE_POS[2]],
          0.22 * this.ambientVolume
        );
      } else {
        this.playChatterMurmurBurst([
          AMBIENT_NPC_TABLE_POS[0] + (Math.random() - 0.5) * 0.8,
          1.35,
          AMBIENT_NPC_TABLE_POS[2] + (Math.random() - 0.5) * 0.8,
        ]);
      }
    }, 2600);
  }

  public stopAmbience(): void {
    this.ambienceActive = false;
    if (this.crackleTimer) {
      clearInterval(this.crackleTimer);
      this.crackleTimer = null;
    }
    if (this.hallAmbienceTimer) {
      clearInterval(this.hallAmbienceTimer);
      this.hallAmbienceTimer = null;
    }
    this.stoveLoop?.stop();
    this.stoveLoop = null;
    this.boilLoop?.stop();
    this.boilLoop = null;
    this.ambienceLoop?.stop();
    this.ambienceLoop = null;
    this.fanLoop?.stop();
    this.fanLoop = null;
    this.stoveFireBoosted = false;
  }

  public setStoveFireBoost(boosted: boolean): void {
    this.stoveFireBoosted = boosted;
    if (this.stoveLoop && this.ctx) {
      this.stoveLoop.gain.gain.setTargetAtTime(boosted ? 0.36 : 0.2, this.ctx.currentTime, 0.2);
    }
  }

  public updateFanHum(speed: 0 | 1 | 2): void {
    this.currentFanSpeed = speed;
    if (!this.fanLoop || !this.ctx) return;
    const targetGain = speed === 0 ? 0.0001 : speed === 1 ? 0.032 : 0.068;
    this.fanLoop.gain.gain.setTargetAtTime(targetGain, this.ctx.currentTime, 0.25);
  }

  /**
   * Çaydanlığın canlı 3D pozisyonunu ve kaynama şiddetini günceller.
   */
  public updateTeapotBoilSource(
    position: readonly [number, number, number],
    intensity: number
  ): void {
    if (!this.boilLoop || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const clamped = Math.max(0, Math.min(1, intensity));

    if (this.boilLoop.panner) {
      this.setPannerPosition(this.boilLoop.panner, position, now);
    }

    const targetGain = clamped * 0.16;
    if (Math.abs(targetGain - this.currentBoilTargetGain) > 0.002) {
      this.currentBoilTargetGain = targetGain;
      this.boilLoop.gain.gain.setTargetAtTime(targetGain, now, 0.18);
    }
  }

  /**
   * Tek seferlik 3D veya 2D ses efekti oynatır.
   * Harici dosya kayıtlıysa onu çalar, yoksa Web Audio prosedürel sentezini kullanır.
   */
  public play(
    id: SoundEffectId,
    worldPosition?: readonly [number, number, number],
    volume = 1
  ): void {
    if (this.muted) return;
    const ctx = this.unlock();
    if (!ctx || !this.masterGain || ctx.state !== 'running') return;

    const customUrl = this.assetUrls.get(id);
    if (customUrl && !this.failedUrls.has(customUrl)) {
      const cached = this.decodedBuffers.get(id);
      if (cached) {
        this.playAudioBuffer(ctx, cached, worldPosition, volume);
        return;
      }
      // Arka planda yükle, bu çalım için anlık prosedürel yedeği oynat
      void this.preloadAsset(id, customUrl);
    }

    const out = this.createOutputNode(ctx, worldPosition, volume);
    const now = ctx.currentTime;

    switch (id) {
      case 'tile_clack':
        this.synthTileClack(ctx, out, now);
        break;
      case 'dice_roll':
        this.synthDiceRoll(ctx, out, now);
        break;
      case 'chair_scrape':
        this.synthChairScrape(ctx, out, now);
        break;
      case 'footstep':
        this.synthFootstep(ctx, out, now);
        break;
      case 'door_creak':
        this.synthDoorCreak(ctx, out, now);
        break;
      case 'tea_pour':
        this.synthTeaPour(ctx, out, now);
        break;
      case 'tea_sip':
        this.synthTeaSip(ctx, out, now);
        break;
      case 'glass_clink':
        this.synthGlassClink(ctx, out, now);
        break;
      case 'slap':
        this.synthSlap(ctx, out, now);
        break;
      case 'emote_pop':
        this.synthEmotePop(ctx, out, now);
        break;
      case 'pickup':
        this.synthPickupOrPlace(ctx, out, now, true);
        break;
      case 'place':
        this.synthPickupOrPlace(ctx, out, now, false);
        break;
      case 'turn_warning':
        this.synthTurnWarning(ctx, out, now);
        break;
      case 'chat_msg':
        this.synthChatMsg(ctx, out, now);
        break;
      case 'tavla_move':
        this.synthTavlaMove(ctx, out, now);
        break;
      case 'radio_click':
        this.synthRadioClick(ctx, out, now);
        break;
      case 'radio_static':
        this.synthRadioStatic(ctx, out, now);
        break;
      case 'door_bell':
        this.synthDoorBell(ctx, out, now);
        break;
      case 'light_switch':
        this.synthLightSwitch(ctx, out, now);
        break;
      case 'tv_slap':
        this.synthTvSlap(ctx, out, now);
        break;
      case 'tespih_click':
        this.synthTespihClick(ctx, out, now);
        break;
      case 'firewood_toss':
        this.synthFirewoodToss(ctx, out, now);
        break;
      case 'chestnut_eat':
        this.synthChestnutEat(ctx, out, now);
        break;
    }
  }

  private playAmbientEvent(
    id: 'glass_clink' | 'tile_clack',
    pos: readonly [number, number, number],
    volume: number
  ): void {
    this.play(id, pos, volume);
  }

  private playChatterMurmurBurst(pos: readonly [number, number, number]): void {
    const ctx = this.ctx;
    if (!ctx || !this.pinkNoiseBuffer || !this.masterGain) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuffer;

    // İnsan sesi formanti benzeri yumuşak kahvehane uğultusu
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(280 + Math.random() * 240, now);
    bp.frequency.linearRampToValueAtTime(340 + Math.random() * 260, now + 0.55);
    bp.Q.value = 3.6;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.075, now + 0.14);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);

    const panner = this.createPanner(ctx, pos);
    src.connect(bp);
    bp.connect(env);
    env.connect(panner);
    panner.connect(this.ambientGain ?? this.masterGain);
    src.onended = () => {
      src.disconnect();
      bp.disconnect();
      env.disconnect();
      panner.disconnect();
    };
    src.start(now, Math.random() * 1.5, 0.75);
  }

  private async preloadAsset(id: SoundAssetId, url: string): Promise<void> {
    if (!this.ctx || this.failedUrls.has(url) || this.loadingUrls.has(url)) return;
    this.loadingUrls.add(url);
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const arr = await res.arrayBuffer();
      const decoded = await this.ctx.decodeAudioData(arr);
      this.decodedBuffers.set(id, decoded);
    } catch {
      this.failedUrls.add(url);
    } finally {
      this.loadingUrls.delete(url);
    }
  }

  private playAudioBuffer(
    ctx: AudioContext,
    buffer: AudioBuffer,
    worldPosition: readonly [number, number, number] | undefined,
    volume: number
  ): void {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const out = this.createOutputNode(ctx, worldPosition, volume);
    src.connect(out);
    src.onended = () => {
      src.disconnect();
      out.disconnect();
    };
    src.start();
  }

  private createPanner(ctx: AudioContext, pos: readonly [number, number, number]): PannerNode {
    const panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 1.25;
    panner.maxDistance = 14;
    panner.rolloffFactor = 1.45;
    this.setPannerPosition(panner, pos, ctx.currentTime);
    return panner;
  }

  private setPannerPosition(
    panner: PannerNode,
    pos: readonly [number, number, number],
    now: number
  ): void {
    if ('positionX' in panner && panner.positionX) {
      panner.positionX.setTargetAtTime(pos[0], now, 0.02);
      panner.positionY.setTargetAtTime(pos[1], now, 0.02);
      panner.positionZ.setTargetAtTime(pos[2], now, 0.02);
    } else if (typeof panner.setPosition === 'function') {
      panner.setPosition(pos[0], pos[1], pos[2]);
    }
  }

  private createOutputNode(
    ctx: AudioContext,
    worldPosition: readonly [number, number, number] | undefined,
    volume: number
  ): GainNode {
    const gain = ctx.createGain();
    gain.gain.value = volume;

    if (worldPosition && this.masterGain) {
      const panner = this.createPanner(ctx, worldPosition);
      gain.connect(panner);
      panner.connect(this.masterGain);
    } else if (this.masterGain) {
      gain.connect(this.masterGain);
    }
    return gain;
  }

  private createWhiteNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * durationSec);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  private createPinkNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const len = Math.floor(ctx.sampleRate * durationSec);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < len; i += 1) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
    return buf;
  }

  // --- SÜREKLİ ORTAM DÖNGÜLERİ ---

  private createStoveCrackleLoop(
    ctx: AudioContext,
    pos: readonly [number, number, number]
  ): LoopingSourceHandle {
    const src = ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuffer!;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 340;
    filter.Q.value = 0.7;

    const gain = ctx.createGain();
    gain.gain.value = 0.2;

    const panner = this.createPanner(ctx, pos);
    panner.refDistance = 1.3;
    panner.maxDistance = 11;
    panner.rolloffFactor = 1.65;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(panner);
    panner.connect(this.ambientGain ?? this.masterGain!);
    src.start();

    return {
      gain,
      panner,
      stop: () => {
        try {
          src.stop();
        } catch {
          // ignore
        }
        src.disconnect();
        filter.disconnect();
        gain.disconnect();
        panner.disconnect();
      },
    };
  }

  private playStoveCracklePop(pos: readonly [number, number, number]): void {
    const ctx = this.ctx;
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1800 + Math.random() * 2400;
    filter.Q.value = 3.2;

    const env = ctx.createGain();
    const peak = 0.06 + Math.random() * 0.09;
    env.gain.setValueAtTime(0.0001, now);
    env.gain.exponentialRampToValueAtTime(peak, now + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.03 + Math.random() * 0.03);

    const panner = this.createPanner(ctx, pos);
    panner.refDistance = 1.1;
    panner.maxDistance = 9;
    panner.rolloffFactor = 1.7;

    src.connect(filter);
    filter.connect(env);
    env.connect(panner);
    panner.connect(this.ambientGain ?? this.masterGain!);
    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      env.disconnect();
      panner.disconnect();
    };

    src.start(now, Math.random() * 1.4, 0.07);
  }

  private createTeapotBoilLoop(
    ctx: AudioContext,
    pos: readonly [number, number, number]
  ): LoopingSourceHandle {
    const src = ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuffer!;
    src.loop = true;

    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 980;
    band.Q.value = 2.4;

    // Hafif fokurdama LFO modülasyonu
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 6.5;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 260;
    lfo.connect(lfoGain);
    lfoGain.connect(band.frequency);

    const gain = ctx.createGain();
    gain.gain.value = 0.0001;

    const panner = this.createPanner(ctx, pos);
    panner.refDistance = 0.9;
    panner.maxDistance = 8.5;
    panner.rolloffFactor = 1.7;

    src.connect(band);
    band.connect(gain);
    gain.connect(panner);
    panner.connect(this.ambientGain ?? this.masterGain!);

    src.start();
    lfo.start();

    return {
      gain,
      panner,
      stop: () => {
        try {
          src.stop();
          lfo.stop();
        } catch {
          // ignore
        }
        src.disconnect();
        lfo.disconnect();
        lfoGain.disconnect();
        band.disconnect();
        gain.disconnect();
        panner.disconnect();
      },
    };
  }

  private createCafeAmbienceLoop(ctx: AudioContext): LoopingSourceHandle {
    const src = ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuffer!;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 380;
    filter.Q.value = 0.65;

    // Hafif nefes alan kahvehane uğultusu modülasyonu
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.22;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 110;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);

    const gain = ctx.createGain();
    gain.gain.value = 0.068;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ambientGain ?? this.masterGain!);
    src.start();
    lfo.start();

    return {
      gain,
      panner: null,
      stop: () => {
        try {
          src.stop();
          lfo.stop();
        } catch {
          // ignore
        }
        src.disconnect();
        lfo.disconnect();
        lfoGain.disconnect();
        filter.disconnect();
        gain.disconnect();
      },
    };
  }

  private createCeilingFanLoop(
    ctx: AudioContext,
    pos: readonly [number, number, number]
  ): LoopingSourceHandle {
    const src = ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuffer!;
    src.loop = true;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 210;
    lp.Q.value = 0.8;

    const gain = ctx.createGain();
    gain.gain.value = 0.0001;

    const panner = this.createPanner(ctx, pos);
    panner.refDistance = 2.2;
    panner.maxDistance = 12;
    panner.rolloffFactor = 1.25;

    src.connect(lp);
    lp.connect(gain);
    gain.connect(panner);
    panner.connect(this.ambientGain ?? this.masterGain!);
    src.start();

    return {
      gain,
      panner,
      stop: () => {
        try {
          src.stop();
        } catch {
          // ignore
        }
        src.disconnect();
        lp.disconnect();
        gain.disconnect();
        panner.disconnect();
      },
    };
  }

  // --- PROSEDÜREL TEK SEFERLİK SES SENTEZLEYİCİLERİ ---

  private synthTileClack(ctx: AudioContext, out: GainNode, now: number): void {
    // Sert bakalit/akrilik okey taşı tıkırtısı
    const osc1 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(1650 + Math.random() * 220, now);
    osc1.frequency.exponentialRampToValueAtTime(540, now + 0.038);

    const g1 = ctx.createGain();
    g1.gain.setValueAtTime(0.32, now);
    g1.gain.exponentialRampToValueAtTime(0.001, now + 0.045);

    osc1.connect(g1);
    g1.connect(out);
    osc1.start(now);
    osc1.stop(now + 0.05);

    if (this.noiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 2700;
      bp.Q.value = 2.0;

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.24, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.025);

      n.connect(bp);
      bp.connect(ng);
      ng.connect(out);
      n.start(now, Math.random(), 0.03);
    }
  }

  private synthDiceRoll(ctx: AudioContext, out: GainNode, now: number): void {
    const offsets = [0, 0.11, 0.21, 0.34, 0.48];
    offsets.forEach((off, idx) => {
      const t = now + off;
      const amp = Math.max(0.08, 0.28 - idx * 0.045);
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1100 + Math.random() * 500, t);
      osc.frequency.exponentialRampToValueAtTime(340, t + 0.035);

      const g = ctx.createGain();
      g.gain.setValueAtTime(amp, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.042);

      osc.connect(g);
      g.connect(out);
      osc.start(t);
      osc.stop(t + 0.05);
    });
  }

  private synthChairScrape(ctx: AudioContext, out: GainNode, now: number): void {
    if (!this.pinkNoiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(220, now);
    bp.frequency.exponentialRampToValueAtTime(125, now + 0.26);
    bp.Q.value = 3.5;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.26, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

    src.connect(bp);
    bp.connect(g);
    g.connect(out);
    src.start(now, Math.random(), 0.3);
  }

  private synthFootstep(ctx: AudioContext, out: GainNode, now: number): void {
    this.footstepToggle = !this.footstepToggle;
    const baseFreq = this.footstepToggle ? 96 : 84;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.075);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

    osc.connect(g);
    g.connect(out);
    osc.start(now);
    osc.stop(now + 0.09);

    if (this.noiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 650;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.06, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.045);

      n.connect(lp);
      lp.connect(ng);
      ng.connect(out);
      n.start(now, Math.random(), 0.05);
    }
  }

  private synthDoorCreak(ctx: AudioContext, out: GainNode, now: number): void {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(290, now);
    osc.frequency.linearRampToValueAtTime(445, now + 0.16);
    osc.frequency.linearRampToValueAtTime(360, now + 0.36);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 620;
    bp.Q.value = 4.5;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.12, now + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.39);

    osc.connect(bp);
    bp.connect(g);
    g.connect(out);
    osc.start(now);
    osc.stop(now + 0.42);
  }

  private synthTeaPour(ctx: AudioContext, out: GainNode, now: number): void {
    if (!this.noiseBuffer) return;
    const duration = 1.2;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    // İnce belli bardak dolarken rezonans frekansı doğal olarak yükselir
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(540, now);
    bp.frequency.exponentialRampToValueAtTime(1680, now + duration);
    bp.Q.value = 4.2;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.24, now + 0.1);
    g.gain.setValueAtTime(0.22, now + duration - 0.18);
    g.gain.exponentialRampToValueAtTime(0.001, now + duration);

    src.connect(bp);
    bp.connect(g);
    g.connect(out);
    src.start(now);
    src.stop(now + duration + 0.04);

    // Doldurma sonunda hafif kaşık/bardak şıkırtısı
    this.synthGlassClink(ctx, out, now + duration - 0.1);
  }

  private synthTeaSip(ctx: AudioContext, out: GainNode, now: number): void {
    if (!this.pinkNoiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(680, now);
    bp.frequency.exponentialRampToValueAtTime(1450, now + 0.18);
    bp.frequency.exponentialRampToValueAtTime(720, now + 0.32);
    bp.Q.value = 3.0;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.22, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);

    src.connect(bp);
    bp.connect(g);
    g.connect(out);
    src.start(now, Math.random(), 0.36);
  }

  private synthGlassClink(ctx: AudioContext, out: GainNode, now: number): void {
    const freqs = [2920, 4410];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f + (Math.random() - 0.5) * 60, now);

      const g = ctx.createGain();
      g.gain.setValueAtTime(idx === 0 ? 0.15 : 0.09, now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + (idx === 0 ? 0.22 : 0.14));

      osc.connect(g);
      g.connect(out);
      osc.start(now);
      osc.stop(now + 0.24);
    });
  }

  private synthSlap(ctx: AudioContext, out: GainNode, now: number): void {
    // Tok darbe gövdesi
    const thump = ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(185, now);
    thump.frequency.exponentialRampToValueAtTime(52, now + 0.11);

    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.55, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

    thump.connect(tg);
    tg.connect(out);
    thump.start(now);
    thump.stop(now + 0.14);

    // Keskin şaplak patlaması
    if (this.noiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2100, now);
      bp.frequency.exponentialRampToValueAtTime(880, now + 0.12);
      bp.Q.value = 1.1;

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.68, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

      n.connect(bp);
      bp.connect(ng);
      ng.connect(out);
      n.start(now, Math.random() * 0.8, 0.16);
    }
  }

  private synthEmotePop(ctx: AudioContext, out: GainNode, now: number): void {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(790, now + 0.095);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.14, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

    osc.connect(g);
    g.connect(out);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  private synthPickupOrPlace(
    ctx: AudioContext,
    out: GainNode,
    now: number,
    isPickup: boolean
  ): void {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isPickup ? 240 : 340, now);
    osc.frequency.exponentialRampToValueAtTime(isPickup ? 390 : 190, now + 0.065);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

    osc.connect(g);
    g.connect(out);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  private synthTurnWarning(ctx: AudioContext, out: GainNode, now: number): void {
    // Dikkat çekici sıcak kahvehane zili / çift uyarı tonu
    const notes = [880, 1174.66];
    notes.forEach((freq, idx) => {
      const start = now + idx * 0.14;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.28, start + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.34);

      osc.connect(g);
      g.connect(out);
      osc.start(start);
      osc.stop(start + 0.36);
    });
  }

  private synthChatMsg(ctx: AudioContext, out: GainNode, now: number): void {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.06);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    osc.connect(g);
    g.connect(out);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  private synthTavlaMove(ctx: AudioContext, out: GainNode, now: number): void {
    // Ahşap tavla pulunun tahtaya oturma sesi
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(480, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.045);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

    osc.connect(g);
    g.connect(out);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  private synthRadioClick(ctx: AudioContext, out: GainNode, now: number): void {
    // Bakelit mekanik açma/kapama düğmesi çıt sesi
    const thump = ctx.createOscillator();
    thump.type = 'square';
    thump.frequency.setValueAtTime(1150, now);
    thump.frequency.exponentialRampToValueAtTime(240, now + 0.025);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.032);

    thump.connect(g);
    g.connect(out);
    thump.start(now);
    thump.stop(now + 0.04);

    if (this.noiseBuffer) {
      const click = ctx.createBufferSource();
      click.buffer = this.noiseBuffer;

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 1800;

      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.32, now);
      cg.gain.exponentialRampToValueAtTime(0.001, now + 0.02);

      click.connect(hp);
      hp.connect(cg);
      cg.connect(out);
      click.start(now, Math.random() * 0.5, 0.025);
    }
  }

  private synthRadioStatic(ctx: AudioContext, out: GainNode, now: number): void {
    // Analog radyo frekans arama cızırtısı ve ince tarama düdüğü
    if (this.noiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1400, now);
      bp.frequency.exponentialRampToValueAtTime(3400, now + 0.16);
      bp.frequency.exponentialRampToValueAtTime(1100, now + 0.4);
      bp.Q.value = 1.8;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.32, now + 0.04);
      g.gain.linearRampToValueAtTime(0.24, now + 0.24);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.44);

      n.connect(bp);
      bp.connect(g);
      g.connect(out);
      n.start(now, Math.random() * 0.6, 0.46);
    }

    const sweep = ctx.createOscillator();
    sweep.type = 'sine';
    sweep.frequency.setValueAtTime(920, now + 0.03);
    sweep.frequency.exponentialRampToValueAtTime(1950, now + 0.22);
    sweep.frequency.exponentialRampToValueAtTime(760, now + 0.36);

    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.001, now);
    sg.gain.linearRampToValueAtTime(0.08, now + 0.08);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

    sweep.connect(sg);
    sg.connect(out);
    sweep.start(now + 0.02);
    sweep.stop(now + 0.4);
  }

  private synthDoorBell(ctx: AudioContext, out: GainNode, now: number): void {
    // Giriş kapısı pirinç çıngırağı (tatlı çift zil tınısı)
    const hits = [0, 0.14];
    hits.forEach((offset, hIdx) => {
      const t0 = now + offset;
      const partials = [2120, 3190, 4280];
      partials.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq + hIdx * 95, t0);

        const g = ctx.createGain();
        const peak = idx === 0 ? 0.22 : idx === 1 ? 0.13 : 0.07;
        g.gain.setValueAtTime(0.001, t0);
        g.gain.linearRampToValueAtTime(peak, t0 + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.48);

        osc.connect(g);
        g.connect(out);
        osc.start(t0);
        osc.stop(t0 + 0.5);
      });
    });
  }

  private synthLightSwitch(ctx: AudioContext, out: GainNode, now: number): void {
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1450, now);
    osc.frequency.exponentialRampToValueAtTime(340, now + 0.018);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.024);

    osc.connect(g);
    g.connect(out);
    osc.start(now);
    osc.stop(now + 0.03);
  }

  private synthTvSlap(ctx: AudioContext, out: GainNode, now: number): void {
    // Eski tüplü TV kasasına tok el vurma + kısa cızırtı
    const body = ctx.createOscillator();
    body.type = 'triangle';
    body.frequency.setValueAtTime(145, now);
    body.frequency.exponentialRampToValueAtTime(58, now + 0.12);

    const bg = ctx.createGain();
    bg.gain.setValueAtTime(0.55, now);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    body.connect(bg);
    bg.connect(out);
    body.start(now);
    body.stop(now + 0.15);

    if (this.noiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1950;
      bp.Q.value = 1.5;

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.24, now + 0.01);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

      n.connect(bp);
      bp.connect(ng);
      ng.connect(out);
      n.start(now, Math.random() * 0.5, 0.2);
    }
  }

  private synthTespihClick(ctx: AudioContext, out: GainNode, now: number): void {
    // Kehribar tespih boncuğu çift tıkırtısı
    [0, 0.036].forEach((offset, idx) => {
      const t0 = now + offset;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(idx === 0 ? 1850 : 2150, t0);
      osc.frequency.exponentialRampToValueAtTime(760, t0 + 0.022);

      const g = ctx.createGain();
      g.gain.setValueAtTime(idx === 0 ? 0.26 : 0.2, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.028);

      osc.connect(g);
      g.connect(out);
      osc.start(t0);
      osc.stop(t0 + 0.035);
    });
  }

  private synthFirewoodToss(ctx: AudioContext, out: GainNode, now: number): void {
    // Sobaya odun kütüğü atma tok darbesi + kor harlama sesi
    const thud = ctx.createOscillator();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(128, now);
    thud.frequency.exponentialRampToValueAtTime(46, now + 0.14);

    const tg = ctx.createGain();
    tg.gain.setValueAtTime(0.45, now);
    tg.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    thud.connect(tg);
    tg.connect(out);
    thud.start(now);
    thud.stop(now + 0.18);

    if (this.pinkNoiseBuffer) {
      const whoosh = ctx.createBufferSource();
      whoosh.buffer = this.pinkNoiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(420, now + 0.05);
      bp.frequency.exponentialRampToValueAtTime(1250, now + 0.35);

      const wg = ctx.createGain();
      wg.gain.setValueAtTime(0.001, now);
      wg.gain.linearRampToValueAtTime(0.28, now + 0.12);
      wg.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

      whoosh.connect(bp);
      bp.connect(wg);
      wg.connect(out);
      whoosh.start(now, Math.random() * 0.4, 0.48);
    }
  }

  private synthChestnutEat(ctx: AudioContext, out: GainNode, now: number): void {
    if (this.noiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1400;
      bp.Q.value = 2.0;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.2, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

      n.connect(bp);
      bp.connect(g);
      g.connect(out);
      n.start(now, Math.random() * 0.5, 0.1);
    }
  }
}

export const soundManager = new CafeSoundManager();
