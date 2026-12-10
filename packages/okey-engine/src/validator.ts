import { TILE_COLORS } from './constants.js';
import { resolveEffectiveTile } from './deck.js';
import type {
  EngineErrorCode,
  MeldKind,
  ResolvedMeldSlot,
  TableMeld,
  Tile,
  TileColor,
  TileNumber,
  TileSpec,
} from './types.js';

export interface ValidatedMeld {
  readonly ok: true;
  readonly kind: MeldKind;
  readonly slots: ResolvedMeldSlot[];
  readonly scoreValue: number;
}

export interface InvalidMeld {
  readonly ok: false;
  readonly reason: string;
}

export type MeldValidationResult = ValidatedMeld | InvalidMeld;

function hasDuplicateIds(tiles: readonly Tile[]): boolean {
  const seen = new Set<string>();
  for (const t of tiles) {
    if (seen.has(t.id)) return true;
    seen.add(t.id);
  }
  return false;
}

function tryValidateRunInOrder(tiles: readonly Tile[], okeySpec: TileSpec): ValidatedMeld | null {
  if (tiles.length < 3 || tiles.length > 13) return null;

  const effs = tiles.map((t) => resolveEffectiveTile(t, okeySpec));
  const firstNonWildIdx = effs.findIndex((e) => !e.isWildcard);
  if (firstNonWildIdx === -1) return null;

  const firstEff = effs[firstNonWildIdx]!;
  if (firstEff.color === null || firstEff.number === null) return null;

  const runColor = firstEff.color;
  const startNum = firstEff.number - firstNonWildIdx;
  const endNum = startNum + tiles.length - 1;

  // Klasik 101 kuralı: 1..13 aralığı dışında seri ve 12-13-1 döngüsü KESİNLİKLE geçersizdir
  if (startNum < 1 || endNum > 13) return null;

  const slots: ResolvedMeldSlot[] = [];
  let scoreValue = 0;

  for (let i = 0; i < tiles.length; i += 1) {
    const tile = tiles[i]!;
    const eff = effs[i]!;
    const expectedNum = (startNum + i) as TileNumber;

    if (!eff.isWildcard) {
      if (eff.color !== runColor || eff.number !== expectedNum) {
        return null;
      }
      slots.push({
        tileId: tile.id,
        tile,
        resolvedColor: runColor,
        resolvedNumber: expectedNum,
        isWildcard: false,
      });
    } else {
      slots.push({
        tileId: tile.id,
        tile,
        resolvedColor: runColor,
        resolvedNumber: expectedNum,
        isWildcard: true,
      });
    }
    scoreValue += expectedNum;
  }

  return {
    ok: true,
    kind: 'run',
    slots,
    scoreValue,
  };
}

/**
 * Seri Per (Run) doğrulaması:
 * - Aynı renkten ardışık 3..13 taş (12-13-1 geçersizdir).
 * - Wildcard içeren serilerde kullanıcının verdiği sıra (soldan sağa) esas alınır.
 */
export function validateRun(tiles: readonly Tile[], okeySpec: TileSpec): MeldValidationResult {
  if (tiles.length < 3 || tiles.length > 13) {
    return { ok: false, reason: 'Seri en az 3, en fazla 13 taştan oluşmalıdır.' };
  }
  if (hasDuplicateIds(tiles)) {
    return { ok: false, reason: 'Seride aynı taş birden fazla kullanılamaz.' };
  }

  // 1) Verilen sırayla doğrula (wildcard konumunu deterministik korur)
  const direct = tryValidateRunInOrder(tiles, okeySpec);
  if (direct) return direct;

  // 2) Wildcard yoksa artan sıraya dizip tekrar kontrol et (12-13-1 yine 1-12-13 olacağından reddedilir)
  const hasWildcard = tiles.some((t) => resolveEffectiveTile(t, okeySpec).isWildcard);
  if (!hasWildcard) {
    const sorted = tiles.slice().sort((a, b) => {
      const ea = resolveEffectiveTile(a, okeySpec);
      const eb = resolveEffectiveTile(b, okeySpec);
      return (ea.number ?? 0) - (eb.number ?? 0);
    });
    const sortedAttempt = tryValidateRunInOrder(sorted, okeySpec);
    if (sortedAttempt) return sortedAttempt;
  }

  return {
    ok: false,
    reason: 'Geçersiz seri: taşlar aynı renkte ve 1-13 aralığında ardışık olmalıdır (12-13-1 geçersizdir).',
  };
}

/**
 * Grup Per (Set) doğrulaması:
 * - 3 veya 4 taş, aynı sayı, birbirinden farklı renkler.
 */
export function validateSet(tiles: readonly Tile[], okeySpec: TileSpec): MeldValidationResult {
  if (tiles.length !== 3 && tiles.length !== 4) {
    return { ok: false, reason: 'Grup per 3 veya 4 taştan oluşmalıdır.' };
  }
  if (hasDuplicateIds(tiles)) {
    return { ok: false, reason: 'Grup perde aynı taş birden fazla kullanılamaz.' };
  }

  const effs = tiles.map((t) => resolveEffectiveTile(t, okeySpec));
  const nonWild = effs.filter((e) => !e.isWildcard);
  if (nonWild.length === 0) {
    return { ok: false, reason: 'Grup perde en az 1 normal taş bulunmalıdır.' };
  }

  const targetNum = nonWild[0]!.number;
  if (targetNum === null) {
    return { ok: false, reason: 'Geçersiz taş sayısı.' };
  }

  const usedColors = new Set<TileColor>();
  for (const e of nonWild) {
    if (e.number !== targetNum || e.color === null) {
      return { ok: false, reason: 'Grup perdeki tüm taşlar aynı sayıda olmalıdır.' };
    }
    if (usedColors.has(e.color)) {
      return { ok: false, reason: 'Grup perde aynı renkten birden fazla taş olamaz.' };
    }
    usedColors.add(e.color);
  }

  const remainingColors = TILE_COLORS.filter((c) => !usedColors.has(c));
  const wildcardCount = tiles.length - nonWild.length;
  if (wildcardCount > remainingColors.length) {
    return { ok: false, reason: 'Grup per için yeterli eksik renk yok.' };
  }

  let colorCursor = 0;
  const slots: ResolvedMeldSlot[] = tiles.map((tile, idx) => {
    const eff = effs[idx]!;
    if (!eff.isWildcard && eff.color !== null) {
      return {
        tileId: tile.id,
        tile,
        resolvedColor: eff.color,
        resolvedNumber: targetNum,
        isWildcard: false,
      };
    }
    const assignedColor = remainingColors[colorCursor]!;
    colorCursor += 1;
    return {
      tileId: tile.id,
      tile,
      resolvedColor: assignedColor,
      resolvedNumber: targetNum,
      isWildcard: true,
    };
  });

  return {
    ok: true,
    kind: 'set',
    slots,
    scoreValue: targetNum * tiles.length,
  };
}

/**
 * Çift (Pair) doğrulaması:
 * - Tam 2 taş, aynı efektif renk ve sayı (iki Sahte Okey de geçerli çifttir).
 */
export function validatePair(tiles: readonly Tile[], okeySpec: TileSpec): MeldValidationResult {
  if (tiles.length !== 2) {
    return { ok: false, reason: 'Çift tam 2 taştan oluşmalıdır.' };
  }
  if (hasDuplicateIds(tiles)) {
    return { ok: false, reason: 'Çifte aynı taş iki kez konulamaz.' };
  }

  const t0 = tiles[0]!;
  const t1 = tiles[1]!;
  const e0 = resolveEffectiveTile(t0, okeySpec);
  const e1 = resolveEffectiveTile(t1, okeySpec);

  if (!e0.isWildcard && !e1.isWildcard) {
    if (e0.color === null || e0.number === null || e0.color !== e1.color || e0.number !== e1.number) {
      return { ok: false, reason: 'Çift oluşturmak için iki taş aynı renk ve sayıda olmalıdır.' };
    }
    return {
      ok: true,
      kind: 'pair',
      slots: [
        { tileId: t0.id, tile: t0, resolvedColor: e0.color, resolvedNumber: e0.number, isWildcard: false },
        { tileId: t1.id, tile: t1, resolvedColor: e1.color, resolvedNumber: e1.number, isWildcard: false },
      ],
      scoreValue: e0.number * 2,
    };
  }

  if (e0.isWildcard && e1.isWildcard) {
    return {
      ok: true,
      kind: 'pair',
      slots: [
        { tileId: t0.id, tile: t0, resolvedColor: okeySpec.color, resolvedNumber: okeySpec.number, isWildcard: true },
        { tileId: t1.id, tile: t1, resolvedColor: okeySpec.color, resolvedNumber: okeySpec.number, isWildcard: true },
      ],
      scoreValue: okeySpec.number * 2,
    };
  }

  const anchor = e0.isWildcard ? e1 : e0;
  if (anchor.color === null || anchor.number === null) {
    return { ok: false, reason: 'Geçersiz çift.' };
  }

  return {
    ok: true,
    kind: 'pair',
    slots: [
      {
        tileId: t0.id,
        tile: t0,
        resolvedColor: anchor.color,
        resolvedNumber: anchor.number,
        isWildcard: e0.isWildcard,
      },
      {
        tileId: t1.id,
        tile: t1,
        resolvedColor: anchor.color,
        resolvedNumber: anchor.number,
        isWildcard: e1.isWildcard,
      },
    ],
    scoreValue: anchor.number * 2,
  };
}

/**
 * Bir taş grubunu istenen (veya otomatik algılanan) per türüne göre doğrular.
 */
export function validateMeld(
  tiles: readonly Tile[],
  okeySpec: TileSpec,
  preferredKind?: MeldKind
): MeldValidationResult {
  if (preferredKind === 'run') return validateRun(tiles, okeySpec);
  if (preferredKind === 'set') return validateSet(tiles, okeySpec);
  if (preferredKind === 'pair') return validatePair(tiles, okeySpec);

  if (tiles.length === 2) {
    return validatePair(tiles, okeySpec);
  }
  const asRun = validateRun(tiles, okeySpec);
  if (asRun.ok) return asRun;
  return validateSet(tiles, okeySpec);
}

export interface LayoffValidationSuccess {
  readonly ok: true;
  readonly updatedSlots: ResolvedMeldSlot[];
  readonly updatedScoreValue: number;
  readonly resolvedPosition: 'start' | 'end';
}

export interface LayoffValidationFailure {
  readonly ok: false;
  readonly errorCode: EngineErrorCode;
  readonly reason: string;
}

export type LayoffValidationResult = LayoffValidationSuccess | LayoffValidationFailure;

/**
 * Bir taşın masadaki mevcut bir pere işlenip işlenemeyeceğini doğrular ve güncel slotları döndürür.
 */
export function validateLayoffTile(
  tile: Tile,
  meld: TableMeld,
  okeySpec: TileSpec,
  position?: 'start' | 'end'
): LayoffValidationResult {
  if (meld.kind === 'pair') {
    return {
      ok: false,
      errorCode: 'CANNOT_LAYOFF_ON_PAIR',
      reason: 'Çiftlere taş işlenemez.',
    };
  }

  const eff = resolveEffectiveTile(tile, okeySpec);

  if (meld.kind === 'run') {
    const first = meld.slots[0];
    const last = meld.slots[meld.slots.length - 1];
    if (!first || !last) {
      return { ok: false, errorCode: 'INVALID_LAYOFF', reason: 'Boş seri.' };
    }
    const runColor = first.resolvedColor;

    const trySide = (side: 'start' | 'end'): LayoffValidationSuccess | null => {
      if (side === 'start') {
        if (first.resolvedNumber <= 1) return null;
        const targetNum = (first.resolvedNumber - 1) as TileNumber;
        if (!eff.isWildcard && (eff.color !== runColor || eff.number !== targetNum)) {
          return null;
        }
        const newSlot: ResolvedMeldSlot = {
          tileId: tile.id,
          tile,
          resolvedColor: runColor,
          resolvedNumber: targetNum,
          isWildcard: eff.isWildcard,
        };
        return {
          ok: true,
          updatedSlots: [newSlot, ...meld.slots],
          updatedScoreValue: meld.scoreValue + targetNum,
          resolvedPosition: 'start',
        };
      }

      if (last.resolvedNumber >= 13) return null;
      const targetNum = (last.resolvedNumber + 1) as TileNumber;
      if (!eff.isWildcard && (eff.color !== runColor || eff.number !== targetNum)) {
        return null;
      }
      const newSlot: ResolvedMeldSlot = {
        tileId: tile.id,
        tile,
        resolvedColor: runColor,
        resolvedNumber: targetNum,
        isWildcard: eff.isWildcard,
      };
      return {
        ok: true,
        updatedSlots: [...meld.slots, newSlot],
        updatedScoreValue: meld.scoreValue + targetNum,
        resolvedPosition: 'end',
      };
    };

    if (position) {
      const res = trySide(position);
      if (res) return res;
      return {
        ok: false,
        errorCode: 'INVALID_LAYOFF',
        reason: 'Taş bu serinin seçilen ucuna işlenemez.',
      };
    }

    const endRes = trySide('end');
    if (endRes) return endRes;
    const startRes = trySide('start');
    if (startRes) return startRes;

    return {
      ok: false,
      errorCode: 'INVALID_LAYOFF',
      reason: 'Taş bu serinin başına veya sonuna uymuyor.',
    };
  }

  // Grup per (set) işleme: yalnızca 3'lü gruba 4. eksik renk eklenebilir
  if (meld.slots.length >= 4) {
    return {
      ok: false,
      errorCode: 'INVALID_LAYOFF',
      reason: '4 taşlı grup pere daha fazla taş işlenemez.',
    };
  }

  const setNumber = meld.slots[0]!.resolvedNumber;
  const fixedColors = new Set<TileColor>(
    meld.slots.filter((s) => !s.isWildcard).map((s) => s.resolvedColor)
  );

  if (!eff.isWildcard) {
    if (eff.number !== setNumber || eff.color === null || fixedColors.has(eff.color)) {
      return {
        ok: false,
        errorCode: 'INVALID_LAYOFF',
        reason: 'Taş bu grup perin eksik rengiyle eşleşmiyor.',
      };
    }
    fixedColors.add(eff.color);
  }

  // Yeni 4'lü grupta wildcard renklerini kalan eksik renklerle yeniden hizala
  const remainingForWildcards = TILE_COLORS.filter((c) => !fixedColors.has(c));
  let wildCursor = 0;

  const updatedSlots: ResolvedMeldSlot[] = meld.slots.map((slot) => {
    if (!slot.isWildcard) return slot;
    const color = remainingForWildcards[wildCursor]!;
    wildCursor += 1;
    return { ...slot, resolvedColor: color };
  });

  if (eff.isWildcard) {
    const color = remainingForWildcards[wildCursor]!;
    updatedSlots.push({
      tileId: tile.id,
      tile,
      resolvedColor: color,
      resolvedNumber: setNumber,
      isWildcard: true,
    });
  } else {
    updatedSlots.push({
      tileId: tile.id,
      tile,
      resolvedColor: eff.color!,
      resolvedNumber: setNumber,
      isWildcard: false,
    });
  }

  return {
    ok: true,
    updatedSlots,
    updatedScoreValue: setNumber * updatedSlots.length,
    resolvedPosition: 'end',
  };
}

export interface StealOkeyValidationSuccess {
  readonly ok: true;
  readonly stolenTile: Tile;
  readonly updatedSlots: ResolvedMeldSlot[];
}

export interface StealOkeyValidationFailure {
  readonly ok: false;
  readonly errorCode: EngineErrorCode;
  readonly reason: string;
}

export type StealOkeyValidationResult = StealOkeyValidationSuccess | StealOkeyValidationFailure;

/**
 * Masadaki bir perin wildcard (Gerçek Okey) yuvasından Okey çalma doğrulaması.
 */
export function validateStealOkey(
  replacementTile: Tile,
  meld: TableMeld,
  slotIndex: number,
  okeySpec: TileSpec
): StealOkeyValidationResult {
  const targetSlot = meld.slots[slotIndex];
  if (!targetSlot || !targetSlot.isWildcard) {
    return {
      ok: false,
      errorCode: 'INVALID_OKEY_STEAL',
      reason: 'Hedef yuvada çalınabilecek bir Gerçek Okey bulunmuyor.',
    };
  }

  const eff = resolveEffectiveTile(replacementTile, okeySpec);
  if (eff.isWildcard || eff.color === null || eff.number === null) {
    return {
      ok: false,
      errorCode: 'INVALID_OKEY_STEAL',
      reason: 'Okey yerine başka bir Gerçek Okey konulamaz; gerçek değerdeki taş (veya Sahte Okey) gerekir.',
    };
  }

  if (meld.kind === 'run' || meld.kind === 'pair') {
    if (eff.color !== targetSlot.resolvedColor || eff.number !== targetSlot.resolvedNumber) {
      return {
        ok: false,
        errorCode: 'INVALID_OKEY_STEAL',
        reason: 'Verilen taş, Okey taşının temsil ettiği renk ve sayıyla birebir eşleşmiyor.',
      };
    }

    const updatedSlots = meld.slots.map((slot, idx) =>
      idx === slotIndex
        ? {
            tileId: replacementTile.id,
            tile: replacementTile,
            resolvedColor: eff.color!,
            resolvedNumber: eff.number!,
            isWildcard: false,
          }
        : slot
    );

    return {
      ok: true,
      stolenTile: targetSlot.tile,
      updatedSlots,
    };
  }

  // Grup per (set): 3'lü grupta 2 eksik renk belirsizliği olduğundan önce 4. taş işlenmelidir
  if (meld.slots.length < 4) {
    return {
      ok: false,
      errorCode: 'SET_NEEDS_FOURTH_TILE_TO_STEAL_OKEY',
      reason: '3 taşlı gruptan Okey çalmak için önce 4. rengi işleyip grubu 4 taşa tamamlamalısınız.',
    };
  }

  const setNumber = targetSlot.resolvedNumber;
  const fixedColors = new Set<TileColor>(
    meld.slots.filter((s) => !s.isWildcard).map((s) => s.resolvedColor)
  );

  if (eff.number !== setNumber || fixedColors.has(eff.color)) {
    return {
      ok: false,
      errorCode: 'INVALID_OKEY_STEAL',
      reason: 'Verilen taş bu 4 taşlı gruptaki eksik renkle eşleşmiyor.',
    };
  }

  fixedColors.add(eff.color);
  const remainingColors = TILE_COLORS.filter((c) => !fixedColors.has(c));
  let wildCursor = 0;

  const updatedSlots: ResolvedMeldSlot[] = meld.slots.map((slot, idx) => {
    if (idx === slotIndex) {
      return {
        tileId: replacementTile.id,
        tile: replacementTile,
        resolvedColor: eff.color!,
        resolvedNumber: setNumber,
        isWildcard: false,
      };
    }
    if (slot.isWildcard) {
      const nextColor = remainingColors[wildCursor]!;
      wildCursor += 1;
      return { ...slot, resolvedColor: nextColor };
    }
    return slot;
  });

  return {
    ok: true,
    stolenTile: targetSlot.tile,
    updatedSlots,
  };
}

/**
 * İşlek taş tespiti: Verilen taş (Gerçek Okey hariç) masadaki herhangi bir açık pere
 * doğrudan işlenebiliyor veya bir Okey'in yerine konulabiliyorsa true döner.
 */
export function isTilePlayableOnTable(
  tile: Tile,
  tableMelds: readonly TableMeld[],
  okeySpec: TileSpec
): boolean {
  const eff = resolveEffectiveTile(tile, okeySpec);
  if (eff.isWildcard) return false;

  for (const meld of tableMelds) {
    if (meld.kind === 'run') {
      if (validateLayoffTile(tile, meld, okeySpec, 'start').ok) return true;
      if (validateLayoffTile(tile, meld, okeySpec, 'end').ok) return true;
    } else if (meld.kind === 'set') {
      if (validateLayoffTile(tile, meld, okeySpec).ok) return true;
    }

    for (let i = 0; i < meld.slots.length; i += 1) {
      if (meld.slots[i]?.isWildcard) {
        if (validateStealOkey(tile, meld, i, okeySpec).ok) {
          return true;
        }
      }
    }
  }

  return false;
}
