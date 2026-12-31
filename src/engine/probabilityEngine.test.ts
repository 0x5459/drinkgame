import { describe, expect, it } from 'vitest';
import { INTENSITY_PROFILES, type IntensityId } from '../config/gameConfig';
import {
  computeHeartbeatBpm,
  createInitialRoundState,
  formatDrinkPenalty,
  passTurn,
  triggerAction,
  triggerBottleHoldTick,
} from './probabilityEngine';

// Deterministic xorshift32 PRNG for reproducible Monte Carlo validation
function createSeededRng(seed: number) {
  let x = seed >>> 0;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return (x >>> 0) / 4294967296;
  };
}

describe('Dynamic Probability Engine — Unit & Edge Cases', () => {
  it('enforces soft pity cap so rounds never stall indefinitely', () => {
    let state = createInitialRoundState('standard', 'fate', { randomStartHeat: false });
    const alwaysSafe = () => 0.9999;
    for (let i = 0; i < 12; i++) {
      state = triggerAction(state, { allowMutation: false }, alwaysSafe).state;
    }
    expect(state.currentProbability).toBeGreaterThanOrEqual(0.98);
    expect(state.currentProbability).toBeLessThanOrEqual(0.99);
  });

  it('supports Dare mode push-your-luck escalation and passTurn', () => {
    let state = createInitialRoundState('standard', 'dare', { randomStartHeat: false });
    const safeRng = () => 0.99;

    const first = triggerAction(state, { isGreed: false, allowMutation: false }, safeRng);
    expect(first.boomed).toBe(false);
    expect(first.state.phase).toBe('awaiting_pass');

    const probBeforeGreed = first.state.currentProbability;
    const greedy = triggerAction(first.state, { isGreed: true, allowMutation: false }, safeRng);
    expect(greedy.boomed).toBe(false);
    expect(greedy.state.currentProbability).toBeGreaterThan(probBeforeGreed + 0.06);
    expect(greedy.state.multiplierTier).toBeGreaterThanOrEqual(2);

    const passed = passTurn(greedy.state);
    expect(passed.phase).toBe('ready');
    expect(passed.greedPressesInTurn).toBe(0);
    // Accumulated pressure stays hot for the next player!
    expect(passed.currentProbability).toBe(greedy.state.currentProbability);
  });

  it('marks self-boom clearly when a greedy push explodes', () => {
    const safeRng = () => 0.99;
    const boomRng = () => 0.0;

    let state = createInitialRoundState('standard', 'dare', { randomStartHeat: false });
    state = triggerAction(state, { isGreed: false, allowMutation: false }, safeRng).state;
    const res = triggerAction(state, { isGreed: true, allowMutation: false }, boomRng);
    expect(res.boomed).toBe(true);
    expect(res.state.lastBoom?.wasGreedSelfBoom).toBe(true);
    expect(res.state.lastBoom?.headline).toBe('贪心自爆！');
  });

  it('handles continuous bottle hold ticks safely and can explode mid-hold', () => {
    const safeRng = () => 0.99;
    let state = createInitialRoundState('standard', 'dare', { randomStartHeat: false });
    state = triggerAction(state, { isGreed: false, allowMutation: false }, safeRng).state;
    const prob0 = state.currentProbability;

    const tick1 = triggerBottleHoldTick(state, safeRng);
    expect(tick1.boomed).toBe(false);
    expect(tick1.state.currentProbability).toBeGreaterThan(prob0);

    const tickBoom = triggerBottleHoldTick(tick1.state, () => 0.0);
    expect(tickBoom.boomed).toBe(true);
    expect(tickBoom.state.lastBoom?.wasGreedSelfBoom).toBe(true);
  });

  it('scales heartbeat BPM and formats drinking penalties accurately', () => {
    expect(computeHeartbeatBpm(0.05)).toBeLessThan(80);
    expect(computeHeartbeatBpm(0.95)).toBeGreaterThan(145);

    expect(formatDrinkPenalty(1, '半杯', false).primary).toBe('喝 半杯');
    expect(formatDrinkPenalty(2, '半杯', false).primary).toBe('喝整杯');
    expect(formatDrinkPenalty(3, '一口', true).extra).toContain('全员连坐');
  });
});

describe('Monte Carlo 10,000-Round Balance Simulation', () => {
  const RUNS = 10_000;

  (['chill', 'standard', 'wild'] as IntensityId[]).forEach((intensity) => {
    it(`meets target Expected Turns to Boom (ETB) for [${intensity}] across ${RUNS} rounds`, () => {
      const rng = createSeededRng(intensity === 'chill' ? 101 : intensity === 'standard' ? 202 : 303);
      const profile = INTENSITY_PROFILES[intensity];
      let totalSteps = 0;
      let maxSteps = 0;
      let firstHitBooms = 0;
      let multi2Plus = 0;
      let mutationTriggers = 0;

      for (let i = 0; i < RUNS; i++) {
        let state = createInitialRoundState(intensity, 'fate', { randomStartHeat: false });
        let steps = 0;
        while (state.phase !== 'boom' && steps < 30) {
          const out = triggerAction(state, { isGreed: false }, rng);
          steps += 1;
          if (out.triggeredMutation) mutationTriggers += 1;
          state = out.state;
        }
        expect(state.phase).toBe('boom');
        totalSteps += steps;
        if (steps > maxSteps) maxSteps = steps;
        if (steps === 1) firstHitBooms += 1;
        if ((state.lastBoom?.multiplierTier ?? 1) >= 2) multi2Plus += 1;
      }

      const avgSteps = totalSteps / RUNS;
      const [minEtb, maxEtb] = profile.targetEtbRange;
      console.log(
        `[Monte Carlo ${intensity}] ETB=${avgSteps.toFixed(2)} (target ${minEtb}~${maxEtb}) | maxSteps=${maxSteps} | 1stHit=${((firstHitBooms / RUNS) * 100).toFixed(1)}% | ×2+=${((multi2Plus / RUNS) * 100).toFixed(1)}% | mutations/round=${(mutationTriggers / RUNS).toFixed(2)}`
      );

      expect(avgSteps).toBeGreaterThanOrEqual(minEtb);
      expect(avgSteps).toBeLessThanOrEqual(maxEtb);
      expect(maxSteps).toBeLessThanOrEqual(profile.pityStep + 6);
    });
  });

  it('randomizes initial start heat in unlimited mode to remove seat-1 free pass', () => {
    const rng = createSeededRng(777);
    let minStart = 1;
    let maxStart = 0;
    let hotStarts = 0;
    for (let i = 0; i < 1000; i++) {
      const s = createInitialRoundState('standard', 'fate', {
        playerCount: null,
        randomStartHeat: true,
        rng,
      });
      minStart = Math.min(minStart, s.currentProbability);
      maxStart = Math.max(maxStart, s.currentProbability);
      if (s.isHotStart) hotStarts += 1;
    }
    expect(maxStart - minStart).toBeGreaterThan(0.18);
    expect(hotStarts).toBeGreaterThan(250);
  });

  ([2, 4, 6, 8] as const).forEach((N) => {
    it(`proves strict 1/${N} per-seat mathematical fairness for ${N} players (with randomStartHeat ON!) across 20,000 rounds`, () => {
      const EQUITY_RUNS = 20_000;
      const rng = createSeededRng(9000 + N * 13);
      const seatBooms = new Array<number>(N).fill(0);

      for (let i = 0; i < EQUITY_RUNS; i++) {
        let state = createInitialRoundState('standard', 'fate', {
          playerCount: N,
          randomStartHeat: true,
          rng,
        });
        let turn = 0;
        while (state.phase !== 'boom' && turn < 40) {
          const out = triggerAction(state, { isGreed: false }, rng);
          if (out.boomed) {
            seatBooms[turn % N] += 1;
          }
          state = out.state;
          turn += 1;
        }
        expect(state.phase).toBe('boom');
      }

      const expected = 1 / N;
      const rates = seatBooms.map((c) => c / EQUITY_RUNS);
      const maxSpread = Math.max(...rates) - Math.min(...rates);
      console.log(
        `[Equity Proof N=${N} + HotStart] expected=${(expected * 100).toFixed(2)}% | seats=[${rates
          .map((r) => `${(r * 100).toFixed(2)}%`)
          .join(', ')}] | maxSpread=${(maxSpread * 100).toFixed(2)}%`
      );

      for (const r of rates) {
        expect(Math.abs(r - expected)).toBeLessThan(0.014);
      }
    });
  });
});
