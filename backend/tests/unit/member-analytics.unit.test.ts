import { describe, expect, it } from 'vitest';
import { computeMemberProgressSummary } from '../../src/utils/member-analytics';

describe('member-analytics unit tests', () => {
  it('computes streaks, 30d delta, heatmap, recovery states, and awards deterministically', () => {
    const now = new Date('2026-12-26T10:00:00Z');
    const yesterday = new Date('2026-12-25T10:00:00Z');
    const tenDaysAgo = new Date('2026-12-16T10:00:00Z');

    const result = computeMemberProgressSummary({
      now,
      sessions: [
        {
          id: 's1',
          title: 'Push',
          startedAt: now,
          durationSeconds: 3600,
          totalVolumeKg: 4000,
          completedSets: 12,
          status: 'COMPLETED',
          sets: [
            { exerciseName: 'Barbell Bench Press', muscleGroup: 'Chest', setType: 'WORKING', weightKg: 80, reps: 8, completed: true, isPr: true },
          ],
        },
        {
          id: 's2',
          title: 'Legs',
          startedAt: yesterday,
          durationSeconds: 2700,
          totalVolumeKg: 6500,
          completedSets: 14,
          status: 'COMPLETED',
          sets: [
            { exerciseName: 'Back Squat', muscleGroup: 'Legs', setType: 'WORKING', weightKg: 100, reps: 5, completed: true, isPr: false },
          ],
        },
        {
          id: 's3',
          title: 'Pull',
          startedAt: tenDaysAgo,
          durationSeconds: 3000,
          totalVolumeKg: 3500,
          completedSets: 10,
          status: 'COMPLETED',
          sets: [
            { exerciseName: 'Barbell Row', muscleGroup: 'Back', setType: 'WORKING', weightKg: 70, reps: 10, completed: true, isPr: false },
          ],
        },
      ],
      prs: [
        { exerciseKey: 'barbell-bench-press', exerciseName: 'Barbell Bench Press', recordType: 'BEST_WEIGHT', value: 80, achievedAt: now },
      ],
      attendance: [],
      bodyProgress: [
        { recordedAt: '2026-12-01', weightKg: 78 },
        { recordedAt: '2026-12-26', weightKg: 76.5 },
      ],
      preferences: {
        planMode: 'WEEKLY',
        weeklyGoalDays: 3,
        restDefaultSeconds: 90,
        preferredUnit: 'kg',
        effortMode: 'RIR',
        goalWeightKg: 74,
      },
    });

    expect(result.streakDays).toBe(2);
    expect(result.totals.sessions).toBe(3);
    expect(result.totals.tonnes).toBe(14);
    expect(result.heatmap).toHaveLength(84);
    expect(result.muscles.recovery.chest.state).toBe('fatigued');
    expect(result.muscles.untrained).toContain('calves');
    expect(result.weightTrend.latestWeightKg).toBe(76.5);
    expect(result.awards.find((a) => a.id === 'first-step')?.earned).toBe(true);
    expect(result.awards.find((a) => a.id === 'ten-tonnes')?.earned).toBe(true);
    expect(result.level).toBeGreaterThanOrEqual(2);
  });
});
