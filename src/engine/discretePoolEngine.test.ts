import { describe, expect, it } from 'vitest';
import {
  addPhysicalHazardAndPass,
  canAddPhysicalHazard,
  createDiscretePoolState,
  getNextRevolverChamber,
  resolveDiscretePick,
  spinDiscretePool,
} from './discretePoolEngine';

function createSeededRng(seed: number) {
  let x = seed >>> 0;
  return () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return (x >>> 0) / 4294967296;
  };
}

describe('Physical Discrete Pool Engine (Eye === Denominator B/R)', () => {
  it('strictly keeps Revolver probability equal to liveBullets / intactChambers', () => {
    const rng = createSeededRng(42);
    let state = createDiscretePoolState('revolver', 'standard', 'fate', {
      randomStartHeat: false,
      rng,
    });
    expect(state.totalSlots).toBe(6);
    expect(state.liveCount).toBe(1);
    expect(state.currentProbability).toBeCloseTo(1 / 6, 6);

    state = spinDiscretePool(state, rng);
    expect(state.needsSpin).toBe(false);

    while (state.phase !== 'boom') {
      const expectedProb = state.liveCount / state.intactCount;
      expect(state.currentProbability).toBeCloseTo(expectedProb, 6);
      const { targetSlot } = getNextRevolverChamber(state);
      const out = resolveDiscretePick(state, targetSlot, {}, rng);
      expect(out.checkedProbability).toBeCloseTo(expectedProb, 6);
      state = out.state;
    }
    expect(state.phase).toBe('boom');
  });

  it('allows Dare physical sabotage (loading extra bullet / red stick) while preserving used slots', () => {
    const rng = createSeededRng(108);
    let state = createDiscretePoolState('revolver', 'standard', 'dare', {
      randomStartHeat: false,
      rng,
    });
    state = spinDiscretePool(state, rng);

    // Pick a guaranteed safe chamber first
    const safeSlot = state.slots.findIndex((s) => s === 'intact_safe');
    const out = resolveDiscretePick(state, safeSlot, {}, rng);
    expect(out.boomed).toBe(false);
    expect(out.state.intactCount).toBe(5);
    expect(out.state.slots[safeSlot]).toBe('used_safe');
    expect(canAddPhysicalHazard(out.state)).toBe(true);

    const sabotaged = addPhysicalHazardAndPass(out.state, rng);
    expect(sabotaged.liveCount).toBe(2);
    expect(sabotaged.intactCount).toBe(5);
    expect(sabotaged.currentProbability).toBeCloseTo(2 / 5, 6);
    expect(sabotaged.slots[safeSlot]).toBe('used_safe'); // Fired dent stays visible!
    expect(sabotaged.multiplierTier).toBeGreaterThanOrEqual(2);
    expect(sabotaged.phase).toBe('ready');
  });

  it('proves strict 1/6 per-seat fairness for 6-chamber Brass Revolver over 20,000 rounds', () => {
    const RUNS = 20_000;
    const rng = createSeededRng(2026);
    const seatHits = [0, 0, 0, 0, 0, 0];

    for (let i = 0; i < RUNS; i++) {
      let state = createDiscretePoolState('revolver', 'standard', 'fate', {
        randomStartHeat: false,
        rng,
      });
      state = spinDiscretePool(state, rng);
      let turn = 0;
      while (state.phase !== 'boom' && turn < 6) {
        const { targetSlot } = getNextRevolverChamber(state);
        const out = resolveDiscretePick(state, targetSlot, {}, rng);
        if (out.boomed) seatHits[turn] += 1;
        state = out.state;
        turn += 1;
      }
    }

    const rates = seatHits.map((c) => c / RUNS);
    console.log(
      `[Revolver 6-Chamber Fairness] seats=[${rates.map((r) => `${(r * 100).toFixed(2)}%`).join(', ')}]`
    );
    for (const r of rates) {
      expect(Math.abs(r - 1 / 6)).toBeLessThan(0.012);
    }
  });

  it('proves strict 1/N per-seat fairness for Omikuji & Defuse with N=6 and N=8 players', () => {
    const RUNS = 15_000;
    for (const [kind, N] of [
      ['omikuji', 6],
      ['defuse', 8],
    ] as const) {
      const rng = createSeededRng(kind === 'omikuji' ? 3001 : 4001);
      const seatHits = new Array<number>(N).fill(0);

      for (let i = 0; i < RUNS; i++) {
        let state = createDiscretePoolState(kind, 'standard', 'fate', {
          playerCount: N,
          randomStartHeat: false,
          rng,
        });
        expect(state.totalSlots).toBe(N);
        let turn = 0;
        while (state.phase !== 'boom' && turn < N) {
          const intact = state.slots
            .map((s, idx) => (s === 'intact_safe' || s === 'intact_boom' ? idx : -1))
            .filter((idx) => idx >= 0);
          const pick = intact[Math.floor(rng() * intact.length)];
          const out = resolveDiscretePick(state, pick, {}, rng);
          if (out.boomed) seatHits[turn] += 1;
          state = out.state;
          turn += 1;
        }
      }

      const expected = 1 / N;
      const rates = seatHits.map((c) => c / RUNS);
      console.log(
        `[${kind} N=${N} Fairness] expected=${(expected * 100).toFixed(2)}% | seats=[${rates
          .map((r) => `${(r * 100).toFixed(2)}%`)
          .join(', ')}]`
      );
      for (const r of rates) {
        expect(Math.abs(r - expected)).toBeLessThan(0.014);
      }
    }
  });
});
