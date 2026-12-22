export type WorkoutSetType =
  | 'WARMUP'
  | 'WORKING'
  | 'DROP'
  | 'REST_PAUSE'
  | 'FAILURE'
  | 'TIMED'
  | 'CARDIO';

export type WorkoutWeightUnit = 'kg' | 'lb';

export type WorkoutRecordType =
  | 'BEST_WEIGHT'
  | 'BEST_1RM'
  | 'BEST_VOLUME'
  | 'BEST_REPS'
  | 'BEST_TIME';

export interface WorkoutSetInput {
  id?: string;
  exerciseId?: string | null;
  exerciseKey?: string;
  exerciseName: string;
  muscleGroup?: string | null;
  supersetGroup?: string | null;
  orderIndex?: number;
  setNumber: number;
  setType?: WorkoutSetType;
  weightKg?: number | null;
  unit?: WorkoutWeightUnit;
  reps?: number | null;
  repsPerSide?: boolean;
  durationSeconds?: number | null;
  distanceMeters?: number | null;
  speedKph?: number | null;
  inclinePct?: number | null;
  rpe?: number | null;
  rir?: number | null;
  completed?: boolean;
  completedAt?: string | Date | null;
  notes?: string | null;
}

export interface Estimated1RMResult {
  epley: number;
  brzycki: number;
  lombardi: number;
  avg: number;
  min: number;
  max: number;
}

export interface PersonalRecordCandidate {
  exerciseId: string | null;
  exerciseKey: string;
  exerciseName: string;
  recordType: WorkoutRecordType;
  value: number;
  weightKg: number | null;
  reps: number | null;
  sessionId: string;
  achievedAt: Date;
}

export interface SessionForPrRecompute {
  id: string;
  status: string;
  startedAt: Date;
  sets: Array<{
    id: string;
    exerciseId?: string | null;
    exerciseKey?: string;
    exerciseName: string;
    setType: string;
    weightKg?: number | null;
    reps?: number | null;
    repsPerSide?: boolean;
    durationSeconds?: number | null;
    completed: boolean;
  }>;
}

export const LB_TO_KG = 0.45359237;

export function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

export function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

export function normalizeExerciseKey(exerciseName: string): string {
  return String(exerciseName || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\b\d+\s*[x×]\s*[\d\-+]+\b/gi, ' ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'exercise';
}

export function toKg(value: number, unit: WorkoutWeightUnit = 'kg'): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return unit === 'lb' ? round2(value * LB_TO_KG) : round2(value);
}

export function estimate1RM(weightKg: number, reps: number): Estimated1RMResult {
  if (!Number.isFinite(weightKg) || weightKg <= 0 || !Number.isFinite(reps) || reps <= 0) {
    return { epley: 0, brzycki: 0, lombardi: 0, avg: 0, min: 0, max: 0 };
  }
  const safeReps = Math.min(36, Math.max(1, Math.round(reps)));
  if (safeReps === 1) {
    const exact = round1(weightKg);
    return { epley: exact, brzycki: exact, lombardi: exact, avg: exact, min: exact, max: exact };
  }
  const epley = weightKg * (1 + safeReps / 30);
  const brzycki = weightKg / (1.0278 - 0.0278 * safeReps);
  const lombardi = weightKg * Math.pow(safeReps, 0.1);
  const values = [epley, brzycki, lombardi];
  return {
    epley: round1(epley),
    brzycki: round1(brzycki),
    lombardi: round1(lombardi),
    avg: round1((epley + brzycki + lombardi) / 3),
    min: round1(Math.min(...values)),
    max: round1(Math.max(...values)),
  };
}

export function computeSetVolumeKg(set: {
  setType?: string | null;
  weightKg?: number | null;
  reps?: number | null;
  repsPerSide?: boolean;
  completed?: boolean;
}): number {
  if (!set.completed) return 0;
  if (set.setType === 'WARMUP' || set.setType === 'CARDIO' || set.setType === 'TIMED') {
    return 0;
  }
  const weight = Number(set.weightKg ?? 0);
  const reps = Number(set.reps ?? 0);
  if (!Number.isFinite(weight) || !Number.isFinite(reps) || weight <= 0 || reps <= 0) {
    return 0;
  }
  const effectiveReps = set.repsPerSide ? reps * 2 : reps;
  return weight * effectiveReps;
}

export function computeSessionTotals(
  sets: Array<{
    setType?: string | null;
    weightKg?: number | null;
    reps?: number | null;
    repsPerSide?: boolean;
    completed?: boolean;
  }>
): { totalVolumeKg: number; totalSets: number; completedSets: number } {
  let volume = 0;
  let completedSets = 0;
  for (const s of sets) {
    if (s.completed) completedSets += 1;
    volume += computeSetVolumeKg(s);
  }
  return {
    totalVolumeKg: round1(volume),
    totalSets: sets.length,
    completedSets,
  };
}

/**
 * Recomputes personal records chronologically across all COMPLETED sessions for a member.
 * Returns the latest record map AND the exact set IDs that achieved a new PR when logged.
 */
export function recomputePersonalRecordsAndFlags(sessions: SessionForPrRecompute[]): {
  records: PersonalRecordCandidate[];
  prSetIds: Set<string>;
} {
  const ordered = sessions
    .filter((s) => s.status === 'COMPLETED')
    .slice()
    .sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime() || a.id.localeCompare(b.id));

  const bestMap = new Map<string, PersonalRecordCandidate>();
  const prSetIds = new Set<string>();

  const consider = (
    setId: string,
    candidate: PersonalRecordCandidate
  ): void => {
    if (!Number.isFinite(candidate.value) || candidate.value <= 0) return;
    const mapKey = `${candidate.exerciseKey}::${candidate.recordType}`;
    const existing = bestMap.get(mapKey);
    if (!existing || candidate.value > existing.value) {
      bestMap.set(mapKey, candidate);
      // Mark as PR when it beats a previous best OR establishes the first completed benchmark
      if (existing || ordered.length > 0) {
        prSetIds.add(setId);
      }
    }
  };

  for (const session of ordered) {
    for (const set of session.sets) {
      if (!set.completed || set.setType === 'WARMUP') continue;
      const exerciseKey = set.exerciseKey || normalizeExerciseKey(set.exerciseName);
      const base = {
        exerciseId: set.exerciseId ?? null,
        exerciseKey,
        exerciseName: set.exerciseName,
        sessionId: session.id,
        achievedAt: session.startedAt,
      };

      const weight = Number(set.weightKg ?? 0);
      const reps = Number(set.reps ?? 0);
      const duration = Number(set.durationSeconds ?? 0);

      if (set.setType === 'TIMED') {
        if (duration > 0) {
          consider(set.id, {
            ...base,
            recordType: 'BEST_TIME',
            value: Math.round(duration),
            weightKg: weight > 0 ? round2(weight) : null,
            reps: null,
          });
        }
        continue;
      }

      if (set.setType === 'CARDIO') {
        if (duration > 0) {
          consider(set.id, {
            ...base,
            recordType: 'BEST_TIME',
            value: Math.round(duration),
            weightKg: null,
            reps: null,
          });
        }
        continue;
      }

      if (weight > 0 && reps > 0) {
        consider(set.id, {
          ...base,
          recordType: 'BEST_WEIGHT',
          value: round2(weight),
          weightKg: round2(weight),
          reps,
        });
        const est = estimate1RM(weight, reps).avg;
        consider(set.id, {
          ...base,
          recordType: 'BEST_1RM',
          value: round1(est),
          weightKg: round2(weight),
          reps,
        });
        const vol = round1(computeSetVolumeKg(set));
        consider(set.id, {
          ...base,
          recordType: 'BEST_VOLUME',
          value: vol,
          weightKg: round2(weight),
          reps,
        });
      }

      if (reps > 0) {
        consider(set.id, {
          ...base,
          recordType: 'BEST_REPS',
          value: reps,
          weightKg: weight > 0 ? round2(weight) : null,
          reps,
        });
      }
    }
  }

  return {
    records: Array.from(bestMap.values()),
    prSetIds,
  };
}
