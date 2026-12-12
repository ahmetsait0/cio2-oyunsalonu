export type TavlaColor = 'white' | 'black';

export interface TavlaMove {
  readonly from: number | 'bar';
  readonly to: number | 'off';
  readonly die: number;
}

/**
 * Türk Tavlası Durumu:
 * - points[0..23]: pozitif = beyaz pullar, negatif = siyah pullar
 * - Beyaz: 23 -> 0 yönünde ilerler (ev: 0..5)
 * - Siyah: 0 -> 23 yönünde ilerler (ev: 18..23)
 */
export interface TavlaGameState {
  phase: 'WAITING' | 'ROLLING' | 'MOVING' | 'GAME_END';
  turn: TavlaColor;
  dice: [number, number] | null;
  remainingDice: number[];
  points: number[];
  bar: { white: number; black: number };
  borneOff: { white: number; black: number };
  winner: TavlaColor | null;
  winPoints: 0 | 1 | 2;
  score: { white: number; black: number };
  whiteName: string;
  blackName: string;
  vsBot: boolean;
  lastLog: string;
}

export interface TavlaPublicState extends TavlaGameState {
  seats: { white: string | null; black: string | null };
  seatNames: { white: string | null; black: string | null };
  legalMoves: TavlaMove[];
}

export function createInitialTavlaPoints(): number[] {
  const pts = Array.from({ length: 24 }, () => 0);
  // Beyaz (23 -> 0): 24(idx23)=+2, 13(idx12)=+5, 8(idx7)=+3, 6(idx5)=+5
  pts[23] = 2;
  pts[12] = 5;
  pts[7] = 3;
  pts[5] = 5;
  // Siyah (0 -> 23): 1(idx0)=-2, 12(idx11)=-5, 17(idx16)=-3, 19(idx18)=-5
  pts[0] = -2;
  pts[11] = -5;
  pts[16] = -3;
  pts[18] = -5;
  return pts;
}

export function createInitialTavlaState(
  whiteName = 'Beyaz Oyuncu',
  blackName = 'Tavla Botu',
  vsBot = true,
  prevScore = { white: 0, black: 0 }
): TavlaGameState {
  return {
    phase: 'ROLLING',
    turn: 'white',
    dice: null,
    remainingDice: [],
    points: createInitialTavlaPoints(),
    bar: { white: 0, black: 0 },
    borneOff: { white: 0, black: 0 },
    winner: null,
    winPoints: 0,
    score: { ...prevScore },
    whiteName,
    blackName,
    vsBot,
    lastLog: `${whiteName} zar atıyor...`,
  };
}

function getOpponent(color: TavlaColor): TavlaColor {
  return color === 'white' ? 'black' : 'white';
}

function getColorName(state: TavlaGameState, color: TavlaColor): string {
  return color === 'white' ? state.whiteName : state.blackName;
}

function isOwnedOrOpenFor(points: readonly number[], idx: number, color: TavlaColor): boolean {
  const val = points[idx] ?? 0;
  if (color === 'white') {
    return val >= -1; // Boş, beyaz, veya tek siyah pul (kırılabilir)
  }
  return val <= 1; // Boş, siyah, veya tek beyaz pul (kırılabilir)
}

function hasAnyCheckersOutsideHome(state: TavlaGameState, color: TavlaColor): boolean {
  if (state.bar[color] > 0) return true;
  if (color === 'white') {
    for (let i = 6; i < 24; i += 1) {
      if ((state.points[i] ?? 0) > 0) return true;
    }
    return false;
  }
  for (let i = 0; i < 18; i += 1) {
    if ((state.points[i] ?? 0) < 0) return true;
  }
  return false;
}

function isLegalMoveForSingleDie(
  state: TavlaGameState,
  from: number | 'bar',
  die: number
): TavlaMove | null {
  const color = state.turn;
  const pts = state.points;

  if (state.bar[color] > 0 && from !== 'bar') {
    return null;
  }

  if (from === 'bar') {
    if (state.bar[color] <= 0) return null;
    const entryIdx = color === 'white' ? 24 - die : die - 1;
    if (entryIdx < 0 || entryIdx > 23) return null;
    if (!isOwnedOrOpenFor(pts, entryIdx, color)) return null;
    return { from: 'bar', to: entryIdx, die };
  }

  if (from < 0 || from > 23) return null;
  const countHere = pts[from] ?? 0;
  if (color === 'white' ? countHere <= 0 : countHere >= 0) {
    return null;
  }

  const target = color === 'white' ? from - die : from + die;
  if (target >= 0 && target <= 23) {
    if (!isOwnedOrOpenFor(pts, target, color)) return null;
    return { from, to: target, die };
  }

  // Pul toplama (bearing off)
  if (hasAnyCheckersOutsideHome(state, color)) {
    return null;
  }

  if (color === 'white') {
    if (target === -1) {
      return { from, to: 'off', die };
    }
    // Daha büyük zar yalnızca içeride ondan daha yüksek hane boşsa en uzaktaki pulu toplayabilir
    if (target < -1) {
      for (let i = from + 1; i <= 5; i += 1) {
        if ((pts[i] ?? 0) > 0) return null;
      }
      return { from, to: 'off', die };
    }
  } else {
    if (target === 24) {
      return { from, to: 'off', die };
    }
    if (target > 24) {
      for (let i = 18; i < from; i += 1) {
        if ((pts[i] ?? 0) < 0) return null;
      }
      return { from, to: 'off', die };
    }
  }

  return null;
}

export function getLegalTavlaMoves(state: TavlaGameState): TavlaMove[] {
  if (state.phase !== 'MOVING' || state.remainingDice.length === 0) return [];

  const color = state.turn;
  const uniqueDice = Array.from(new Set(state.remainingDice)).sort((a, b) => a - b);
  const moves: TavlaMove[] = [];

  if (state.bar[color] > 0) {
    for (const die of uniqueDice) {
      const m = isLegalMoveForSingleDie(state, 'bar', die);
      if (m) moves.push(m);
    }
    return moves;
  }

  for (let i = 0; i < 24; i += 1) {
    const val = state.points[i] ?? 0;
    if (color === 'white' ? val <= 0 : val >= 0) continue;
    for (const die of uniqueDice) {
      const m = isLegalMoveForSingleDie(state, i, die);
      if (m) moves.push(m);
    }
  }

  return moves;
}

export function rollTavlaDice(
  state: TavlaGameState,
  d1 = Math.floor(Math.random() * 6) + 1,
  d2 = Math.floor(Math.random() * 6) + 1
): TavlaGameState {
  if (state.phase !== 'ROLLING') return state;

  const die1 = Math.max(1, Math.min(6, Math.floor(d1)));
  const die2 = Math.max(1, Math.min(6, Math.floor(d2)));
  const remaining = die1 === die2 ? [die1, die1, die1, die1] : [die1, die2];

  const next: TavlaGameState = {
    ...state,
    phase: 'MOVING',
    dice: [die1, die2],
    remainingDice: remaining,
    points: [...state.points],
    bar: { ...state.bar },
    borneOff: { ...state.borneOff },
    score: { ...state.score },
  };

  const legal = getLegalTavlaMoves(next);
  if (legal.length === 0) {
    const prevName = getColorName(next, next.turn);
    const nextTurn = getOpponent(next.turn);
    const nextName = getColorName(next, nextTurn);
    return {
      ...next,
      phase: 'ROLLING',
      turn: nextTurn,
      remainingDice: [],
      lastLog: `${prevName} (${die1}-${die2}) oynayacak yer bulamadı — sıra ${nextName} oyuncusunda.`,
    };
  }

  next.lastLog = `${getColorName(next, next.turn)} ${die1}-${die2} attı.`;
  return next;
}

export function applyTavlaMove(
  state: TavlaGameState,
  move: TavlaMove
): { ok: true; state: TavlaGameState } | { ok: false; error: string } {
  if (state.phase !== 'MOVING') {
    return { ok: false, error: 'Önce zar atmalısınız.' };
  }

  const dieIdx = state.remainingDice.indexOf(move.die);
  if (dieIdx === -1) {
    return { ok: false, error: 'Bu zar kullanılamaz.' };
  }

  const verified = isLegalMoveForSingleDie(state, move.from, move.die);
  if (!verified || verified.to !== move.to) {
    return { ok: false, error: 'Geçersiz tavla hamlesi.' };
  }

  const color = state.turn;
  const opp = getOpponent(color);
  const points = [...state.points];
  const bar = { ...state.bar };
  const borneOff = { ...state.borneOff };
  const remainingDice = [...state.remainingDice];
  remainingDice.splice(dieIdx, 1);

  if (move.from === 'bar') {
    bar[color] -= 1;
  } else {
    points[move.from] = (points[move.from] ?? 0) + (color === 'white' ? -1 : 1);
  }

  let hitBlot = false;
  if (move.to === 'off') {
    borneOff[color] += 1;
  } else {
    const destVal = points[move.to] ?? 0;
    if (color === 'white') {
      if (destVal === -1) {
        points[move.to] = 1;
        bar.black += 1;
        hitBlot = true;
      } else {
        points[move.to] = destVal + 1;
      }
    } else {
      if (destVal === 1) {
        points[move.to] = -1;
        bar.white += 1;
        hitBlot = true;
      } else {
        points[move.to] = destVal - 1;
      }
    }
  }

  const next: TavlaGameState = {
    ...state,
    points,
    bar,
    borneOff,
    remainingDice,
    score: { ...state.score },
  };

  // Bitiş ve Mars kontrolü
  if (borneOff[color] >= 15) {
    const isMars = borneOff[opp] === 0;
    const ptsWon: 1 | 2 = isMars ? 2 : 1;
    next.phase = 'GAME_END';
    next.winner = color;
    next.winPoints = ptsWon;
    next.remainingDice = [];
    next.score[color] += ptsWon;
    next.lastLog = `${getColorName(next, color)} ${isMars ? 'MARS (+2) ile ' : ''}kazandı!`;
    return { ok: true, state: next };
  }

  // Sıradaki hamleler veya tur değişimi
  const moreMoves = remainingDice.length > 0 ? getLegalTavlaMoves(next) : [];
  if (remainingDice.length === 0 || moreMoves.length === 0) {
    const actorName = getColorName(next, color);
    const nextTurn = opp;
    const nextName = getColorName(next, nextTurn);
    next.phase = 'ROLLING';
    next.turn = nextTurn;
    next.remainingDice = [];
    next.lastLog = hitBlot
      ? `${actorName} pul kırdı! Sıra ${nextName} oyuncusunda.`
      : remainingDice.length > 0
        ? `${actorName} kalan zarı oynayamadı — sıra ${nextName} oyuncusunda.`
        : `Sıra ${nextName} oyuncusunda (zar atılıyor).`;
  } else if (hitBlot) {
    next.lastLog = `${getColorName(next, color)} pul kırdı!`;
  }

  return { ok: true, state: next };
}

/**
 * Tavla botu için akıllı hamle seçici:
 * Kırık pul varsa güvenli girişi, rakip açık pul kırmayı, kapı almayı ve toplamayı önceliklendirir.
 */
export function chooseTavlaAiMove(state: TavlaGameState): TavlaMove | null {
  const legal = getLegalTavlaMoves(state);
  if (legal.length === 0) return null;

  const color = state.turn;
  let best = legal[0]!;
  let bestScore = -Infinity;

  for (const m of legal) {
    let score = 0;

    if (m.from === 'bar') score += 40;
    if (m.to === 'off') {
      score += 55;
    } else {
      const destVal = state.points[m.to] ?? 0;
      const ownCountBefore = color === 'white' ? destVal : -destVal;
      const oppBlot = color === 'white' ? destVal === -1 : destVal === 1;

      if (oppBlot) score += 36; // Kırma!
      if (ownCountBefore === 1) score += 28; // Kapı (2+ pul)!
      if (ownCountBefore === 0 && !oppBlot) score -= 9; // Tek bırakma riski

      // Ev bölgesine yaklaşma bonusu
      const progress = color === 'white' ? 23 - m.to : m.to;
      score += progress * 0.45;
    }

    if (typeof m.from === 'number') {
      const srcVal = state.points[m.from] ?? 0;
      const srcOwn = color === 'white' ? srcVal : -srcVal;
      if (srcOwn === 2) score -= 12; // Hazır kapıyı bozma
      if (srcOwn === 1) score += 6; // Açık pulu kurtar
    }

    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }

  return best;
}
