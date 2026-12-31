import {
  REVOLVER_CHAMBERS,
  type IntensityId,
  type MultiplierTier,
  type PlayMode,
  type PlayerCountOption,
} from '../config/gameConfig';
import type { BoomResult, RngFn } from './probabilityEngine';

export type DiscreteGameKind = 'revolver' | 'omikuji' | 'defuse';
export type PhysicalSlotStatus = 'intact_safe' | 'intact_boom' | 'used_safe' | 'used_boom';

export interface DiscretePoolState {
  kind: DiscreteGameKind;
  intensity: IntensityId;
  mode: PlayMode;
  playerCount: PlayerCountOption;
  randomStartHeat: boolean;
  /** True array of physical slots: chambers (6), bamboo sticks (N), or wires (N) */
  slots: PhysicalSlotStatus[];
  /** Current 12-o'clock index for revolver (0..5); null for free-pick games */
  activeSlotIndex: number;
  /** True at start of Revolver round until player spins the cylinder */
  needsSpin: boolean;
  totalSlots: number;
  intactCount: number;
  liveCount: number;
  /** Exact physical probability = liveCount / intactCount */
  currentProbability: number;
  safeStreak: number;
  greedPressesInTurn: number;
  bonusMultiplierLevels: number;
  multiplierTier: MultiplierTier;
  allCheersActive: boolean;
  isHotStart: boolean;
  highestSurvivedProb: number;
  phase: 'ready' | 'awaiting_pass' | 'boom';
  lastBoom: BoomResult | null;
}

export interface DiscretePickOutcome {
  state: DiscretePoolState;
  boomed: boolean;
  checkedProbability: number;
  resolvedSlotIndex: number;
  triggeredAllCheers: boolean;
}

function shuffleInPlace<T>(arr: T[], rng: RngFn): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function computeDiscreteMultiplier(
  safeStreak: number,
  prob: number,
  bonusLevels: number
): MultiplierTier {
  let lvl = 1 + bonusLevels;
  if (safeStreak >= 3 || prob >= 0.34) lvl = Math.max(lvl, 2);
  if (prob >= 0.5 || bonusLevels >= 2) lvl = Math.max(lvl, 3);
  return lvl >= 3 ? 3 : lvl === 2 ? 2 : 1;
}

function getSlotAndHazardSetup(
  kind: DiscreteGameKind,
  intensity: IntensityId,
  playerCount: PlayerCountOption,
  randomStartHeat: boolean,
  rng: RngFn
): { totalSlots: number; liveCount: number; isHotStart: boolean } {
  if (kind === 'revolver') {
    const totalSlots = REVOLVER_CHAMBERS; // Always a true 6-chamber brass revolver!
    let liveCount = intensity === 'wild' ? 2 : 1;
    let isHotStart = false;
    if (intensity === 'standard' && randomStartHeat && rng() < 0.28) {
      liveCount = 2;
      isHotStart = true;
    } else if (intensity === 'wild' && randomStartHeat && rng() < 0.25) {
      liveCount = 3;
      isHotStart = true;
    }
    return { totalSlots, liveCount, isHotStart };
  }

  // Omikuji (bamboo sticks) & Defuse (wires):
  // If playerCount N is set, slot count matches N (or 4 for N=2) so every seat has strict 1/N equity!
  if (playerCount !== null) {
    const totalSlots = playerCount === 2 ? 4 : Math.max(3, Math.min(10, playerCount));
    let liveCount = 1;
    let isHotStart = false;
    if (intensity === 'wild' && totalSlots >= 5) {
      liveCount = 2;
      isHotStart = true;
    } else if (randomStartHeat && totalSlots >= 6 && rng() < 0.25) {
      liveCount = 2;
      isHotStart = true;
    }
    return { totalSlots, liveCount, isHotStart };
  }

  // Unlimited players default physical counts
  const totalSlots = intensity === 'chill' ? 8 : intensity === 'wild' ? 5 : 6;
  let liveCount = intensity === 'wild' ? 2 : 1;
  let isHotStart = false;
  if (intensity === 'standard' && randomStartHeat && rng() < 0.28) {
    liveCount = 2;
    isHotStart = true;
  }
  return { totalSlots, liveCount, isHotStart };
}

export function createDiscretePoolState(
  kind: DiscreteGameKind,
  intensity: IntensityId = 'standard',
  mode: PlayMode = 'dare',
  options: {
    playerCount?: PlayerCountOption;
    randomStartHeat?: boolean;
    rng?: RngFn;
  } = {}
): DiscretePoolState {
  const playerCount = options.playerCount ?? null;
  const randomStartHeat = options.randomStartHeat ?? true;
  const rng = options.rng ?? Math.random;

  const { totalSlots, liveCount, isHotStart } = getSlotAndHazardSetup(
    kind,
    intensity,
    playerCount,
    randomStartHeat,
    rng
  );

  const slots: PhysicalSlotStatus[] = [];
  for (let i = 0; i < totalSlots; i++) {
    slots.push(i < liveCount ? 'intact_boom' : 'intact_safe');
  }
  shuffleInPlace(slots, rng);

  const currentProbability = liveCount / totalSlots;
  const multiplierTier = computeDiscreteMultiplier(0, currentProbability, 0);

  return {
    kind,
    intensity,
    mode,
    playerCount,
    randomStartHeat,
    slots,
    activeSlotIndex: 0,
    needsSpin: kind === 'revolver',
    totalSlots,
    intactCount: totalSlots,
    liveCount,
    currentProbability,
    safeStreak: 0,
    greedPressesInTurn: 0,
    bonusMultiplierLevels: 0,
    multiplierTier,
    allCheersActive: false,
    isHotStart,
    highestSurvivedProb: 0,
    phase: 'ready',
    lastBoom: null,
  };
}

/**
 * Reshuffles all remaining INTACT slots while preserving physical evidence of already-used empty slots!
 * For Revolver, also chooses a random intact chamber as the landing slot after inertial spin.
 */
export function spinDiscretePool(
  state: DiscretePoolState,
  rng: RngFn = Math.random
): DiscretePoolState {
  if (state.phase === 'boom') return state;
  const intactIndices: number[] = [];
  const intactValues: PhysicalSlotStatus[] = [];
  state.slots.forEach((status, idx) => {
    if (status === 'intact_safe' || status === 'intact_boom') {
      intactIndices.push(idx);
      intactValues.push(status);
    }
  });
  shuffleInPlace(intactValues, rng);
  const nextSlots = [...state.slots];
  intactIndices.forEach((slotIdx, i) => {
    nextSlots[slotIdx] = intactValues[i];
  });

  // For Revolver: align the starting index just BEFORE a random intact slot so the next +60deg index lands cleanly on an intact chamber
  let nextActiveIndex = state.activeSlotIndex;
  if (state.kind === 'revolver' && intactIndices.length > 0) {
    const pickedIntact = intactIndices[Math.floor(rng() * intactIndices.length)];
    // Position cylinder so pickedIntact is 1 slot counter-clockwise from 12 o'clock,
    // meaning the next clockwise +60deg trigger advance brings pickedIntact right under the firing pin!
    nextActiveIndex = (pickedIntact + state.totalSlots - 1) % state.totalSlots;
  }

  return {
    ...state,
    slots: nextSlots,
    activeSlotIndex: nextActiveIndex,
    needsSpin: false,
  };
}

/**
 * Returns the exact next clockwise intact chamber index for Revolver trigger advance.
 */
export function getNextRevolverChamber(state: DiscretePoolState): {
  targetSlot: number;
  clockwiseSteps: number;
} {
  const n = state.totalSlots;
  for (let step = 1; step <= n; step++) {
    const candidate = (state.activeSlotIndex + step) % n;
    const status = state.slots[candidate];
    if (status === 'intact_safe' || status === 'intact_boom') {
      return { targetSlot: candidate, clockwiseSteps: step };
    }
  }
  return { targetSlot: (state.activeSlotIndex + 1) % n, clockwiseSteps: 1 };
}

function buildPhysicalBoomResult(
  kind: DiscreteGameKind,
  prob: number,
  step: number,
  multiplierTier: MultiplierTier,
  allCheers: boolean,
  wasGreedSelfBoom: boolean
): BoomResult {
  const wasFirstHitBoom = step === 0 && !wasGreedSelfBoom;
  let headline = '命中红雷！';
  let subline = '天命已定，痛快干杯！';

  if (wasGreedSelfBoom) {
    headline = '贪心自爆！';
    subline = '想坑下家，结果砸在自己手里！';
  } else if (kind === 'revolver') {
    headline = wasFirstHitBoom ? '首枪走火！' : '实弹击发！';
    subline = wasFirstHitBoom
      ? `第一枪 ${Math.round(prob * 100)}% 直接中弹！`
      : '撞针砸中底火，干了这杯！';
  } else if (kind === 'omikuji') {
    headline = wasFirstHitBoom ? '一抽大凶！' : '抽中朱红签！';
    subline = '签尾见红「飲」字现，干杯！';
  } else if (kind === 'defuse') {
    headline = wasFirstHitBoom ? '一剪就炸！' : '剪中引爆线！';
    subline = '高压短路酒花喷涌，干了这杯！';
  }

  return {
    probabilityAtBoom: prob,
    stepAtBoom: step + 1,
    multiplierTier,
    allCheers,
    wasGreedSelfBoom,
    wasFirstHitBoom,
    headline,
    subline,
  };
}

/**
 * Resolves pulling a Revolver chamber, drawing an Omikuji stick, or cutting a Defuse wire.
 * Probability is strictly truth-bound to the exact physical slots: P = liveCount / intactCount.
 */
export function resolveDiscretePick(
  state: DiscretePoolState,
  slotIndex: number,
  options: { isGreed?: boolean } = {},
  rng: RngFn = Math.random
): DiscretePickOutcome {
  if (state.phase === 'boom') {
    return {
      state,
      boomed: false,
      checkedProbability: state.currentProbability,
      resolvedSlotIndex: slotIndex,
      triggeredAllCheers: false,
    };
  }

  const status = state.slots[slotIndex];
  if (status !== 'intact_safe' && status !== 'intact_boom') {
    return {
      state,
      boomed: false,
      checkedProbability: state.currentProbability,
      resolvedSlotIndex: slotIndex,
      triggeredAllCheers: false,
    };
  }

  const isGreed = Boolean(options.isGreed && state.mode === 'dare');
  const checkedProbability = state.liveCount / state.intactCount;
  const nextSlots = [...state.slots];

  if (status === 'intact_boom') {
    nextSlots[slotIndex] = 'used_boom';
    const boomTier = computeDiscreteMultiplier(
      state.safeStreak,
      checkedProbability,
      state.bonusMultiplierLevels + (isGreed ? 1 : 0)
    );
    const boom = buildPhysicalBoomResult(
      state.kind,
      checkedProbability,
      state.safeStreak,
      boomTier,
      state.allCheersActive,
      isGreed
    );
    return {
      boomed: true,
      checkedProbability,
      resolvedSlotIndex: slotIndex,
      triggeredAllCheers: false,
      state: {
        ...state,
        slots: nextSlots,
        activeSlotIndex: slotIndex,
        intactCount: Math.max(0, state.intactCount - 1),
        liveCount: Math.max(0, state.liveCount - 1),
        multiplierTier: boomTier,
        phase: 'boom',
        lastBoom: boom,
      },
    };
  }

  // Safe physical slot!
  nextSlots[slotIndex] = 'used_safe';
  const nextIntact = Math.max(1, state.intactCount - 1);
  const nextSafeStreak = state.safeStreak + 1;
  const nextBonusLevels = state.bonusMultiplierLevels + (isGreed ? 1 : 0);
  const nextProb = Math.min(1, state.liveCount / nextIntact);
  const nextMultiplierTier = computeDiscreteMultiplier(
    nextSafeStreak,
    nextProb,
    nextBonusLevels
  );

  // Probability-neutral party cheer alert at high danger (never distorts B/R!)
  let nextAllCheers = state.allCheersActive;
  let triggeredAllCheers = false;
  if (!nextAllCheers && nextProb >= 0.45 && rng() < 0.24) {
    nextAllCheers = true;
    triggeredAllCheers = true;
  }

  return {
    boomed: false,
    checkedProbability,
    resolvedSlotIndex: slotIndex,
    triggeredAllCheers,
    state: {
      ...state,
      slots: nextSlots,
      activeSlotIndex: slotIndex,
      intactCount: nextIntact,
      currentProbability: nextProb,
      safeStreak: nextSafeStreak,
      greedPressesInTurn: isGreed ? state.greedPressesInTurn + 1 : 0,
      bonusMultiplierLevels: nextBonusLevels,
      multiplierTier: nextMultiplierTier,
      allCheersActive: nextAllCheers,
      highestSurvivedProb: Math.max(state.highestSurvivedProb, checkedProbability),
      phase: state.mode === 'dare' ? 'awaiting_pass' : 'ready',
    },
  };
}

/**
 * Physical Dare sabotage action:
 * - Revolver: physically press +1 new brass bullet into a remaining safe chamber & re-spin!
 * - Omikuji: physically slip +1 new crimson stick into the shaker & rattle-shuffle!
 * Passes the terrifying upgraded prop directly to the next player with +1 drink multiplier!
 */
export function canAddPhysicalHazard(state: DiscretePoolState): boolean {
  if (state.phase === 'boom') return false;
  // Must keep at least 1 intact_safe slot so the next player isn't guaranteed 100% instant death from sabotage alone
  const intactSafeCount = state.slots.filter((s) => s === 'intact_safe').length;
  return intactSafeCount >= 2;
}

export function addPhysicalHazardAndPass(
  state: DiscretePoolState,
  rng: RngFn = Math.random
): DiscretePoolState {
  if (!canAddPhysicalHazard(state)) return passDiscreteTurn(state);

  const nextSlots = [...state.slots];
  const safeIdx = nextSlots.findIndex((s) => s === 'intact_safe');
  if (safeIdx === -1) return passDiscreteTurn(state);

  nextSlots[safeIdx] = 'intact_boom';
  const nextLiveCount = state.liveCount + 1;
  const nextBonusLevels = state.bonusMultiplierLevels + 1;
  const nextProb = Math.min(1, nextLiveCount / state.intactCount);
  const nextMultiplierTier = computeDiscreteMultiplier(
    state.safeStreak,
    nextProb,
    nextBonusLevels
  );

  const updated: DiscretePoolState = {
    ...state,
    slots: nextSlots,
    liveCount: nextLiveCount,
    currentProbability: nextProb,
    greedPressesInTurn: 0,
    bonusMultiplierLevels: nextBonusLevels,
    multiplierTier: nextMultiplierTier,
    phase: 'ready',
  };

  return spinDiscretePool(updated, rng);
}

export function passDiscreteTurn(state: DiscretePoolState): DiscretePoolState {
  if (state.phase === 'boom') return state;
  return {
    ...state,
    greedPressesInTurn: 0,
    phase: 'ready',
  };
}
