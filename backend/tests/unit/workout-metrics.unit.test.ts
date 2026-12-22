import { describe, expect, it } from 'vitest';
import {
  computeSessionTotals,
  computeSetVolumeKg,
  estimate1RM,
  normalizeExerciseKey,
  recomputePersonalRecordsAndFlags,
  toKg,
} from '../../src/utils/workout-metrics';

describe('workout-metrics unit tests', () => {
  it('normalizes exercise names consistently into keys', () => {
    expect(normalizeExerciseKey('Barbell Bench Press - 3x10')).toBe('barbell-bench-press');
    expect(normalizeExerciseKey('Dumbbell Curl (Strict)')).toBe('dumbbell-curl');
    expect(normalizeExerciseKey('   ')).toBe('exercise');
  });

  it('converts pounds to kilograms accurately', () => {
    expect(toKg(100, 'kg')).toBe(100);
    expect(toKg(100, 'lb')).toBeCloseTo(45.36, 2);
    expect(toKg(-5, 'lb')).toBe(0);
  });

  it('computes 1RM formula spread safely without asymptote blowup', () => {
    expect(estimate1RM(100, 1)).toEqual({
      epley: 100,
      brzycki: 100,
      lombardi: 100,
      avg: 100,
      min: 100,
      max: 100,
    });
    const five = estimate1RM(100, 5);
    expect(five.avg).toBeGreaterThan(110);
    expect(five.max).toBeGreaterThanOrEqual(five.min);
    const highReps = estimate1RM(60, 50);
    expect(Number.isFinite(highReps.brzycki)).toBe(true);
    expect(highReps.brzycki).toBeGreaterThan(0);
  });

  it('excludes warm-up, cardio, and incomplete sets from working volume and doubles per-side reps', () => {
    expect(
      computeSetVolumeKg({ setType: 'WARMUP', weightKg: 60, reps: 10, completed: true })
    ).toBe(0);
    expect(
      computeSetVolumeKg({ setType: 'CARDIO', weightKg: 0, reps: 0, completed: true })
    ).toBe(0);
    expect(
      computeSetVolumeKg({ setType: 'WORKING', weightKg: 100, reps: 5, completed: false })
    ).toBe(0);
    expect(
      computeSetVolumeKg({ setType: 'WORKING', weightKg: 20, reps: 10, repsPerSide: true, completed: true })
    ).toBe(400);

    expect(
      computeSessionTotals([
        { setType: 'WARMUP', weightKg: 40, reps: 10, completed: true },
        { setType: 'WORKING', weightKg: 80, reps: 8, completed: true },
        { setType: 'WORKING', weightKg: 80, reps: 8, completed: false },
      ])
    ).toEqual({
      totalVolumeKg: 640,
      totalSets: 3,
      completedSets: 2,
    });
  });

  it('recomputes personal records chronologically and drops records when top session is removed', () => {
    const s1 = {
      id: 'sess-1',
      status: 'COMPLETED',
      startedAt: new Date('2026-12-01T10:00:00Z'),
      sets: [
        {
          id: 'w1',
          exerciseKey: 'bench-press',
          exerciseName: 'Bench Press',
          setType: 'WARMUP',
          weightKg: 120,
          reps: 5,
          completed: true,
        },
        {
          id: 's1-a',
          exerciseKey: 'bench-press',
          exerciseName: 'Bench Press',
          setType: 'WORKING',
          weightKg: 80,
          reps: 5,
          completed: true,
        },
      ],
    };
    const s2 = {
      id: 'sess-2',
      status: 'COMPLETED',
      startedAt: new Date('2026-12-05T10:00:00Z'),
      sets: [
        {
          id: 's2-a',
          exerciseKey: 'bench-press',
          exerciseName: 'Bench Press',
          setType: 'WORKING',
          weightKg: 100,
          reps: 3,
          completed: true,
        },
        {
          id: 's2-plank',
          exerciseKey: 'plank',
          exerciseName: 'Plank',
          setType: 'TIMED',
          durationSeconds: 90,
          completed: true,
        },
      ],
    };

    const full = recomputePersonalRecordsAndFlags([s1, s2]);
    const benchBest = full.records.find(
      (r) => r.exerciseKey === 'bench-press' && r.recordType === 'BEST_WEIGHT'
    );
    expect(benchBest?.value).toBe(100);
    expect(full.prSetIds.has('w1')).toBe(false); // warmup excluded
    expect(full.prSetIds.has('s2-a')).toBe(true);
    expect(
      full.records.find((r) => r.exerciseKey === 'plank' && r.recordType === 'BEST_TIME')?.value
    ).toBe(90);

    const afterDelete = recomputePersonalRecordsAndFlags([s1]);
    expect(
      afterDelete.records.find(
        (r) => r.exerciseKey === 'bench-press' && r.recordType === 'BEST_WEIGHT'
      )?.value
    ).toBe(80);
  });
});
