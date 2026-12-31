import {
  BOTTLE_HOLD_CONFIG,
  INTENSITY_PROFILES,
  MUTATIONS,
  PROB_LIMITS,
  type IntensityId,
  type MultiplierTier,
  type MutationId,
  type MutationMeta,
  type PlayMode,
} from '../config/gameConfig';

export type RngFn = () => number;

export interface BoomResult {
  probabilityAtBoom: number;
  stepAtBoom: number;
  multiplierTier: MultiplierTier;
  allCheers: boolean;
  wasGreedSelfBoom: boolean;
  wasFirstHitBoom: boolean;
  headline: string;
  subline: string;
}

export interface RoundState {
  intensity: IntensityId;
  mode: PlayMode;
  step: number;
  turnActions: number;
  greedPressesInTurn: number;
  greedAccumulated: number;
  mutationDelta: number;
  surgePendingReward: boolean;
  allCheersActive: boolean;
  cooldownUsedInRound: boolean;
  bonusMultiplierLevels: number;
  multiplierTier: MultiplierTier;
  currentProbability: number;
  activeMutation: MutationMeta | null;
  phase: 'ready' | 'awaiting_pass' | 'boom';
  safeStreak: number;
  highestSurvivedProb: number;
  lastBoom: BoomResult | null;
  lastActionWasSafe: boolean;
}

export interface ActionOutcome {
  state: RoundState;
  boomed: boolean;
  triggeredMutation: MutationMeta | null;
  checkedProbability: number;
}

export function clampProb(p: number): number {
  return Math.max(PROB_LIMITS.min, Math.min(PROB_LIMITS.max, p));
}

export function computeBaseCurve(intensity: IntensityId, step: number): number {
  const cfg = INTENSITY_PROFILES[intensity];
  const curve = cfg.baseProb + cfg.stepGrowth * Math.pow(Math.max(0, step), cfg.convexPower);
  const withPity = step >= cfg.pityStep ? Math.max(curve, PROB_LIMITS.pityFloor) : curve;
  return clampProb(withPity);
}

export function computeMultiplierTier(
  intensity: IntensityId,
  step: number,
  effectiveProb: number,
  bonusLevels: number
): MultiplierTier {
  const cfg = INTENSITY_PROFILES[intensity];
  let level = 1 + bonusLevels;
  if (step >= cfg.doubleStepThreshold) {
    level = Math.max(level, 2);
  }
  if (effectiveProb >= cfg.critProbThreshold) {
    level = Math.max(level, 3);
  }
  if (level >= 3) return 3;
  if (level === 2) return 2;
  return 1;
}

export function computeEffectiveProbability(
  intensity: IntensityId,
  step: number,
  greedAccumulated: number,
  mutationDelta: number
): number {
  const base = computeBaseCurve(intensity, step);
  return clampProb(base + greedAccumulated + mutationDelta);
}

export function createInitialRoundState(
  intensity: IntensityId = 'standard',
  mode: PlayMode = 'dare'
): RoundState {
  const currentProbability = computeEffectiveProbability(intensity, 0, 0, 0);
  return {
    intensity,
    mode,
    step: 0,
    turnActions: 0,
    greedPressesInTurn: 0,
    greedAccumulated: 0,
    mutationDelta: 0,
    surgePendingReward: false,
    allCheersActive: false,
    cooldownUsedInRound: false,
    bonusMultiplierLevels: 0,
    multiplierTier: 1,
    currentProbability,
    activeMutation: null,
    phase: 'ready',
    safeStreak: 0,
    highestSurvivedProb: 0,
    lastBoom: null,
    lastActionWasSafe: false,
  };
}

export function updateRoundSettings(
  state: RoundState,
  patch: { intensity?: IntensityId; mode?: PlayMode }
): RoundState {
  const intensity = patch.intensity ?? state.intensity;
  const mode = patch.mode ?? state.mode;
  if (state.phase === 'boom') {
    return createInitialRoundState(intensity, mode);
  }
  const currentProbability = computeEffectiveProbability(
    intensity,
    state.step,
    state.greedAccumulated,
    state.mutationDelta
  );
  const multiplierTier = computeMultiplierTier(
    intensity,
    state.step,
    currentProbability,
    state.bonusMultiplierLevels
  );
  const phase = mode === 'fate' && state.phase === 'awaiting_pass' ? 'ready' : state.phase;
  return {
    ...state,
    intensity,
    mode,
    currentProbability,
    multiplierTier,
    phase,
  };
}

function buildBoomResult(
  prob: number,
  step: number,
  multiplierTier: MultiplierTier,
  allCheers: boolean,
  wasGreedSelfBoom: boolean
): BoomResult {
  const wasFirstHitBoom = step === 0 && !wasGreedSelfBoom;
  let headline = '满杯引爆！';
  let subline = '天命所归，干了这杯！';

  if (wasGreedSelfBoom) {
    headline = '贪心自爆！';
    subline = '想坑下家，结果炸在自己手里！';
  } else if (wasFirstHitBoom) {
    headline = '一发入魂！';
    subline = `开局仅 ${Math.round(prob * 100)}% 都中，今日天选非酋！`;
  } else if (multiplierTier === 3) {
    headline = '临界大爆裂！';
    subline = '极限高压引爆，直接暴击满饮！';
  } else if (allCheers) {
    headline = '全场连坐！';
    subline = '高压共振，全桌举杯同饮！';
  } else if (prob >= 0.6) {
    headline = '高压炸裂！';
    subline = '顶到高危还是没躲过，痛快干杯！';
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

function maybeRollMutation(
  intensity: IntensityId,
  nextStep: number,
  currentProbBeforeMutation: number,
  alreadyAllCheers: boolean,
  cooldownUsed: boolean,
  rng: RngFn
): MutationId | null {
  if (nextStep < PROB_LIMITS.mutationMinStep) return null;
  const cfg = INTENSITY_PROFILES[intensity];
  if (rng() >= cfg.mutationChance) return null;

  const candidates: MutationId[] = ['surge', 'double_pour'];
  if (!cooldownUsed && currentProbBeforeMutation >= PROB_LIMITS.cooldownMinProb) {
    candidates.push('cooldown');
  }
  if (!alreadyAllCheers && currentProbBeforeMutation >= PROB_LIMITS.allCheersMinProb) {
    candidates.push('all_cheers');
  }

  const pick = Math.floor(rng() * candidates.length);
  return candidates[Math.min(pick, candidates.length - 1)];
}

export function triggerAction(
  state: RoundState,
  options: { isGreed?: boolean; allowMutation?: boolean } = {},
  rng: RngFn = Math.random
): ActionOutcome {
  if (state.phase === 'boom') {
    return {
      state,
      boomed: false,
      triggeredMutation: null,
      checkedProbability: state.currentProbability,
    };
  }

  const isGreed = Boolean(options.isGreed && state.mode === 'dare');
  const allowMutation = options.allowMutation ?? true;
  const cfg = INTENSITY_PROFILES[state.intensity];
  const checkedProbability = state.currentProbability;
  const roll = rng();

  if (roll < checkedProbability) {
    const boomMultiplier = computeMultiplierTier(
      state.intensity,
      state.step,
      checkedProbability,
      state.bonusMultiplierLevels + (isGreed ? 1 : 0)
    );
    const boom = buildBoomResult(
      checkedProbability,
      state.step,
      boomMultiplier,
      state.allCheersActive,
      isGreed
    );
    return {
      boomed: true,
      triggeredMutation: null,
      checkedProbability,
      state: {
        ...state,
        multiplierTier: boomMultiplier,
        phase: 'boom',
        lastBoom: boom,
        lastActionWasSafe: false,
      },
    };
  }

  // Survived!
  let nextStep = state.step + 1;
  let nextGreedAccum = state.greedAccumulated + (isGreed ? cfg.greedBonus : 0);
  let nextBonusLevels = state.bonusMultiplierLevels;
  if (state.surgePendingReward) {
    nextBonusLevels += 1;
  }
  if (isGreed) {
    nextBonusLevels += 1;
  }

  // Clear single-turn surge delta after surviving it
  let nextMutationDelta = 0;
  let nextSurgePending = false;
  let nextAllCheers = state.allCheersActive;
  let nextCooldownUsed = state.cooldownUsedInRound;
  let triggeredMutation: MutationMeta | null = null;

  const baseNextProb = computeEffectiveProbability(
    state.intensity,
    nextStep,
    nextGreedAccum,
    0
  );

  if (allowMutation) {
    const rolledMutation = maybeRollMutation(
      state.intensity,
      nextStep,
      baseNextProb,
      state.allCheersActive,
      state.cooldownUsedInRound,
      rng
    );
    if (rolledMutation) {
      triggeredMutation = MUTATIONS[rolledMutation];
      switch (rolledMutation) {
        case 'surge':
          nextMutationDelta = PROB_LIMITS.surgeDelta;
          nextSurgePending = true;
          break;
        case 'cooldown':
          nextStep = Math.max(1, nextStep - PROB_LIMITS.cooldownStepRollback);
          nextGreedAccum = Math.max(0, nextGreedAccum * 0.4);
          nextMutationDelta = 0;
          nextCooldownUsed = true;
          break;
        case 'double_pour':
          nextBonusLevels += 1;
          nextMutationDelta = PROB_LIMITS.doublePourDelta;
          break;
        case 'all_cheers':
          nextAllCheers = true;
          break;
      }
    }
  }

  const nextSafeStreak = state.safeStreak + 1;
  let nextProbability = computeEffectiveProbability(
    state.intensity,
    nextStep,
    nextGreedAccum,
    nextMutationDelta
  );
  // Hard total-streak pity cap so even with a cooldown, a round never drags out
  if (nextSafeStreak >= cfg.pityStep + 2) {
    nextProbability = Math.max(nextProbability, PROB_LIMITS.pityFloor);
  }
  const nextMultiplierTier = computeMultiplierTier(
    state.intensity,
    nextStep,
    nextProbability,
    nextBonusLevels
  );

  const nextPhase: RoundState['phase'] = state.mode === 'dare' ? 'awaiting_pass' : 'ready';

  return {
    boomed: false,
    triggeredMutation,
    checkedProbability,
    state: {
      ...state,
      step: nextStep,
      turnActions: state.turnActions + 1,
      greedPressesInTurn: isGreed ? state.greedPressesInTurn + 1 : 0,
      greedAccumulated: nextGreedAccum,
      mutationDelta: nextMutationDelta,
      surgePendingReward: nextSurgePending,
      allCheersActive: nextAllCheers,
      cooldownUsedInRound: nextCooldownUsed,
      bonusMultiplierLevels: nextBonusLevels,
      multiplierTier: nextMultiplierTier,
      currentProbability: nextProbability,
      activeMutation: triggeredMutation,
      phase: nextPhase,
      safeStreak: nextSafeStreak,
      highestSurvivedProb: Math.max(state.highestSurvivedProb, checkedProbability),
      lastActionWasSafe: true,
    },
  };
}

/**
 * Continuous hold-to-charge micro-tick for High-Pressure Sake Bottle in Dare mode.
 * Each extra hold tick raises risk and tests whether the bottle explodes in the player's fingers.
 */
export function triggerBottleHoldTick(
  state: RoundState,
  rng: RngFn = Math.random
): ActionOutcome {
  if (state.phase === 'boom') {
    return {
      state,
      boomed: false,
      triggeredMutation: null,
      checkedProbability: state.currentProbability,
    };
  }

  const checkedProbability = clampProb(
    state.currentProbability * BOTTLE_HOLD_CONFIG.tickRiskSlice
  );
  const roll = rng();

  if (roll < checkedProbability) {
    const boomMultiplier = computeMultiplierTier(
      state.intensity,
      state.step,
      state.currentProbability,
      state.bonusMultiplierLevels + 1
    );
    const boom = buildBoomResult(
      state.currentProbability,
      state.step,
      boomMultiplier,
      state.allCheersActive,
      true
    );
    return {
      boomed: true,
      triggeredMutation: null,
      checkedProbability: state.currentProbability,
      state: {
        ...state,
        multiplierTier: boomMultiplier,
        phase: 'boom',
        lastBoom: boom,
        lastActionWasSafe: false,
      },
    };
  }

  const nextGreedAccum = state.greedAccumulated + BOTTLE_HOLD_CONFIG.tickGreedBonus;
  const nextGreedPresses = state.greedPressesInTurn + 1;
  const nextBonusLevels =
    nextGreedPresses === 1 || nextGreedPresses === 3
      ? state.bonusMultiplierLevels + 1
      : state.bonusMultiplierLevels;

  const nextProbability = computeEffectiveProbability(
    state.intensity,
    state.step,
    nextGreedAccum,
    state.mutationDelta
  );
  const nextMultiplierTier = computeMultiplierTier(
    state.intensity,
    state.step,
    nextProbability,
    nextBonusLevels
  );

  return {
    boomed: false,
    triggeredMutation: null,
    checkedProbability: state.currentProbability,
    state: {
      ...state,
      greedPressesInTurn: nextGreedPresses,
      greedAccumulated: nextGreedAccum,
      bonusMultiplierLevels: nextBonusLevels,
      multiplierTier: nextMultiplierTier,
      currentProbability: nextProbability,
      highestSurvivedProb: Math.max(state.highestSurvivedProb, state.currentProbability),
      phase: 'awaiting_pass',
      lastActionWasSafe: true,
    },
  };
}

export function passTurn(state: RoundState): RoundState {
  if (state.phase === 'boom') return state;
  return {
    ...state,
    greedPressesInTurn: 0,
    phase: 'ready',
  };
}

export function computeHeartbeatBpm(probability: number): number {
  const clamped = Math.max(0, Math.min(1, probability));
  return Math.round(66 + clamped * 92);
}

export function getDangerLevel(probability: number): 'calm' | 'warm' | 'hot' | 'critical' {
  if (probability < 0.2) return 'calm';
  if (probability < 0.42) return 'warm';
  if (probability < 0.68) return 'hot';
  return 'critical';
}

export function formatDrinkPenalty(
  tier: MultiplierTier,
  baseUnit: string,
  allCheers: boolean
): { primary: string; badge: string; extra: string | null } {
  const cleanUnit = baseUnit.trim() || '一口';
  const badge = tier === 1 ? '×1 基准' : tier === 2 ? '×2 加倍' : '×3 暴击';
  let primary = `喝 ${cleanUnit}`;
  if (tier === 2) {
    primary = cleanUnit === '一口' ? '喝两口' : cleanUnit === '半杯' ? '喝整杯' : `${cleanUnit} ×2`;
  } else if (tier === 3) {
    primary = cleanUnit === '一口' ? '连喝三口' : `${cleanUnit} ×3 暴击`;
  }
  const extra = allCheers ? '🍻 全员连坐：其余每人陪饮一口' : null;
  return { primary, badge, extra };
}
