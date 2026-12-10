import { describe, expect, it } from 'vitest';
import {
  isTilePlayableOnTable,
  validateLayoffTile,
  validatePair,
  validateRun,
  validateSet,
  validateStealOkey,
  type TableMeld,
  type Tile,
  type TileColor,
  type TileNumber,
  type TileSpec,
} from '../index';

const t = (color: TileColor, number: TileNumber, copy: 0 | 1 = 0): Tile => ({
  id: `${color}_${number}_${copy}`,
  color,
  number,
  copy,
  isFalseJoker: false,
});

const fj = (copy: 0 | 1 = 0): Tile => ({
  id: `FJ_${copy}`,
  color: null,
  number: null,
  copy,
  isFalseJoker: true,
});

// Gösterge Sarı 4 -> Gerçek Okey Sarı 5
const OKEY_SPEC: TileSpec = { color: 'yellow', number: 5 };
const TRUE_OKEY_0 = t('yellow', 5, 0);
const TRUE_OKEY_1 = t('yellow', 5, 1);

describe('101 Okey Meld, Layoff, Okey Steal & Playable Validator', () => {
  it('validates consecutive same-color runs and strictly rejects 12-13-1 wrap-around', () => {
    const valid = validateRun([t('red', 4), t('red', 5), t('red', 6)], OKEY_SPEC);
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.scoreValue).toBe(15);
    }

    const highValid = validateRun([t('blue', 11), t('blue', 12), t('blue', 13)], OKEY_SPEC);
    expect(highValid.ok).toBe(true);
    if (highValid.ok) expect(highValid.scoreValue).toBe(36);

    const wrapInvalid = validateRun([t('red', 12), t('red', 13), t('red', 1)], OKEY_SPEC);
    expect(wrapInvalid.ok).toBe(false);

    const wrapInvalid2 = validateRun([t('black', 13), t('black', 1), t('black', 2)], OKEY_SPEC);
    expect(wrapInvalid2.ok).toBe(false);
  });

  it('resolves True Okey position deterministically in runs and rejects out-of-bounds wildcards', () => {
    // [OKEY, R5, R6] -> R4-R5-R6 = 15
    const leftWild = validateRun([TRUE_OKEY_0, t('red', 5), t('red', 6)], OKEY_SPEC);
    expect(leftWild.ok).toBe(true);
    if (leftWild.ok) {
      expect(leftWild.scoreValue).toBe(15);
      expect(leftWild.slots[0]?.resolvedColor).toBe('red');
      expect(leftWild.slots[0]?.resolvedNumber).toBe(4);
      expect(leftWild.slots[0]?.isWildcard).toBe(true);
    }

    // [R5, R6, OKEY] -> R5-R6-R7 = 18
    const rightWild = validateRun([t('red', 5), t('red', 6), TRUE_OKEY_0], OKEY_SPEC);
    expect(rightWild.ok).toBe(true);
    if (rightWild.ok) {
      expect(rightWild.scoreValue).toBe(18);
      expect(rightWild.slots[2]?.resolvedNumber).toBe(7);
    }

    // [OKEY, R1, R2] -> 0-1-2 geçersiz! [R12, R13, OKEY] -> 12-13-14 geçersiz!
    expect(validateRun([TRUE_OKEY_0, t('red', 1), t('red', 2)], OKEY_SPEC).ok).toBe(false);
    expect(validateRun([t('red', 12), t('red', 13), TRUE_OKEY_0], OKEY_SPEC).ok).toBe(false);
  });

  it('treats False Joker strictly as Okey printed value (yellow 5), never as wildcard', () => {
    // Sarı 4 - Sahte Okey (Sarı 5) - Sarı 6 => GEÇERLİ
    const validRun = validateRun([t('yellow', 4), fj(0), t('yellow', 6)], OKEY_SPEC);
    expect(validRun.ok).toBe(true);
    if (validRun.ok) {
      expect(validRun.scoreValue).toBe(15);
      expect(validRun.slots[1]?.isWildcard).toBe(false);
      expect(validRun.slots[1]?.resolvedColor).toBe('yellow');
      expect(validRun.slots[1]?.resolvedNumber).toBe(5);
    }

    // Kırmızı 4 - Sahte Okey - Kırmızı 6 => GEÇERSİZ (çünkü Sahte Okey Sarı 5'tir)
    expect(validateRun([t('red', 4), fj(0), t('red', 6)], OKEY_SPEC).ok).toBe(false);

    // 5'li grup içinde Sahte Okey (Sarı 5) + Kırmızı 5 + Mavi 5 => GEÇERLİ
    const validSet = validateSet([t('red', 5), t('blue', 5), fj(0)], OKEY_SPEC);
    expect(validSet.ok).toBe(true);
    if (validSet.ok) expect(validSet.scoreValue).toBe(15);
  });

  it('validates 3-tile and 4-tile sets and rejects duplicate colors', () => {
    const set3 = validateSet([t('red', 10), t('blue', 10), t('black', 10)], OKEY_SPEC);
    expect(set3.ok).toBe(true);
    if (set3.ok) expect(set3.scoreValue).toBe(30);

    const setWithWild = validateSet([t('red', 9), t('blue', 9), TRUE_OKEY_0, t('black', 9)], OKEY_SPEC);
    expect(setWithWild.ok).toBe(true);
    if (setWithWild.ok) {
      expect(setWithWild.scoreValue).toBe(36);
      expect(setWithWild.slots[2]?.resolvedColor).toBe('yellow');
    }

    // İki kırmızı 10 -> geçersiz
    expect(validateSet([t('red', 10, 0), t('red', 10, 1), t('blue', 10)], OKEY_SPEC).ok).toBe(false);
  });

  it('validates pairs including identical tiles, True Okey pairs, and two False Jokers', () => {
    expect(validatePair([t('black', 8, 0), t('black', 8, 1)], OKEY_SPEC).ok).toBe(true);
    expect(validatePair([t('red', 12, 0), TRUE_OKEY_0], OKEY_SPEC).ok).toBe(true);
    expect(validatePair([fj(0), fj(1)], OKEY_SPEC).ok).toBe(true);
    expect(validatePair([TRUE_OKEY_0, TRUE_OKEY_1], OKEY_SPEC).ok).toBe(true);
    expect(validatePair([t('black', 8, 0), t('red', 8, 0)], OKEY_SPEC).ok).toBe(false);
  });

  it('validates layoffs onto runs and 3-tile sets while blocking pairs and out-of-bounds', () => {
    const runVal = validateRun([t('blue', 10), t('blue', 11), t('blue', 12)], OKEY_SPEC);
    if (!runVal.ok) throw new Error('expected valid run');
    const runMeld: TableMeld = {
      id: 'm1',
      ownerSeat: 0,
      kind: 'run',
      slots: runVal.slots,
      scoreValue: runVal.scoreValue,
    };

    expect(validateLayoffTile(t('blue', 9), runMeld, OKEY_SPEC, 'start').ok).toBe(true);
    expect(validateLayoffTile(t('blue', 13), runMeld, OKEY_SPEC, 'end').ok).toBe(true);
    expect(validateLayoffTile(t('red', 13), runMeld, OKEY_SPEC, 'end').ok).toBe(false);

    // 3'lü grupta 1 Okey varsa kalan iki eksik renkten HERHANGİ biri 4. taş olarak işlenebilir
    const setVal = validateSet([t('red', 7), t('blue', 7), TRUE_OKEY_0], OKEY_SPEC);
    if (!setVal.ok) throw new Error('expected valid set');
    const setMeld: TableMeld = {
      id: 'm2',
      ownerSeat: 0,
      kind: 'set',
      slots: setVal.slots,
      scoreValue: setVal.scoreValue,
    };
    const layoffBlack = validateLayoffTile(t('black', 7), setMeld, OKEY_SPEC);
    expect(layoffBlack.ok).toBe(true);
    if (layoffBlack.ok) {
      // Siyah eklendiğine göre Okey'in çözümlenen rengi Sarı olmalıdır
      const wildSlot = layoffBlack.updatedSlots.find((s) => s.isWildcard);
      expect(wildSlot?.resolvedColor).toBe('yellow');
    }

    // Çifte işleme yasak
    const pairVal = validatePair([t('red', 4, 0), t('red', 4, 1)], OKEY_SPEC);
    if (!pairVal.ok) throw new Error('expected valid pair');
    const pairMeld: TableMeld = {
      id: 'm3',
      ownerSeat: 1,
      kind: 'pair',
      slots: pairVal.slots,
      scoreValue: pairVal.scoreValue,
    };
    const pairLayoff = validateLayoffTile(t('red', 4, 0), pairMeld, OKEY_SPEC);
    expect(pairLayoff.ok).toBe(false);
    if (!pairLayoff.ok) expect(pairLayoff.errorCode).toBe('CANNOT_LAYOFF_ON_PAIR');
  });

  it('validates stealing Okey from runs/4-sets and blocks stealing from 3-sets until 4th tile is laid off', () => {
    const runVal = validateRun([t('yellow', 4), TRUE_OKEY_0, t('yellow', 6)], OKEY_SPEC);
    if (!runVal.ok) throw new Error('expected valid run');
    const runMeld: TableMeld = {
      id: 'm_run',
      ownerSeat: 0,
      kind: 'run',
      slots: runVal.slots,
      scoreValue: runVal.scoreValue,
    };

    // Sarı 5 yerine Sahte Okey (Sarı 5) konularak Gerçek Okey çalınabilir!
    const stealWithFj = validateStealOkey(fj(0), runMeld, 1, OKEY_SPEC);
    expect(stealWithFj.ok).toBe(true);
    if (stealWithFj.ok) {
      expect(stealWithFj.stolenTile.id).toBe(TRUE_OKEY_0.id);
    }

    // 3 taşlı gruptan doğrudan Okey çalınamaz
    const set3Val = validateSet([t('red', 8), t('blue', 8), TRUE_OKEY_0], OKEY_SPEC);
    if (!set3Val.ok) throw new Error('expected valid set');
    const set3Meld: TableMeld = {
      id: 'm_set3',
      ownerSeat: 0,
      kind: 'set',
      slots: set3Val.slots,
      scoreValue: set3Val.scoreValue,
    };
    const stealFrom3 = validateStealOkey(t('black', 8), set3Meld, 2, OKEY_SPEC);
    expect(stealFrom3.ok).toBe(false);
    if (!stealFrom3.ok) {
      expect(stealFrom3.errorCode).toBe('SET_NEEDS_FOURTH_TILE_TO_STEAL_OKEY');
    }

    // 4. taş işlenince kalan tek eksik renkle Okey çalınabilir
    const laidOff = validateLayoffTile(t('black', 8), set3Meld, OKEY_SPEC);
    if (!laidOff.ok) throw new Error('expected layoff');
    const set4Meld: TableMeld = { ...set3Meld, slots: laidOff.updatedSlots };
    const stealFrom4 = validateStealOkey(t('yellow', 8), set4Meld, 2, OKEY_SPEC);
    expect(stealFrom4.ok).toBe(true);

    // isTilePlayableOnTable hem işleme hem de Okey çalma yuvasını algılar
    expect(isTilePlayableOnTable(t('yellow', 3), [runMeld], OKEY_SPEC)).toBe(true);
    expect(isTilePlayableOnTable(fj(0), [runMeld], OKEY_SPEC)).toBe(true);
    expect(isTilePlayableOnTable(t('black', 2), [runMeld], OKEY_SPEC)).toBe(false);
  });
});
