import { MemberRepository, memberRepository } from '../repositories/member.repository';
import { dietRepository } from '../repositories/diet.repository';
import { exerciseRepository } from '../repositories/exercise.repository';
import { CACHE_KEYS, invalidateTenantCacheScopes, memoryCache } from '../utils/cache';
import { ForbiddenError, NotFoundError, UnauthorizedError } from '../utils/errors';
import { assertBranchOwnership, PRIMARY_BRANCH_ID, type TenantScope } from '../utils/tenant';
import { normalizeSubscriptionBalanceRead } from './subscription-ledger.service';

const MEAL_SLOT_KEY_MAP: Record<string, string> = {
  breakfast: 'breakfast',
  'early morning': 'breakfast',
  'pre-workout': 'preWorkout',
  'pre workout': 'preWorkout',
  preworkout: 'preWorkout',
  lunch: 'lunch',
  'mid-day': 'lunch',
  'post-workout': 'postWorkout',
  'post workout': 'postWorkout',
  postworkout: 'postWorkout',
  snack: 'snacks',
  snacks: 'snacks',
  'evening snack': 'snacks',
  dinner: 'dinner',
};

function convertStructuredDietToPortalShape(diet: any) {
  const mealsBucket: Record<string, string[]> = {};
  const rawMeals = Array.isArray(diet?.meals) ? diet.meals : [];
  for (const slot of rawMeals) {
    const slotLabel = String(slot?.slotName || '').trim();
    const mappedKey = MEAL_SLOT_KEY_MAP[slotLabel.toLowerCase()] || 'snacks';
    const items = Array.isArray(slot?.items) ? slot.items : [];
    const lines = items.map((item: any) => {
      const qty = item?.servings ? `${item.servings}× ` : '';
      const unit = item?.servingSize ? ` (${item.servingSize})` : '';
      const cals = Number.isFinite(item?.calories) ? ` — ${Math.round(item.calories)} kcal` : '';
      return `${qty}${item?.foodName || 'Food'}${unit}${cals}`;
    });
    if (slot?.notes) lines.push(String(slot.notes));
    const header = slot?.time ? `${slotLabel} (${slot.time}):` : `${slotLabel}:`;
    if (lines.length > 0) {
      if (!mealsBucket[mappedKey]) mealsBucket[mappedKey] = [];
      mealsBucket[mappedKey].push(`${mappedKey === 'snacks' && slotLabel ? `${header} ` : ''}${lines.join(', ')}`);
    }
  }
  const serializedMeals: Record<string, string> = {};
  for (const [k, parts] of Object.entries(mealsBucket)) {
    serializedMeals[k] = parts.join('\n');
  }
  const targetNote = `Goal: ${diet.goal || 'Fitness'} | ${diet.dietPreference || 'All'} | Target: ${diet.targetCalories || 0} kcal (P ${diet.targetProteinG || 0}g / C ${diet.targetCarbsG || 0}g / F ${diet.targetFatsG || 0}g) | Water: ${diet.waterTargetLiters || 3.5}L`;
  const notes = [targetNote, diet.supplementsNote ? `Supplements: ${diet.supplementsNote}` : '']
    .filter(Boolean)
    .join('\n');
  return {
    id: diet.id,
    memberId: diet.memberId,
    title: diet.planTitle || 'Personalized Diet Plan',
    notes,
    mealsData: JSON.stringify(serializedMeals),
    isActive: true,
    createdAt: diet.createdAt,
    updatedAt: diet.updatedAt,
    source: 'structured',
    structured: diet,
  };
}

function normalizeWorkoutDayKey(rawDay: string): string {
  const lower = rawDay.trim().toLowerCase();
  const days = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
  const match = days.find((d) => lower.startsWith(d) || lower.includes(d) || lower.startsWith(d.slice(0, 3)));
  return match || 'monday';
}

async function convertStructuredWorkoutToPortalShape(workout: any) {
  const rawDays = Array.isArray(workout?.assignedDays) ? workout.assignedDays : [];
  const allIds = Array.from(
    new Set(
      rawDays.flatMap((day: any) =>
        (Array.isArray(day?.exercises) ? day.exercises : [])
          .flatMap((e: any) => [
            String(e?.exerciseId || '').trim(),
            String(e?.backupExerciseId || '').trim(),
          ])
          .filter(Boolean)
      )
    )
  ) as string[];
  const exerciseRows = allIds.length > 0 ? await exerciseRepository.findExercisesByIds(allIds) : [];
  const exDetailMap = new Map(exerciseRows.map((row: any) => [row.id, row]));

  const daysBucket: Record<string, string[]> = {};
  const hydratedDays = rawDays.map((day: any) => {
    const dayName = String(day?.dayName || 'monday');
    const key = normalizeWorkoutDayKey(dayName);
    const exList = Array.isArray(day?.exercises) ? day.exercises : [];
    const hydratedExercises = exList.map((ex: any) => {
      const detail = exDetailMap.get(ex.exerciseId) ?? null;
      const backupDetail = ex.backupExerciseId ? exDetailMap.get(ex.backupExerciseId) ?? null : null;
      const name = detail?.name || ex.name || 'Exercise';
      const sets = ex.sets ?? 3;
      const reps = ex.reps ?? '10-12';
      const note = ex.notes ? ` (${ex.notes})` : '';
      if (!daysBucket[key]) daysBucket[key] = [];
      daysBucket[key].push(`${name} - ${sets}x${reps}${note}`);
      return {
        ...ex,
        exercise: detail
          ? {
              id: detail.id,
              name: detail.name,
              muscleGroup: detail.muscleGroup,
              equipment: detail.equipment,
              era: detail.era,
              difficulty: detail.difficulty,
              formCue: detail.formCue,
            }
          : null,
        backupExercise: backupDetail
          ? {
              id: backupDetail.id,
              name: backupDetail.name,
              muscleGroup: backupDetail.muscleGroup,
              equipment: backupDetail.equipment,
            }
          : null,
      };
    });
    return {
      ...day,
      dayKey: key,
      dayName,
      exercises: hydratedExercises,
    };
  });

  const serializedDays: Record<string, string> = {};
  for (const [k, lines] of Object.entries(daysBucket)) {
    serializedDays[k] = lines.join('\n');
  }
  return {
    id: workout.id,
    memberId: workout.memberId,
    title: workout.planTitle || 'Personalized Workout Routine',
    notes: workout.routineNote ?? null,
    exercisesData: JSON.stringify(serializedDays),
    isActive: true,
    createdAt: workout.createdAt,
    updatedAt: workout.updatedAt,
    source: 'structured',
    structured: {
      ...workout,
      assignedDays: hydratedDays,
    },
  };
}

export class PortalRoutineService {
  constructor(private readonly repo: MemberRepository = memberRepository) {}

  private async getProfileContext(userId: string) {
    if (this.repo === memberRepository) {
      const cacheKey = `${CACHE_KEYS.PORTAL_PROFILE_PREFIX}${userId}`;
      const cached = await memoryCache.getDistributed<{ id: string; branchId: string | null }>(cacheKey, 300);
      if (cached) return cached;
      const profile = await this.repo.findProfileIdByUserId(userId);
      if (!profile) throw new NotFoundError('Member not found');
      memoryCache.set(cacheKey, profile, 300);
      return profile;
    }
    const profile = await this.repo.findProfileIdByUserId(userId);
    if (!profile) throw new NotFoundError('Member not found');
    return profile;
  }

  async getMyProfile(userId?: string) {
    if (!userId) throw new UnauthorizedError('Unauthorized');
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const memberProfile = await this.repo.findPortalProfile(userId, startOfToday);
    if (!memberProfile) throw new NotFoundError('Member profile not found');
    if (this.repo === memberRepository) {
      memoryCache.set(
        `${CACHE_KEYS.PORTAL_PROFILE_PREFIX}${userId}`,
        { id: memberProfile.id, branchId: memberProfile.branchId ?? null },
        300
      );
    }
    return memberProfile;
  }

  async getMyAttendance(userId?: string) {
    if (!userId) throw new UnauthorizedError('Unauthorized');
    const profile = await this.getProfileContext(userId);
    return this.repo.listMemberAttendance(profile.id, 30);
  }

  async getMySubscriptions(userId?: string) {
    if (!userId) throw new UnauthorizedError('Unauthorized');
    const profile = await this.getProfileContext(userId);
    const subs = await this.repo.listMemberSubscriptions(profile.id);
    return subs.map((sub: any) => normalizeSubscriptionBalanceRead(sub));
  }

  async updateMyPhoto(userId: string | undefined, file?: Express.Multer.File) {
    if (!userId) throw new UnauthorizedError('Unauthorized');
    if (!file) throw new Error('No file uploaded');

    const profile = await this.repo.findProfileIdByUserId(userId);
    if (!profile) throw new NotFoundError('Member not found');

    const photoUrl =
      (process.env.CLOUDINARY_URL || process.env.CLOUDINARY_CLOUD_NAME) &&
      file.path &&
      file.path.startsWith('http')
        ? file.path
        : `/uploads/${file.filename}`;

    const updated = await this.repo.updateMemberPhoto(userId, photoUrl);
    invalidateTenantCacheScopes(
      profile.branchId ?? PRIMARY_BRANCH_ID,
      'members',
      'dashboard',
      'attendance',
      `auth:${userId}`
    );
    return updated;
  }

  async getMyDietPlan(userId?: string) {
    if (!userId) throw new UnauthorizedError('Unauthorized');
    const profile = await this.getProfileContext(userId);
    const [legacyPlan, structuredPlan] = await Promise.all([
      this.repo.findActiveDietPlan(profile.id),
      this.repo === memberRepository
        ? dietRepository.findMemberDietByMemberId(profile.id).catch(() => null)
        : Promise.resolve(null),
    ]);
    if (structuredPlan && (!legacyPlan || new Date(structuredPlan.updatedAt) >= new Date(legacyPlan.updatedAt))) {
      return convertStructuredDietToPortalShape(structuredPlan);
    }
    return legacyPlan;
  }

  async getMyWorkoutRoutine(userId?: string) {
    if (!userId) throw new UnauthorizedError('Unauthorized');
    const profile = await this.getProfileContext(userId);
    const [legacyRoutine, structuredWorkout] = await Promise.all([
      this.repo.findActiveWorkoutRoutine(profile.id),
      this.repo === memberRepository
        ? exerciseRepository.findMemberWorkoutByMemberId(profile.id).catch(() => null)
        : Promise.resolve(null),
    ]);
    if (structuredWorkout && (!legacyRoutine || new Date(structuredWorkout.updatedAt) >= new Date(legacyRoutine.updatedAt))) {
      return convertStructuredWorkoutToPortalShape(structuredWorkout);
    }
    return legacyRoutine;
  }

  async assignDietPlan(
    targetUserId: string,
    input: { title?: string; notes?: string; mealsData: Record<string, string> | string },
    assignedBy?: string,
    tenant?: TenantScope
  ) {
    const profile = await this.repo.findProfileIdByUserId(targetUserId);
    if (!profile) throw new NotFoundError('Member profile not found');
    assertBranchOwnership(profile.branchId, tenant);

    const serializedMeals =
      typeof input.mealsData === 'string' ? input.mealsData : JSON.stringify(input.mealsData);

    return this.repo.replaceActiveDietPlan({
      memberProfileId: profile.id,
      title: input.title || 'Personalized Diet Plan',
      notes: input.notes,
      mealsData: serializedMeals,
      assignedBy,
    });
  }

  async getDietPlanForMember(
    targetUserId: string,
    requester?: { id: string; role: string },
    tenant?: TenantScope
  ) {
    if (requester?.role === 'MEMBER' && requester.id !== targetUserId) {
      throw new ForbiddenError('Forbidden: You can only view your own diet plan');
    }

    const profile = await this.repo.findProfileIdByUserId(targetUserId);
    if (!profile) throw new NotFoundError('Member profile not found');
    assertBranchOwnership(profile.branchId, tenant);
    return this.repo.findActiveDietPlan(profile.id);
  }

  async assignWorkoutRoutine(
    targetUserId: string,
    input: { title?: string; notes?: string; exercisesData: Record<string, string> | string },
    assignedBy?: string,
    tenant?: TenantScope
  ) {
    const profile = await this.repo.findProfileIdByUserId(targetUserId);
    if (!profile) throw new NotFoundError('Member profile not found');
    assertBranchOwnership(profile.branchId, tenant);

    const serializedExercises =
      typeof input.exercisesData === 'string'
        ? input.exercisesData
        : JSON.stringify(input.exercisesData);

    return this.repo.replaceActiveWorkoutRoutine({
      memberProfileId: profile.id,
      title: input.title || 'Personalized Workout Routine',
      notes: input.notes,
      exercisesData: serializedExercises,
      assignedBy,
    });
  }

  async getWorkoutRoutineForMember(
    targetUserId: string,
    requester?: { id: string; role: string },
    tenant?: TenantScope
  ) {
    if (requester?.role === 'MEMBER' && requester.id !== targetUserId) {
      throw new ForbiddenError('Forbidden: You can only view your own workout routine');
    }

    const profile = await this.repo.findProfileIdByUserId(targetUserId);
    if (!profile) throw new NotFoundError('Member profile not found');
    assertBranchOwnership(profile.branchId, tenant);
    return this.repo.findActiveWorkoutRoutine(profile.id);
  }
}

export const portalRoutineService = new PortalRoutineService();
