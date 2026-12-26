import { round1 } from './workout-metrics';

export interface SummarySessionInput {
  id: string;
  title: string;
  routineDayName?: string | null;
  startedAt: Date;
  durationSeconds: number;
  totalVolumeKg: number;
  completedSets: number;
  status: string;
  sets: Array<{
    exerciseName: string;
    exerciseKey?: string;
    muscleGroup?: string | null;
    setType: string;
    weightKg?: number | null;
    reps?: number | null;
    completed: boolean;
    isPr?: boolean;
  }>;
}

export interface SummaryPrInput {
  id?: string;
  exerciseKey: string;
  exerciseName: string;
  recordType: string;
  value: number;
  achievedAt: Date;
}

export interface SummaryAttendanceInput {
  date?: Date | string;
  checkIn?: Date | string;
}

export interface SummaryBodyInput {
  recordedAt: Date | string;
  weightKg: number;
}

export interface SummaryPreferencesInput {
  planMode: string;
  weeklyGoalDays: number;
  restDefaultSeconds: number;
  preferredUnit: string;
  effortMode: string;
  goalWeightKg?: number | null;
}

export interface MemberAward {
  id: string;
  title: string;
  description: string;
  tier: 'BRONZE' | 'SILVER' | 'GOLD';
  earned: boolean;
  progress: number;
  target: number;
}

const MUSCLE_NORMALIZE: Record<string, string> = {
  chest: 'chest',
  pectorals: 'chest',
  pecs: 'chest',
  back: 'upper-back',
  lats: 'upper-back',
  'upper back': 'upper-back',
  'upper-back': 'upper-back',
  'lower back': 'lower-back',
  'lower-back': 'lower-back',
  traps: 'trapezius',
  trapezius: 'trapezius',
  shoulders: 'deltoids',
  delts: 'deltoids',
  deltoids: 'deltoids',
  biceps: 'biceps',
  triceps: 'triceps',
  forearms: 'forearm',
  forearm: 'forearm',
  abs: 'abs',
  core: 'abs',
  obliques: 'obliques',
  glutes: 'gluteal',
  gluteal: 'gluteal',
  quads: 'quadriceps',
  quadriceps: 'quadriceps',
  legs: 'quadriceps',
  hamstrings: 'hamstring',
  hamstring: 'hamstring',
  calves: 'calves',
  calf: 'calves',
  'full body': 'quadriceps',
};

const KEYWORD_MUSCLE_MAP: Array<[RegExp, string[]]> = [
  [/bench|chest|fly|pec|push[\s-]?up|dip/i, ['chest', 'triceps', 'deltoids']],
  [/row|pull[\s-]?up|pulldown|lat|chin[\s-]?up/i, ['upper-back', 'biceps']],
  [/deadlift|rdl|good morning/i, ['hamstring', 'gluteal', 'lower-back', 'trapezius']],
  [/squat|leg press|lunge|leg ext/i, ['quadriceps', 'gluteal']],
  [/leg curl|hamstring/i, ['hamstring']],
  [/calf/i, ['calves']],
  [/overhead|shoulder press|ohp|lateral raise|arnold|front raise/i, ['deltoids', 'triceps']],
  [/shrug/i, ['trapezius']],
  [/curl/i, ['biceps', 'forearm']],
  [/tricep|pushdown|skull/i, ['triceps']],
  [/plank|crunch|sit[\s-]?up|leg raise|ab\b/i, ['abs']],
  [/twist|woodchop|side bend/i, ['obliques', 'abs']],
  [/hip thrust|glute bridge/i, ['gluteal', 'hamstring']],
];

const CORE_MUSCLES = [
  'chest',
  'upper-back',
  'deltoids',
  'biceps',
  'triceps',
  'abs',
  'quadriceps',
  'hamstring',
  'gluteal',
  'calves',
  'lower-back',
  'trapezius',
];

function inferMuscleSlugs(muscleGroup?: string | null, exerciseName?: string): string[] {
  const results = new Set<string>();
  const mg = String(muscleGroup || '').trim().toLowerCase();
  if (mg && MUSCLE_NORMALIZE[mg]) {
    results.add(MUSCLE_NORMALIZE[mg]);
  }
  const name = String(exerciseName || '');
  for (const [rx, slugs] of KEYWORD_MUSCLE_MAP) {
    if (rx.test(name)) {
      for (const s of slugs) results.add(s);
    }
  }
  if (results.size === 0 && mg) {
    results.add(mg.replace(/\s+/g, '-'));
  }
  return Array.from(results);
}

export function toIstDateKey(d: Date): string {
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const shifted = new Date(d.getTime() + istOffsetMs);
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, '0')}-${String(
    shifted.getUTCDate()
  ).padStart(2, '0')}`;
}

function getCurrentMondayStartIst(now: Date): Date {
  const istOffsetMs = 5.5 * 60 * 60 * 1000;
  const shifted = new Date(now.getTime() + istOffsetMs);
  const dow = shifted.getUTCDay(); // 0=Sun..6=Sat
  const diffToMon = dow === 0 ? -6 : 1 - dow;
  const monUtc = Date.UTC(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate() + diffToMon
  );
  return new Date(monUtc - istOffsetMs);
}

export function computeMemberProgressSummary(params: {
  sessions: SummarySessionInput[];
  prs: SummaryPrInput[];
  attendance: SummaryAttendanceInput[];
  bodyProgress: SummaryBodyInput[];
  preferences: SummaryPreferencesInput;
  now?: Date;
}) {
  const now = params.now ?? new Date();
  const completed = params.sessions.filter((s) => s.status === 'COMPLETED');
  const prefs = params.preferences;

  const activeDayKeys = new Set<string>();
  const workoutDayKeys = new Set<string>();
  const volumeByDayKey = new Map<string, number>();

  let totalSets = 0;
  let totalSeconds = 0;
  let totalVolumeKg = 0;

  const ms30d = 30 * 86_400_000;
  const ms14d = 14 * 86_400_000;
  const start30d = now.getTime() - ms30d;
  const start60d = now.getTime() - 2 * ms30d;
  const start14d = now.getTime() - ms14d;

  let volume30dKg = 0;
  let volumePrev30dKg = 0;

  const muscleVolume30d: Record<string, number> = {};
  const muscleLastTrainedMs: Record<string, number> = {};
  const trained14d = new Set<string>();

  for (const s of completed) {
    const dt = s.startedAt instanceof Date ? s.startedAt : new Date(s.startedAt);
    const ts = dt.getTime();
    const key = toIstDateKey(dt);
    activeDayKeys.add(key);
    workoutDayKeys.add(key);
    volumeByDayKey.set(key, (volumeByDayKey.get(key) ?? 0) + (s.totalVolumeKg || 0));

    totalSets += s.completedSets || 0;
    totalSeconds += s.durationSeconds || 0;
    totalVolumeKg += s.totalVolumeKg || 0;

    if (ts >= start30d) {
      volume30dKg += s.totalVolumeKg || 0;
    } else if (ts >= start60d) {
      volumePrev30dKg += s.totalVolumeKg || 0;
    }

    for (const set of s.sets || []) {
      if (!set.completed || set.setType === 'WARMUP') continue;
      const slugs = inferMuscleSlugs(set.muscleGroup, set.exerciseName);
      for (const slug of slugs) {
        if (ts >= start30d) {
          muscleVolume30d[slug] = (muscleVolume30d[slug] ?? 0) + 1;
        }
        if (ts >= start14d) {
          trained14d.add(slug);
        }
        if (!muscleLastTrainedMs[slug] || ts > muscleLastTrainedMs[slug]) {
          muscleLastTrainedMs[slug] = ts;
        }
      }
    }
  }

  for (const a of params.attendance) {
    const raw = a.date ?? a.checkIn;
    if (!raw) continue;
    const d = raw instanceof Date ? raw : new Date(raw);
    if (!Number.isNaN(d.getTime())) {
      activeDayKeys.add(toIstDateKey(d));
    }
  }

  // Current streak (consecutive days ending today or yesterday)
  let streakDays = 0;
  const cursor = new Date(now);
  if (!activeDayKeys.has(toIstDateKey(cursor))) {
    cursor.setTime(cursor.getTime() - 86_400_000);
  }
  while (activeDayKeys.has(toIstDateKey(cursor)) && streakDays < 365) {
    streakDays += 1;
    cursor.setTime(cursor.getTime() - 86_400_000);
  }

  // Current week strip (Mon..Sun IST)
  const monStart = getCurrentMondayStartIst(now);
  const weekLabels = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  const weekKeys = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  const weekStrip = weekLabels.map((label, idx) => {
    const dayDate = new Date(monStart.getTime() + idx * 86_400_000);
    const key = toIstDateKey(dayDate);
    return {
      label,
      dayKey: weekKeys[idx],
      dateKey: key,
      trained: workoutDayKeys.has(key) || activeDayKeys.has(key),
      hasWorkout: workoutDayKeys.has(key),
      isToday: key === toIstDateKey(now),
      isFuture: dayDate.getTime() > now.getTime() + 12 * 3600_000,
    };
  });

  const weekStartMs = monStart.getTime();
  const weekSessions = completed.filter((s) => {
    const dt = s.startedAt instanceof Date ? s.startedAt : new Date(s.startedAt);
    return dt.getTime() >= weekStartMs;
  });
  const weekVolumeKg = round1(weekSessions.reduce((acc, s) => acc + (s.totalVolumeKg || 0), 0));
  const weekSets = weekSessions.reduce((acc, s) => acc + (s.completedSets || 0), 0);
  const weekPrs = weekSessions.reduce(
    (acc, s) => acc + s.sets.filter((st) => st.completed && st.isPr).length,
    0
  );
  const weekDaysTrained = weekStrip.filter((d) => d.trained).length;

  // 12-week heatmap (84 days)
  const heatmap = Array.from({ length: 84 }, (_, idx) => {
    const d = new Date(now.getTime() - (83 - idx) * 86_400_000);
    const key = toIstDateKey(d);
    const vol = round1(volumeByDayKey.get(key) ?? 0);
    const active = activeDayKeys.has(key);
    const level = !active ? 0 : vol >= 5000 ? 4 : vol >= 2500 ? 3 : vol > 0 ? 2 : 1;
    return { date: key, active, volumeKg: vol, level };
  });

  // 30-day volume sparkline (10 buckets of 3 days)
  const volumeSparkline = Array.from({ length: 10 }, (_, idx) => {
    const bucketStart = now.getTime() - (10 - idx) * 3 * 86_400_000;
    const bucketEnd = bucketStart + 3 * 86_400_000;
    const sum = completed
      .filter((s) => {
        const ts = (s.startedAt instanceof Date ? s.startedAt : new Date(s.startedAt)).getTime();
        return ts >= bucketStart && ts < bucketEnd;
      })
      .reduce((acc, s) => acc + (s.totalVolumeKg || 0), 0);
    return { bucket: idx + 1, volumeKg: round1(sum) };
  });

  const volumeDeltaPct =
    volumePrev30dKg > 0
      ? Math.round(((volume30dKg - volumePrev30dKg) / volumePrev30dKg) * 100)
      : volume30dKg > 0
        ? 100
        : 0;

  // Recovery map (hours since last trained)
  const recoveryByMuscle: Record<string, { hoursSince: number; state: 'fatigued' | 'recovering' | 'ready' }> = {};
  for (const slug of CORE_MUSCLES) {
    const lastMs = muscleLastTrainedMs[slug];
    if (!lastMs) {
      recoveryByMuscle[slug] = { hoursSince: 999, state: 'ready' };
    } else {
      const hrs = Math.round((now.getTime() - lastMs) / 3_600_000);
      recoveryByMuscle[slug] = {
        hoursSince: hrs,
        state: hrs < 36 ? 'fatigued' : hrs < 72 ? 'recovering' : 'ready',
      };
    }
  }
  const untrainedMuscles = CORE_MUSCLES.filter((slug) => !trained14d.has(slug));

  // Level XP & Awards
  const totalTonnes = Math.round((totalVolumeKg / 1000) * 10) / 10;
  const xp = completed.length * 100 + totalSets * 5 + params.prs.length * 75;
  const level = Math.max(1, Math.floor(xp / 500) + 1);
  const levelProgressPct = Math.min(100, Math.round(((xp % 500) / 500) * 100));

  const distinctMusclesCount = Object.keys(muscleVolume30d).length;
  const awards: MemberAward[] = [
    { id: 'first-step', title: 'First Step', description: 'Log your first workout session', tier: 'BRONZE', earned: completed.length >= 1, progress: Math.min(completed.length, 1), target: 1 },
    { id: 'first-pr', title: 'First Record', description: 'Set your first personal record', tier: 'BRONZE', earned: params.prs.length >= 1, progress: Math.min(params.prs.length, 1), target: 1 },
    { id: 'streak-3', title: 'Momentum', description: 'Reach a 3-day activity streak', tier: 'BRONZE', earned: streakDays >= 3, progress: Math.min(streakDays, 3), target: 3 },
    { id: 'ten-tonnes', title: '10 Tonnes Moved', description: 'Lift 10,000 kg cumulative volume', tier: 'BRONZE', earned: totalVolumeKg >= 10_000, progress: Math.min(Math.round(totalVolumeKg), 10_000), target: 10_000 },
    { id: 'sessions-10', title: 'Committed', description: 'Complete 10 logged workouts', tier: 'SILVER', earned: completed.length >= 10, progress: Math.min(completed.length, 10), target: 10 },
    { id: 'prs-5', title: 'Record Breaker', description: 'Hold 5 personal records', tier: 'SILVER', earned: params.prs.length >= 5, progress: Math.min(params.prs.length, 5), target: 5 },
    { id: 'streak-7', title: '7-Day Fire', description: 'Keep a 7-day consistency streak', tier: 'SILVER', earned: streakDays >= 7, progress: Math.min(streakDays, 7), target: 7 },
    { id: 'full-body', title: 'Balanced Athlete', description: 'Train 8+ muscle groups in 30 days', tier: 'SILVER', earned: distinctMusclesCount >= 8, progress: Math.min(distinctMusclesCount, 8), target: 8 },
    { id: 'sessions-25', title: 'Iron Habit', description: 'Complete 25 logged workouts', tier: 'GOLD', earned: completed.length >= 25, progress: Math.min(completed.length, 25), target: 25 },
    { id: 'prs-15', title: 'Peak Performer', description: 'Hold 15 personal records', tier: 'GOLD', earned: params.prs.length >= 15, progress: Math.min(params.prs.length, 15), target: 15 },
    { id: 'hundred-tonnes', title: '100 Tonnes Club', description: 'Lift 100,000 kg cumulative volume', tier: 'GOLD', earned: totalVolumeKg >= 100_000, progress: Math.min(Math.round(totalVolumeKg), 100_000), target: 100_000 },
    { id: 'weekly-goal', title: 'Goal Crusher', description: 'Hit your weekly training day goal', tier: 'GOLD', earned: weekDaysTrained >= prefs.weeklyGoalDays, progress: Math.min(weekDaysTrained, prefs.weeklyGoalDays), target: prefs.weeklyGoalDays },
  ];

  // Body weight trend
  const sortedWeights = params.bodyProgress
    .slice()
    .map((b) => ({
      date: b.recordedAt instanceof Date ? b.recordedAt.toISOString().slice(0, 10) : String(b.recordedAt).slice(0, 10),
      weightKg: b.weightKg,
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
  const latestWeight = sortedWeights.length > 0 ? sortedWeights[sortedWeights.length - 1] : null;

  return {
    todayKey: toIstDateKey(now),
    todayDayKey: weekStrip.find((d) => d.isToday)?.dayKey ?? 'mon',
    streakDays,
    level,
    xp,
    levelProgressPct,
    thisWeek: {
      volumeKg: weekVolumeKg,
      volumeTonnes: Math.round((weekVolumeKg / 1000) * 10) / 10,
      sets: weekSets,
      prs: weekPrs,
      daysTrained: weekDaysTrained,
      weeklyGoalDays: prefs.weeklyGoalDays,
      trainedToday: workoutDayKeys.has(toIstDateKey(now)),
      strip: weekStrip,
    },
    totals: {
      sessions: completed.length,
      sets: totalSets,
      hours: Math.round((totalSeconds / 3600) * 10) / 10,
      tonnes: totalTonnes,
      volumeKg: round1(totalVolumeKg),
      prCount: params.prs.length,
    },
    volume30d: {
      volumeKg: round1(volume30dKg),
      tonnes: Math.round((volume30dKg / 1000) * 10) / 10,
      deltaPct: volumeDeltaPct,
      sparkline: volumeSparkline,
    },
    weightTrend: {
      latestWeightKg: latestWeight?.weightKg ?? null,
      latestDate: latestWeight?.date ?? null,
      goalWeightKg: prefs.goalWeightKg ?? null,
      series: sortedWeights.slice(-16),
    },
    heatmap,
    muscles: {
      volume30d: muscleVolume30d,
      recovery: recoveryByMuscle,
      untrained: untrainedMuscles,
    },
    awards,
  };
}
