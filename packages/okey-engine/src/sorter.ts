import { RACK_ROW_WIDTH, RACK_SLOT_COUNT, TILE_COLORS } from './constants.js';
import { resolveEffectiveTile } from './deck.js';
import type {
  MeldKind,
  PairSortResult,
  RackAnalysis,
  RackGroupSummary,
  RunSortResult,
  Tile,
  TileColor,
  TileNumber,
  TileSpec,
} from './types.js';
import { validatePair, validateRun, validateSet } from './validator.js';

interface CandidateGroup {
  readonly mask: number; // Bitmask (0..22 taş için 32-bit int yeterlidir)
  readonly indices: number[];
  readonly score: number;
}

const COLOR_ORDER: Record<TileColor, number> = {
  red: 0,
  yellow: 1,
  blue: 2,
  black: 3,
};

function compareTilesStandard(a: Tile, b: Tile, okeySpec: TileSpec): number {
  const ea = resolveEffectiveTile(a, okeySpec);
  const eb = resolveEffectiveTile(b, okeySpec);
  if (ea.isWildcard !== eb.isWildcard) return ea.isWildcard ? 1 : -1;
  if (ea.color !== eb.color) {
    return (ea.color ? COLOR_ORDER[ea.color] : 9) - (eb.color ? COLOR_ORDER[eb.color] : 9);
  }
  if (ea.number !== eb.number) {
    return (ea.number ?? 99) - (eb.number ?? 99);
  }
  return a.id.localeCompare(b.id);
}

/**
 * Eldeki taşlardan olası tüm geçerli seri ve grup adaylarını üretir
 * (max 22 taş için bitmask temsilinde).
 */
function generateCandidates(hand: readonly Tile[], okeySpec: TileSpec): CandidateGroup[] {
  const effs = hand.map((t) => resolveEffectiveTile(t, okeySpec));
  const wildIndices: number[] = [];
  const byColorNum = new Map<string, number[]>();

  for (let i = 0; i < hand.length; i += 1) {
    const e = effs[i]!;
    if (e.isWildcard) {
      wildIndices.push(i);
    } else if (e.color !== null && e.number !== null) {
      const key = `${e.color}:${e.number}`;
      const list = byColorNum.get(key);
      if (list) list.push(i);
      else byColorNum.set(key, [i]);
    }
  }

  const dedup = new Map<number, CandidateGroup>();

  const register = (indices: number[], score: number) => {
    let mask = 0;
    for (const idx of indices) {
      mask |= 1 << idx;
    }
    const prev = dedup.get(mask);
    if (!prev || score > prev.score) {
      dedup.set(mask, { mask, indices, score });
    }
  };

  const wildSubsets: number[][] = [[]];
  if (wildIndices.length >= 1) wildSubsets.push([wildIndices[0]!]);
  if (wildIndices.length >= 2) {
    wildSubsets.push([wildIndices[1]!]);
    wildSubsets.push([wildIndices[0]!, wildIndices[1]!]);
  }

  // 1) Seri (Run) adayları
  for (const color of TILE_COLORS) {
    for (let start = 1; start <= 11; start += 1) {
      for (let len = 3; len <= 13 - start + 1; len += 1) {
        const presentSlots: (number | null)[] = [];
        let missingCount = 0;

        for (let k = 0; k < len; k += 1) {
          const num = (start + k) as TileNumber;
          const list = byColorNum.get(`${color}:${num}`);
          if (list && list.length > 0) {
            presentSlots.push(list[0]!);
          } else {
            presentSlots.push(null);
            missingCount += 1;
          }
        }

        if (missingCount > wildIndices.length) continue;
        // En az 1 normal taş zorunlu
        if (len - missingCount < 1) continue;

        const score = (len * (2 * start + len - 1)) / 2;

        // İkinci kopya varyasyonlarını da yakalayabilmek için: sadece ilk kopyayı + varsa ikinci kopya kombinasyonunu ekle
        const wildChoices =
          missingCount === 0
            ? [[]]
            : missingCount === 1
              ? wildIndices.map((w) => [w])
              : [[wildIndices[0]!, wildIndices[1]!]];

        for (const chosenWilds of wildChoices) {
          const ordered: number[] = [];
          let wc = 0;
          for (const slotIdx of presentSlots) {
            if (slotIdx !== null) {
              ordered.push(slotIdx);
            } else {
              ordered.push(chosenWilds[wc]!);
              wc += 1;
            }
          }
          register(ordered, score);

          // Aynı seri için 2. kopya taşları varsa (örn. iki tane 10-11-12) ikinci kopyalı sürümü de ekle
          if (missingCount === 0) {
            let hasAlt = false;
            const altOrdered = ordered.map((origIdx, k) => {
              const num = (start + k) as TileNumber;
              const list = byColorNum.get(`${color}:${num}`)!;
              if (list.length > 1) {
                hasAlt = true;
                return list[1]!;
              }
              return origIdx;
            });
            if (hasAlt) {
              register(altOrdered, score);
            }
          }
        }
      }
    }
  }

  // 2) Grup (Set) adayları (3'lü ve 4'lü)
  for (let num = 1; num <= 13; num += 1) {
    const colorLists: { color: TileColor; indices: number[] }[] = [];
    for (const color of TILE_COLORS) {
      const list = byColorNum.get(`${color}:${num}`);
      if (list && list.length > 0) {
        colorLists.push({ color, indices: list });
      }
    }

    if (colorLists.length === 0) continue;

    // 1..4 renk alt kümelerini gez
    const totalSubsets = 1 << colorLists.length;
    for (let s = 1; s < totalSubsets; s += 1) {
      const pickedBase: number[] = [];
      const pickedAlt: number[] = [];
      let hasAlt = false;

      for (let b = 0; b < colorLists.length; b += 1) {
        if ((s & (1 << b)) !== 0) {
          const list = colorLists[b]!.indices;
          pickedBase.push(list[0]!);
          if (list.length > 1) {
            pickedAlt.push(list[1]!);
            hasAlt = true;
          } else {
            pickedAlt.push(list[0]!);
          }
        }
      }

      for (const wSet of wildSubsets) {
        const size = pickedBase.length + wSet.length;
        if (size === 3 || size === 4) {
          register([...pickedBase, ...wSet], num * size);
          if (hasAlt && wSet.length === 0) {
            register([...pickedAlt], num * size);
          }
        }
      }
    }
  }

  return Array.from(dedup.values()).sort((a, b) => b.score - a.score);
}

function buildRackSlots(groups: readonly (readonly Tile[])[], leftovers: readonly Tile[]): (string | null)[] {
  const tryPack = (useGaps: boolean): { slots: (string | null)[]; overflow: Tile[] } => {
    const slots: (string | null)[] = Array.from({ length: RACK_SLOT_COUNT }, () => null);
    const overflow: Tile[] = [];
    let cursor = 0;

    for (const grp of groups) {
      if (cursor < RACK_ROW_WIDTH && cursor + grp.length > RACK_ROW_WIDTH) {
        cursor = RACK_ROW_WIDTH;
      }
      if (cursor + grp.length > RACK_SLOT_COUNT) {
        overflow.push(...grp);
        continue;
      }
      for (const tile of grp) {
        slots[cursor] = tile.id;
        cursor += 1;
      }
      if (useGaps && cursor < RACK_SLOT_COUNT && cursor !== RACK_ROW_WIDTH) {
        cursor += 1;
      }
    }

    if (cursor < RACK_ROW_WIDTH && leftovers.length > 0 && RACK_SLOT_COUNT - RACK_ROW_WIDTH >= leftovers.length) {
      cursor = Math.max(cursor, RACK_ROW_WIDTH);
    }
    for (const tile of leftovers) {
      if (cursor < RACK_SLOT_COUNT) {
        slots[cursor] = tile.id;
        cursor += 1;
      } else {
        overflow.push(tile);
      }
    }
    return { slots, overflow };
  };

  // 1) Önce gruplar arası 1 boşluklu temiz yerleşimi dene
  const spaced = tryPack(true);
  if (spaced.overflow.length === 0) {
    return spaced.slots;
  }

  // 2) Yoğun ellerde (örn. 11 çift) boşluksuz sıkıştır ki hiçbir taş düşmesin
  const compact = tryPack(false);
  for (const tile of compact.overflow) {
    const freeIdx = compact.slots.indexOf(null);
    if (freeIdx === -1) break;
    compact.slots[freeIdx] = tile.id;
  }
  return compact.slots;
}

/**
 * Otomatik Seri/Grup Sıralama (`sortByRuns`):
 * En yüksek toplam açma puanını veren çakışmasız seri ve grup kombinasyonunu bulur,
 * 28 yuvalı 3D ıstaka yerleşimini ve aday perleri döndürür.
 */
export function sortByRuns(hand: readonly Tile[], okeySpec: TileSpec): RunSortResult {
  if (hand.length === 0) {
    return {
      orderedTiles: [],
      orderedSlots: Array.from({ length: RACK_SLOT_COUNT }, () => null),
      candidateMelds: [],
      totalCandidateScore: 0,
    };
  }

  // 32-bit bitmask limiti 30 taş; 101 Okey'de el max 22 taştır
  const candidates = generateCandidates(hand, okeySpec);

  // Dal-sınır (branch-and-bound) en yüksek puanlı çakışmasız küme araması
  let bestScore = 0;
  let bestPick: CandidateGroup[] = [];
  const currentPick: CandidateGroup[] = [];
  let nodesVisited = 0;
  const MAX_NODES = 12000;

  // Her indeksten itibaren kalan en fazla olası skor için hızlı üst sınır (kalan adayların max'ı)
  const suffixUpper = new Array<number>(candidates.length + 1).fill(0);
  for (let i = candidates.length - 1; i >= 0; i -= 1) {
    suffixUpper[i] = suffixUpper[i + 1]! + candidates[i]!.score;
  }

  const search = (startIdx: number, usedMask: number, accScore: number) => {
    if (accScore > bestScore) {
      bestScore = accScore;
      bestPick = currentPick.slice();
    }
    if (startIdx >= candidates.length || nodesVisited >= MAX_NODES) return;

    // Üst sınır budaması
    if (accScore + suffixUpper[startIdx]! <= bestScore) return;

    for (let i = startIdx; i < candidates.length; i += 1) {
      nodesVisited += 1;
      if (nodesVisited >= MAX_NODES) return;

      const cand = candidates[i]!;
      if ((usedMask & cand.mask) !== 0) continue;

      currentPick.push(cand);
      search(i + 1, usedMask | cand.mask, accScore + cand.score);
      currentPick.pop();
    }
  };

  search(0, 0, 0);

  const usedIndices = new Set<number>();
  const meldTileGroups: Tile[][] = [];
  const candidateMelds: string[][] = [];

  for (const grp of bestPick) {
    const tiles = grp.indices.map((idx) => {
      usedIndices.add(idx);
      return hand[idx]!;
    });
    meldTileGroups.push(tiles);
    candidateMelds.push(tiles.map((t) => t.id));
  }

  const leftovers = hand
    .filter((_, idx) => !usedIndices.has(idx))
    .sort((a, b) => compareTilesStandard(a, b, okeySpec));

  const orderedTiles = [...meldTileGroups.flat(), ...leftovers];
  const orderedSlots = buildRackSlots(meldTileGroups, leftovers);

  return {
    orderedTiles,
    orderedSlots,
    candidateMelds,
    totalCandidateScore: bestScore,
  };
}

/** `docs/OKEY_101_RULES.md` ile uyumlu takma ad */
export const sortByRun = sortByRuns;

/**
 * Otomatik Çift Sıralama (`sortByPairs`):
 * Birebir aynı (renk, sayı) taş çiftlerini gruplar, kalan Gerçek Okey'leri
 * en yüksek sayısal tekli taşlarla eşleştirerek potansiyel çift sayısını hesaplar.
 */
export function sortByPairs(hand: readonly Tile[], okeySpec: TileSpec): PairSortResult {
  if (hand.length === 0) {
    return {
      orderedTiles: [],
      orderedSlots: Array.from({ length: RACK_SLOT_COUNT }, () => null),
      candidatePairs: [],
      pairCount: 0,
    };
  }

  const wildcards: Tile[] = [];
  const buckets = new Map<string, Tile[]>();

  for (const tile of hand) {
    const eff = resolveEffectiveTile(tile, okeySpec);
    if (eff.isWildcard) {
      wildcards.push(tile);
    } else if (eff.color !== null && eff.number !== null) {
      const key = `${eff.color}:${eff.number}`;
      const list = buckets.get(key);
      if (list) list.push(tile);
      else buckets.set(key, [tile]);
    }
  }

  const pairTileGroups: [Tile, Tile][] = [];
  const singles: Tile[] = [];

  for (const list of buckets.values()) {
    let i = 0;
    while (i + 1 < list.length) {
      pairTileGroups.push([list[i]!, list[i + 1]!]);
      i += 2;
    }
    if (i < list.length) {
      singles.push(list[i]!);
    }
  }

  // En yüksek değerli tekli taşları önce Gerçek Okey'lerle çift yap
  singles.sort((a, b) => {
    const ea = resolveEffectiveTile(a, okeySpec);
    const eb = resolveEffectiveTile(b, okeySpec);
    return (eb.number ?? 0) - (ea.number ?? 0);
  });

  while (wildcards.length > 0 && singles.length > 0) {
    const wild = wildcards.shift()!;
    const highSingle = singles.shift()!;
    pairTileGroups.push([highSingle, wild]);
  }

  // Hâlâ 2 Gerçek Okey kaldıysa birbirleriyle çift olur
  while (wildcards.length >= 2) {
    const w0 = wildcards.shift()!;
    const w1 = wildcards.shift()!;
    pairTileGroups.push([w0, w1]);
  }

  // Çiftleri renk ve sayıya göre düzenli sırala
  pairTileGroups.sort((a, b) => compareTilesStandard(a[0], b[0], okeySpec));

  const leftovers = [...singles, ...wildcards].sort((a, b) =>
    compareTilesStandard(a, b, okeySpec)
  );

  const candidatePairs: [string, string][] = pairTileGroups.map(([t0, t1]) => [t0.id, t1.id]);
  const orderedTiles = [...pairTileGroups.flat(), ...leftovers];
  const orderedSlots = buildRackSlots(pairTileGroups, leftovers);

  return {
    orderedTiles,
    orderedSlots,
    candidatePairs,
    pairCount: candidatePairs.length,
  };
}

/**
 * 2×15 (30 slot) ıstaka üzerindeki boşluklarla ayrılmış ardışık blokları tarar;
 * geçerli seri/grup perlerini, çiftleri ve toplam 101 açma puanını hesaplar.
 */
export function analyzeRackGroups(
  rackSlots: readonly (string | null)[],
  hand: readonly Tile[],
  okeySpec: TileSpec
): RackAnalysis {
  const byId = new Map<string, Tile>();
  for (const tile of hand) {
    byId.set(tile.id, tile);
  }

  const groups: RackGroupSummary[] = [];
  const validRunGroups: string[][] = [];
  const validPairs: [string, string][] = [];
  const slotKindMap: Record<number, MeldKind> = {};
  let totalRunScore = 0;

  for (let row = 0; row < 2; row += 1) {
    const rowStart = row * RACK_ROW_WIDTH;
    const rowEnd = rowStart + RACK_ROW_WIDTH;
    let col = rowStart;

    while (col < rowEnd) {
      const firstId = rackSlots[col] ?? null;
      if (!firstId || !byId.has(firstId)) {
        col += 1;
        continue;
      }

      const slotIndices: number[] = [];
      const tiles: Tile[] = [];

      while (col < rowEnd) {
        const id = rackSlots[col] ?? null;
        if (!id) break;
        const tile = byId.get(id);
        if (!tile) break;
        slotIndices.push(col);
        tiles.push(tile);
        col += 1;
      }

      if (tiles.length >= 3) {
        const runRes = validateRun(tiles, okeySpec);
        const setRes = validateSet(tiles, okeySpec);
        const meldRes =
          runRes.ok && setRes.ok
            ? setRes.scoreValue > runRes.scoreValue
              ? setRes
              : runRes
            : runRes.ok
              ? runRes
              : setRes;
        if (meldRes.ok) {
          const tileIds = tiles.map((t) => t.id);
          groups.push({
            slotIndices,
            tileIds,
            kind: meldRes.kind,
            scoreValue: meldRes.scoreValue,
          });
          validRunGroups.push(tileIds);
          totalRunScore += meldRes.scoreValue;
          for (const sIdx of slotIndices) {
            slotKindMap[sIdx] = meldRes.kind;
          }
        }
      } else if (tiles.length === 2) {
        const pairRes = validatePair(tiles, okeySpec);
        if (pairRes.ok) {
          const id0 = tiles[0]!.id;
          const id1 = tiles[1]!.id;
          groups.push({
            slotIndices,
            tileIds: [id0, id1],
            kind: 'pair',
            scoreValue: pairRes.scoreValue,
          });
          validPairs.push([id0, id1]);
          for (const sIdx of slotIndices) {
            slotKindMap[sIdx] = 'pair';
          }
        }
      }
    }
  }

  return {
    groups,
    validRunGroups,
    totalRunScore,
    validPairs,
    pairCount: validPairs.length,
    slotKindMap,
  };
}
