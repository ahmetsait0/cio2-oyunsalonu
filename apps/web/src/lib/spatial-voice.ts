import * as THREE from 'three';
import type { RemotePlayerInfo, RtcIceCandidatePayload } from '@kafe101/shared';
import type { TypedKafeSocket } from './socket-client';
import { remoteWorldPositions } from '@/stores/use-transient-store';
import { useVoiceStore } from '@/stores/use-voice-store';

interface PeerAudioEntry {
  playerId: string;
  pc: RTCPeerConnection;
  makingOffer: boolean;
  ignoreOffer: boolean;
  remoteDescriptionSet: boolean;
  pendingIce: RtcIceCandidatePayload[];
  stream: MediaStream | null;
  sourceNode: MediaStreamAudioSourceNode | null;
  panner: PannerNode | null;
  gainNode: GainNode | null;
  hiddenAudio: HTMLAudioElement | null;
  senderAttached: boolean;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

const TEMP_FORWARD = new THREE.Vector3();
const TEMP_UP = new THREE.Vector3();

class SpatialVoiceManager {
  private socket: TypedKafeSocket | null = null;
  private localPlayerId: string | null = null;
  private peers = new Map<string, PeerAudioEntry>();

  private audioCtx: AudioContext | null = null;
  private localStream: MediaStream | null = null;
  private pendingStreamPromise: Promise<MediaStream | null> | null = null;
  private sessionGeneration = 0;
  private analyser: AnalyserNode | null = null;
  private analyserData: Uint8Array<ArrayBuffer> | null = null;
  private vadTimer: ReturnType<typeof setInterval> | null = null;
  private lastEmittedSpeaking = false;
  private lastEmittedMuted = true;
  private voiceVolume = 1.0;
  private listenersBoundSocket: TypedKafeSocket | null = null;

  public setVoiceVolume(volume: number): void {
    this.voiceVolume = Math.max(0, Math.min(1, volume));
    const ctx = this.audioCtx;
    for (const entry of this.peers.values()) {
      if (entry.gainNode) {
        if (ctx) {
          entry.gainNode.gain.setTargetAtTime(this.voiceVolume, ctx.currentTime, 0.04);
        } else {
          entry.gainNode.gain.value = this.voiceVolume;
        }
      }
    }
  }

  public bindSocket(socket: TypedKafeSocket, localPlayerId: string): void {
    this.localPlayerId = localPlayerId;
    if (this.listenersBoundSocket === socket) {
      return;
    }

    if (this.listenersBoundSocket) {
      this.listenersBoundSocket.off('rtc:offer', this.onOffer);
      this.listenersBoundSocket.off('rtc:answer', this.onAnswer);
      this.listenersBoundSocket.off('rtc:ice', this.onIce);
    }

    this.socket = socket;
    this.listenersBoundSocket = socket;
    socket.on('rtc:offer', this.onOffer);
    socket.on('rtc:answer', this.onAnswer);
    socket.on('rtc:ice', this.onIce);
  }

  public syncPeers(players: RemotePlayerInfo[], localPlayerId: string | null): void {
    this.localPlayerId = localPlayerId;
    if (!localPlayerId || !this.socket) return;

    const connectedRemoteIds = new Set<string>();
    for (const p of players) {
      if (p.playerId !== localPlayerId && p.connected && !p.isBot) {
        connectedRemoteIds.add(p.playerId);
      }
    }

    // Odadan ayrılan veya bağlantısı kesilen akranları temizle
    for (const [peerId] of this.peers) {
      if (!connectedRemoteIds.has(peerId)) {
        this.destroyPeer(peerId);
      }
    }

    // Yeni bağlanan akranlar için Mesh PeerConnection aç
    for (const peerId of connectedRemoteIds) {
      if (!this.peers.has(peerId)) {
        this.createPeer(peerId);
      }
    }
  }

  public async toggleMic(): Promise<void> {
    const store = useVoiceStore.getState();
    const nextEnabled = !store.micEnabled;
    store.setMicEnabled(nextEnabled);

    if (nextEnabled) {
      await this.ensureLocalAudioStream();
    }
    this.applyTrackTransmissionState();
  }

  public async setPushToTalk(active: boolean): Promise<void> {
    const store = useVoiceStore.getState();
    if (store.pttActive === active) return;
    store.setPttActive(active);

    if (active) {
      await this.ensureLocalAudioStream();
    }
    this.applyTrackTransmissionState();
  }

  public ensureAudioContextResumed(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.audioCtx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      this.audioCtx = new Ctx();
    }
    if (this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  public updateSpatialPositions(camera: THREE.Camera): void {
    const ctx = this.audioCtx;
    if (!ctx || this.peers.size === 0) return;

    const listener = ctx.listener;
    const now = ctx.currentTime;
    camera.getWorldDirection(TEMP_FORWARD);
    TEMP_UP.copy(camera.up).applyQuaternion(camera.quaternion).normalize();

    if ('positionX' in listener && listener.positionX) {
      listener.positionX.setValueAtTime(camera.position.x, now);
      listener.positionY.setValueAtTime(camera.position.y, now);
      listener.positionZ.setValueAtTime(camera.position.z, now);
      listener.forwardX.setValueAtTime(TEMP_FORWARD.x, now);
      listener.forwardY.setValueAtTime(TEMP_FORWARD.y, now);
      listener.forwardZ.setValueAtTime(TEMP_FORWARD.z, now);
      listener.upX.setValueAtTime(TEMP_UP.x, now);
      listener.upY.setValueAtTime(TEMP_UP.y, now);
      listener.upZ.setValueAtTime(TEMP_UP.z, now);
    } else if (typeof listener.setPosition === 'function') {
      listener.setPosition(camera.position.x, camera.position.y, camera.position.z);
      listener.setOrientation(
        TEMP_FORWARD.x,
        TEMP_FORWARD.y,
        TEMP_FORWARD.z,
        TEMP_UP.x,
        TEMP_UP.y,
        TEMP_UP.z
      );
    }

    for (const [peerId, entry] of this.peers) {
      if (!entry.panner) continue;
      const worldPos = remoteWorldPositions.get(peerId);
      if (!worldPos) continue;
      const px = worldPos[0];
      const py = worldPos[1] + 1.55; // Ağız / baş yüksekliği
      const pz = worldPos[2];

      if ('positionX' in entry.panner && entry.panner.positionX) {
        entry.panner.positionX.setValueAtTime(px, now);
        entry.panner.positionY.setValueAtTime(py, now);
        entry.panner.positionZ.setValueAtTime(pz, now);
      } else if (typeof entry.panner.setPosition === 'function') {
        entry.panner.setPosition(px, py, pz);
      }
    }
  }

  public teardown(): void {
    this.sessionGeneration += 1;
    this.pendingStreamPromise = null;
    if (this.vadTimer) {
      clearInterval(this.vadTimer);
      this.vadTimer = null;
    }
    for (const [peerId] of this.peers) {
      this.destroyPeer(peerId);
    }
    this.peers.clear();

    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        track.stop();
      }
      this.localStream = null;
    }

    this.analyser = null;
    this.analyserData = null;

    if (this.listenersBoundSocket) {
      this.listenersBoundSocket.off('rtc:offer', this.onOffer);
      this.listenersBoundSocket.off('rtc:answer', this.onAnswer);
      this.listenersBoundSocket.off('rtc:ice', this.onIce);
      this.listenersBoundSocket = null;
    }
    this.socket = null;
    this.localPlayerId = null;
    this.lastEmittedSpeaking = false;
    this.lastEmittedMuted = true;
    useVoiceStore.getState().resetVoiceState();
  }

  private async ensureLocalAudioStream(): Promise<MediaStream | null> {
    if (this.localStream) return this.localStream;
    if (this.pendingStreamPromise) return this.pendingStreamPromise;

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      useVoiceStore.getState().setMicPermission('unavailable');
      useVoiceStore.getState().setMicEnabled(false);
      useVoiceStore.getState().setPttActive(false);
      return null;
    }

    const gen = this.sessionGeneration;
    this.pendingStreamPromise = (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        });

        // İzin beklenirken odadan çıkıldıysa (teardown) mikrofonu hemen kapat
        if (gen !== this.sessionGeneration) {
          for (const track of stream.getTracks()) {
            track.stop();
          }
          return null;
        }

        this.localStream = stream;
        useVoiceStore.getState().setMicPermission('granted');
        this.setupLocalVad(stream);

        for (const entry of this.peers.values()) {
          this.attachLocalTracksToPeer(entry);
        }

        return stream;
      } catch {
        if (gen === this.sessionGeneration) {
          useVoiceStore.getState().setMicPermission('denied');
          useVoiceStore.getState().setMicEnabled(false);
          useVoiceStore.getState().setPttActive(false);
        }
        return null;
      } finally {
        this.pendingStreamPromise = null;
      }
    })();

    return this.pendingStreamPromise;
  }

  private setupLocalVad(stream: MediaStream): void {
    const ctx = this.ensureAudioContextResumed();
    if (!ctx) return;

    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    source.connect(analyser);

    this.analyser = analyser;
    this.analyserData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));

    if (this.vadTimer) clearInterval(this.vadTimer);
    this.vadTimer = setInterval(() => {
      this.sampleLocalSpeaking();
    }, 80);
  }

  private sampleLocalSpeaking(): void {
    const store = useVoiceStore.getState();
    const isTransmitting = store.micEnabled || store.pttActive;

    if (!isTransmitting || !this.analyser || !this.analyserData) {
      if (store.isSpeaking) store.setIsSpeaking(false);
      this.emitVoiceStateIfChanged(false, true);
      return;
    }

    this.analyser.getByteTimeDomainData(this.analyserData);
    let sumSq = 0;
    for (let i = 0; i < this.analyserData.length; i += 1) {
      const norm = (this.analyserData[i]! - 128) / 128;
      sumSq += norm * norm;
    }
    const rms = Math.sqrt(sumSq / this.analyserData.length);
    const speaking = rms > 0.025;

    if (store.isSpeaking !== speaking) {
      store.setIsSpeaking(speaking);
    }
    this.emitVoiceStateIfChanged(speaking, false);
  }

  private applyTrackTransmissionState(): void {
    const store = useVoiceStore.getState();
    const transmitting = store.micEnabled || store.pttActive;
    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        track.enabled = transmitting;
      }
    }
    if (!transmitting && store.isSpeaking) {
      store.setIsSpeaking(false);
    }
    this.emitVoiceStateIfChanged(transmitting ? store.isSpeaking : false, !transmitting);
  }

  private emitVoiceStateIfChanged(speaking: boolean, muted: boolean): void {
    if (this.lastEmittedSpeaking === speaking && this.lastEmittedMuted === muted) return;
    this.lastEmittedSpeaking = speaking;
    this.lastEmittedMuted = muted;
    this.socket?.emit('rtc:voice_state', { speaking, muted });
  }

  private createPeer(peerId: string): PeerAudioEntry {
    const pc = new RTCPeerConnection(RTC_CONFIG);
    const entry: PeerAudioEntry = {
      playerId: peerId,
      pc,
      makingOffer: false,
      ignoreOffer: false,
      remoteDescriptionSet: false,
      pendingIce: [],
      stream: null,
      sourceNode: null,
      panner: null,
      gainNode: null,
      hiddenAudio: null,
      senderAttached: false,
    };
    this.peers.set(peerId, entry);

    pc.onicecandidate = (ev) => {
      if (!ev.candidate || !this.socket) return;
      this.socket.emit('rtc:ice', {
        toPlayerId: peerId,
        candidate: {
          candidate: ev.candidate.candidate,
          sdpMid: ev.candidate.sdpMid,
          sdpMLineIndex: ev.candidate.sdpMLineIndex,
          usernameFragment: ev.candidate.usernameFragment,
        },
      });
    };

    pc.ontrack = (ev) => {
      const stream = ev.streams[0] ?? new MediaStream([ev.track]);
      this.attachRemoteSpatialAudio(entry, stream);
    };

    pc.onnegotiationneeded = () => {
      if ((this.localPlayerId ?? '') > peerId || entry.remoteDescriptionSet) {
        void this.negotiateOffer(entry);
      }
    };

    // Yalnızca yüksek playerId'li eş başlangıç transceiver + offer açar (glare ve çift offer önlenir)
    if (this.localStream) {
      this.attachLocalTracksToPeer(entry);
    } else if (this.localPlayerId && this.localPlayerId > peerId) {
      pc.addTransceiver('audio', { direction: 'sendrecv' });
    }

    return entry;
  }

  private attachLocalTracksToPeer(entry: PeerAudioEntry): void {
    if (!this.localStream || entry.senderAttached) return;
    const audioTracks = this.localStream.getAudioTracks();
    if (audioTracks.length === 0) return;

    const transceiver = entry.pc.getTransceivers()[0];
    if (transceiver?.sender) {
      void transceiver.sender.replaceTrack(audioTracks[0]!);
      entry.senderAttached = true;
    } else {
      for (const track of audioTracks) {
        entry.pc.addTrack(track, this.localStream);
      }
      entry.senderAttached = true;
    }
  }

  private async negotiateOffer(entry: PeerAudioEntry): Promise<void> {
    if (!this.socket || entry.makingOffer || entry.pc.signalingState === 'closed') return;
    try {
      entry.makingOffer = true;
      await entry.pc.setLocalDescription();
      const desc = entry.pc.localDescription;
      if (desc) {
        this.socket.emit('rtc:offer', {
          toPlayerId: entry.playerId,
          sdp: { type: desc.type, sdp: desc.sdp },
        });
      }
    } catch {
      // Glare durumunda polite peer rollback ile çözer
    } finally {
      entry.makingOffer = false;
    }
  }

  private attachRemoteSpatialAudio(entry: PeerAudioEntry, stream: MediaStream): void {
    if (entry.stream === stream) return;
    entry.stream = stream;

    // Chromium'un uzak WebRTC stream'ini Web Audio grafiğine sürekli pompalaması için
    // gizli muted <audio> oynatıcısı şarttır (sesi PannerNode çıkaracağı için audio.muted = true kalır).
    if (typeof document !== 'undefined' && !entry.hiddenAudio) {
      const audio = document.createElement('audio');
      audio.srcObject = stream;
      audio.muted = true;
      audio.autoplay = true;
      audio.setAttribute('playsinline', 'true');
      void audio.play().catch(() => {});
      entry.hiddenAudio = audio;
    }

    const ctx = this.ensureAudioContextResumed();
    if (!ctx) return;

    try {
      entry.sourceNode?.disconnect();
      entry.panner?.disconnect();
      entry.gainNode?.disconnect();

      const sourceNode = ctx.createMediaStreamSource(stream);
      const panner = ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 1.4;
      panner.maxDistance = 18;
      panner.rolloffFactor = 1.6;
      panner.coneInnerAngle = 360;
      panner.coneOuterAngle = 360;

      const gainNode = ctx.createGain();
      gainNode.gain.value = this.voiceVolume;

      sourceNode.connect(panner);
      panner.connect(gainNode);
      gainNode.connect(ctx.destination);

      entry.sourceNode = sourceNode;
      entry.panner = panner;
      entry.gainNode = gainNode;
    } catch {
      // Web Audio kısıtlamaları altında sessiz fallback
    }
  }

  private destroyPeer(peerId: string): void {
    const entry = this.peers.get(peerId);
    if (!entry) return;
    this.peers.delete(peerId);

    try {
      entry.sourceNode?.disconnect();
      entry.panner?.disconnect();
      entry.gainNode?.disconnect();
    } catch {
      // ignore
    }

    if (entry.hiddenAudio) {
      entry.hiddenAudio.srcObject = null;
      entry.hiddenAudio = null;
    }

    entry.pc.close();
  }

  private readonly onOffer = async (payload: {
    fromPlayerId: string;
    sdp: { type: string; sdp?: string };
  }) => {
    const entry =
      this.peers.get(payload.fromPlayerId) ?? this.createPeer(payload.fromPlayerId);
    const polite = (this.localPlayerId ?? '') < payload.fromPlayerId;
    const offerCollision = entry.makingOffer || entry.pc.signalingState !== 'stable';
    entry.ignoreOffer = !polite && offerCollision;
    if (entry.ignoreOffer) return;

    try {
      await entry.pc.setRemoteDescription({
        type: payload.sdp.type as RTCSdpType,
        sdp: payload.sdp.sdp,
      });
      entry.remoteDescriptionSet = true;
      await this.flushPendingIce(entry);

      await entry.pc.setLocalDescription();
      const desc = entry.pc.localDescription;
      if (desc && this.socket) {
        this.socket.emit('rtc:answer', {
          toPlayerId: payload.fromPlayerId,
          sdp: { type: desc.type, sdp: desc.sdp },
        });
      }
    } catch {
      // ignore invalid remote offer
    }
  };

  private readonly onAnswer = async (payload: {
    fromPlayerId: string;
    sdp: { type: string; sdp?: string };
  }) => {
    const entry = this.peers.get(payload.fromPlayerId);
    if (!entry) return;
    try {
      await entry.pc.setRemoteDescription({
        type: payload.sdp.type as RTCSdpType,
        sdp: payload.sdp.sdp,
      });
      entry.remoteDescriptionSet = true;
      await this.flushPendingIce(entry);
    } catch {
      // ignore invalid remote answer
    }
  };

  private readonly onIce = async (payload: {
    fromPlayerId: string;
    candidate: RtcIceCandidatePayload;
  }) => {
    const entry = this.peers.get(payload.fromPlayerId);
    if (!entry || entry.ignoreOffer) return;
    if (!entry.remoteDescriptionSet) {
      entry.pendingIce.push(payload.candidate);
      return;
    }
    try {
      await entry.pc.addIceCandidate(payload.candidate);
    } catch {
      // ignore stale ICE candidates
    }
  };

  private async flushPendingIce(entry: PeerAudioEntry): Promise<void> {
    if (entry.pendingIce.length === 0) return;
    const items = entry.pendingIce.splice(0);
    for (const candidate of items) {
      try {
        await entry.pc.addIceCandidate(candidate);
      } catch {
        // ignore stale ICE candidates
      }
    }
  }
}

export const spatialVoiceManager = new SpatialVoiceManager();
