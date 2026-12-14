#!/usr/bin/env node
/**
 * KAFE 101 — Nostaljik Kahvehane Radyosu MP3 Tarayıcı (`npm run scan:radio`)
 *
 * `apps/web/public/audio/radio/` klasöründeki ses dosyalarını (.mp3, .wav, .ogg, .m4a)
 * tarar, sürelerini hesaplar ve hem `apps/web/public/audio/radio/tracks.json`
 * hem de `packages/shared/src/radio-tracks.ts` dosyalarını otomatik günceller.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const RADIO_DIR = path.join(ROOT_DIR, 'apps', 'web', 'public', 'audio', 'radio');
const TRACKS_JSON_PATH = path.join(RADIO_DIR, 'tracks.json');
const SHARED_MANIFEST_PATH = path.join(ROOT_DIR, 'packages', 'shared', 'src', 'radio-tracks.ts');

const SUPPORTED_EXTS = new Set(['.mp3', '.ogg', '.wav', '.m4a']);

// MPEG Bitrate Tabloları (kbps)
const BITRATE_V1_L1 = [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448, 0];
const BITRATE_V1_L2 = [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384, 0];
const BITRATE_V1_L3 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 0];
const BITRATE_V2_L1 = [0, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256, 0];
const BITRATE_V2_L23 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160, 0];

const SAMPLE_RATES = {
  // MPEG 1 (versionBits = 3)
  3: [44100, 48000, 32000, 0],
  // MPEG 2 (versionBits = 2)
  2: [22050, 24000, 16000, 0],
  // MPEG 2.5 (versionBits = 0)
  0: [11025, 12000, 8000, 0],
};

function getBitrateKbps(versionBits, layerBits, bitrateIdx) {
  if (bitrateIdx <= 0 || bitrateIdx >= 15) return 0;
  if (versionBits === 3) {
    if (layerBits === 3) return BITRATE_V1_L1[bitrateIdx] ?? 0;
    if (layerBits === 2) return BITRATE_V1_L2[bitrateIdx] ?? 0;
    if (layerBits === 1) return BITRATE_V1_L3[bitrateIdx] ?? 0;
  } else {
    if (layerBits === 3) return BITRATE_V2_L1[bitrateIdx] ?? 0;
    if (layerBits === 2 || layerBits === 1) return BITRATE_V2_L23[bitrateIdx] ?? 0;
  }
  return 0;
}

function getSamplesPerFrame(versionBits, layerBits) {
  if (layerBits === 3) return 384; // Layer I
  if (layerBits === 2) return 1152; // Layer II
  if (layerBits === 1) return versionBits === 3 ? 1152 : 576; // Layer III
  return 0;
}

/**
 * Harici bağımlılık olmadan MP3 çerçevelerini (ID3v2 + Xing/Info VBR veya CBR çerçeve toplamı) okuyarak
 * parça süresini saniye cinsinden hesaplar.
 */
function parseMp3DurationSec(buf) {
  if (!buf || buf.length < 16) return null;

  let offset = 0;
  // ID3v2 başlığını atla ("ID3")
  if (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33 && buf.length >= 10) {
    const id3Size =
      ((buf[6] & 0x7f) << 21) |
      ((buf[7] & 0x7f) << 14) |
      ((buf[8] & 0x7f) << 7) |
      (buf[9] & 0x7f);
    offset = 10 + id3Size;
    // Footer flag (bit 4)
    if ((buf[5] & 0x10) !== 0) offset += 10;
  }

  let totalSec = 0;
  let validFrames = 0;

  while (offset + 4 <= buf.length) {
    // Frame sync: 11 adet '1' bit
    if (buf[offset] !== 0xff || (buf[offset + 1] & 0xe0) !== 0xe0) {
      offset += 1;
      continue;
    }

    const b1 = buf[offset + 1];
    const b2 = buf[offset + 2];
    const b3 = buf[offset + 3];

    const versionBits = (b1 >> 3) & 0x03; // 0=2.5, 1=reserved, 2=2, 3=1
    const layerBits = (b1 >> 1) & 0x03; // 1=III, 2=II, 3=I
    const bitrateIdx = (b2 >> 4) & 0x0f;
    const sampleRateIdx = (b2 >> 2) & 0x03;
    const paddingBit = (b2 >> 1) & 0x01;
    const channelMode = (b3 >> 6) & 0x03;

    if (versionBits === 1 || layerBits === 0 || sampleRateIdx === 3) {
      offset += 1;
      continue;
    }

    const bitrateKbps = getBitrateKbps(versionBits, layerBits, bitrateIdx);
    const sampleRate = SAMPLE_RATES[versionBits]?.[sampleRateIdx] ?? 0;
    const samplesPerFrame = getSamplesPerFrame(versionBits, layerBits);

    if (bitrateKbps <= 0 || sampleRate <= 0 || samplesPerFrame <= 0) {
      offset += 1;
      continue;
    }

    let frameLength = 0;
    if (layerBits === 3) {
      // Layer I
      frameLength = Math.floor(((12 * bitrateKbps * 1000) / sampleRate + paddingBit) * 4);
    } else if (layerBits === 1 && versionBits !== 3) {
      // MPEG 2 / 2.5 Layer III
      frameLength = Math.floor((72 * bitrateKbps * 1000) / sampleRate + paddingBit);
    } else {
      // MPEG 1 Layer II/III veya MPEG 2 Layer II
      frameLength = Math.floor((144 * bitrateKbps * 1000) / sampleRate + paddingBit);
    }

    if (frameLength < 4 || offset + frameLength > buf.length) {
      break;
    }

    // İlk geçerli çerçevede Xing / Info VBR başlığı var mı kontrol et
    if (validFrames === 0 && layerBits === 1) {
      const sideInfoLen =
        versionBits === 3
          ? channelMode === 3
            ? 17
            : 32
          : channelMode === 3
            ? 9
            : 17;
      const xingOffset = offset + 4 + sideInfoLen;
      if (xingOffset + 12 <= offset + frameLength) {
        const tag = buf.toString('ascii', xingOffset, xingOffset + 4);
        if (tag === 'Xing' || tag === 'Info') {
          const flags = buf.readUInt32BE(xingOffset + 4);
          if ((flags & 0x01) !== 0) {
            const totalFrames = buf.readUInt32BE(xingOffset + 8);
            if (totalFrames > 0) {
              return Math.round(((totalFrames * samplesPerFrame) / sampleRate) * 10) / 10;
            }
          }
        }
      }
    }

    totalSec += samplesPerFrame / sampleRate;
    validFrames += 1;
    offset += frameLength;
  }

  if (validFrames > 0 && totalSec > 0.5) {
    return Math.round(totalSec * 10) / 10;
  }
  return null;
}

function parseWavDurationSec(buf) {
  if (!buf || buf.length < 44) return null;
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    return null;
  }
  let pos = 12;
  let byteRate = 0;
  let dataSize = 0;
  while (pos + 8 <= buf.length) {
    const chunkId = buf.toString('ascii', pos, pos + 4);
    const chunkSize = buf.readUInt32LE(pos + 4);
    if (chunkId === 'fmt ' && pos + 8 + 12 <= buf.length) {
      byteRate = buf.readUInt32LE(pos + 8 + 8);
    } else if (chunkId === 'data') {
      dataSize = chunkSize;
    }
    pos += 8 + chunkSize + (chunkSize % 2);
  }
  if (byteRate > 0 && dataSize > 0) {
    return Math.round((dataSize / byteRate) * 10) / 10;
  }
  return null;
}

function detectDurationSec(filePath, ext) {
  try {
    const buf = fs.readFileSync(filePath);
    if (ext === '.mp3') {
      return parseMp3DurationSec(buf) ?? 180;
    }
    if (ext === '.wav') {
      return parseWavDurationSec(buf) ?? 180;
    }
    return 180;
  } catch {
    return 180;
  }
}

function formatTrackTitle(filename) {
  const base = path.basename(filename, path.extname(filename));
  const cleaned = base
    .replace(/\s*\[[A-Za-z0-9_-]{11}\]\s*$/, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s+-\s+/g, ' — ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return cleaned || base;
}

function createSlugId(filename, usedIds) {
  const base = path.basename(filename, path.extname(filename)).toLocaleLowerCase('tr-TR');
  const ascii = base
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const rootSlug = ascii || 'parca';
  let candidate = rootSlug;
  let counter = 2;
  while (usedIds.has(candidate)) {
    candidate = `${rootSlug}_${counter}`;
    counter += 1;
  }
  usedIds.add(candidate);
  return candidate;
}

function main() {
  fs.mkdirSync(RADIO_DIR, { recursive: true });

  const entries = fs.readdirSync(RADIO_DIR, { withFileTypes: true });
  const audioFiles = entries
    .filter((entry) => entry.isFile())
    .map((entry) => entry.name)
    .filter((name) => SUPPORTED_EXTS.has(path.extname(name).toLowerCase()))
    .sort((a, b) => a.localeCompare(b, 'tr'));

  const usedIds = new Set();
  const tracks = audioFiles.map((fileName) => {
    const ext = path.extname(fileName).toLowerCase();
    const fullPath = path.join(RADIO_DIR, fileName);
    const durationSec = detectDurationSec(fullPath, ext);
    return {
      id: createSlugId(fileName, usedIds),
      title: formatTrackTitle(fileName),
      file: fileName,
      url: `/audio/radio/${encodeURIComponent(fileName)}`,
      durationSec,
    };
  });

  const manifest = {
    generatedAt: new Date().toISOString(),
    tracks,
  };

  fs.writeFileSync(TRACKS_JSON_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

  const tsContent = `import type { RadioTrack } from './radio.js';

/**
 * \`npm run scan:radio\` (scripts/scan-radio.mjs) tarafından otomatik üretilir.
 * Klasör boşken boş dizi olarak kalır ve sunucu yerleşik nostalji kanallarına düşer.
 */
export const RADIO_TRACKS_MANIFEST: readonly RadioTrack[] = ${JSON.stringify(tracks, null, 2)};
`;
  fs.writeFileSync(SHARED_MANIFEST_PATH, tsContent, 'utf8');

  if (tracks.length === 0) {
    console.log(
      '[scan:radio] Ses dosyası bulunamadı. Klasör boşken yerleşik nostaljik fallback modu çalışır.'
    );
  } else {
    console.log(`[scan:radio] ${tracks.length} parça tarandı ve manifest güncellendi:`);
    for (const tr of tracks) {
      console.log(`  - ${tr.title} (${tr.durationSec}s) -> ${tr.url}`);
    }
  }
}

main();
