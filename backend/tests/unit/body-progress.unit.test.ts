import { describe, expect, it } from 'vitest';
import { calculateBmi, computeBodyProgressAnalytics } from '../../src/services/progress.service';
import type { BodyProgressRecord } from '../../src/repositories/progress.repository';

function makeEntry(overrides: Partial<BodyProgressRecord> = {}): BodyProgressRecord {
  const now = new Date('2026-10-01T10:00:00Z');
  return {
    id: 'bp-1',
    branchId: 'branch-primary-001',
    memberId: 'mp-1',
    recordedAt: now,
    weightKg: 80,
    bodyFatPercent: null,
    chestCm: null,
    armCm: null,
    waistCm: null,
    notes: null,
    recordedBy: 'trainer-1',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('Body Progress Pure Analytics & BMI Calculation (Unit)', () => {
  it('returns null metrics when no measurements are recorded', () => {
    const summary = computeBodyProgressAnalytics([], 175);
    expect(summary.totalEntries).toBe(0);
    expect(summary.heightCm).toBe(175);
    expect(summary.weightKg).toBeNull();
    expect(summary.bmi).toBeNull();
    expect(summary.weightChange).toBeNull();
    expect(summary.vsPrevious.weightChange).toBeNull();
  });

  it('computes accurate BMI and leaves change deltas null on a single entry', () => {
    const summary = computeBodyProgressAnalytics([makeEntry({ weightKg: 75, bodyFatPercent: 18.2 })], 175);
    expect(summary.totalEntries).toBe(1);
    expect(summary.weightKg).toBe(75);
    expect(summary.bodyFatPercent).toBe(18.2);
    expect(summary.bmi).toBe(24.5);
    expect(summary.weightChange).toBeNull();
    expect(summary.vsPrevious.weightChange).toBeNull();
  });

  it('calculates delta vs first recorded entry and vs previous entry across multi-point measurements', () => {
    const entries: BodyProgressRecord[] = [
      makeEntry({
        id: 'bp-1',
        recordedAt: new Date('2026-09-01T10:00:00Z'),
        weightKg: 84.5,
        bodyFatPercent: 22.0,
        chestCm: 100.0,
        armCm: 36.0,
        waistCm: 92.0,
      }),
      makeEntry({
        id: 'bp-2',
        recordedAt: new Date('2026-10-01T10:00:00Z'),
        weightKg: 83.2,
        bodyFatPercent: null, // sparse check-in
        chestCm: 101.0,
        armCm: null,
        waistCm: 90.0,
      }),
      makeEntry({
        id: 'bp-3',
        recordedAt: new Date('2026-11-01T10:00:00Z'),
        weightKg: 82.1,
        bodyFatPercent: 19.8,
        chestCm: 102.0,
        armCm: 37.5,
        waistCm: 88.5,
      }),
    ];

    const summary = computeBodyProgressAnalytics(entries, 180);

    expect(summary.totalEntries).toBe(3);
    expect(summary.weightKg).toBe(82.1);
    expect(summary.bodyFatPercent).toBe(19.8);
    expect(summary.chestCm).toBe(102.0);
    expect(summary.armCm).toBe(37.5);
    expect(summary.waistCm).toBe(88.5);
    expect(summary.bmi).toBe(25.3);

    // vs first recorded entry
    expect(summary.weightChange).toBe(-2.4);
    expect(summary.bodyFatChange).toBe(-2.2);
    expect(summary.chestChange).toBe(2.0);
    expect(summary.armChange).toBe(1.5);
    expect(summary.waistChange).toBe(-3.5);
    expect(summary.bmiChange).toBe(-0.8); // 25.3 - 26.1

    // vs previous recorded entry
    expect(summary.vsPrevious.weightChange).toBe(-1.1);
    expect(summary.vsPrevious.bodyFatChange).toBe(-2.2);
    expect(summary.vsPrevious.chestChange).toBe(1.0);
    expect(summary.vsPrevious.armChange).toBe(1.5);
    expect(summary.vsPrevious.waistChange).toBe(-1.5);
  });

  it('guards calculateBmi cleanly when height or weight is invalid/missing', () => {
    expect(calculateBmi(80, null)).toBeNull();
    expect(calculateBmi(80, 0)).toBeNull();
    expect(calculateBmi(null, 175)).toBeNull();
  });
});
