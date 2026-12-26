import { invalidateTenantCacheScopes } from '../utils/cache';
import { NotFoundError, UnauthorizedError } from '../utils/errors';
import { computeMemberProgressSummary } from '../utils/member-analytics';
import { PRIMARY_BRANCH_ID } from '../utils/tenant';
import {
  MemberPortalRepository,
  memberPortalRepository,
} from '../repositories/member-portal.repository';

const DEFAULT_PREFS = {
  planMode: 'WEEKLY',
  weeklyGoalDays: 4,
  restDefaultSeconds: 90,
  preferredUnit: 'kg',
  effortMode: 'RIR',
  goalWeightKg: null as number | null,
};

export class MemberPortalService {
  constructor(private readonly repo: MemberPortalRepository = memberPortalRepository) {}

  private async resolveMyProfile(userId?: string) {
    if (!userId) throw new UnauthorizedError('Unauthorized');
    const profile = await this.repo.findMemberProfileByAnyId(userId);
    if (!profile) throw new NotFoundError('Member profile not found');
    return profile;
  }

  async getMySummary(userId?: string) {
    const profile = await this.resolveMyProfile(userId);
    const [sessions, prs, attendance, bodyProgress, prefsRow, routines, assignedWorkout] =
      await this.repo.findSummaryInputs(profile.id);

    const preferences = prefsRow
      ? {
          planMode: prefsRow.planMode,
          weeklyGoalDays: prefsRow.weeklyGoalDays,
          restDefaultSeconds: prefsRow.restDefaultSeconds,
          preferredUnit: prefsRow.preferredUnit,
          effortMode: prefsRow.effortMode,
          goalWeightKg: prefsRow.goalWeightKg ?? null,
        }
      : DEFAULT_PREFS;

    const analytics = computeMemberProgressSummary({
      sessions: sessions.map((s) => ({
        ...s,
        startedAt: s.startedAt instanceof Date ? s.startedAt : new Date(s.startedAt),
      })),
      prs: prs.map((p) => ({
        ...p,
        achievedAt: p.achievedAt instanceof Date ? p.achievedAt : new Date(p.achievedAt),
      })),
      attendance,
      bodyProgress,
      preferences,
    });

    // Determine Today's suggested routine (Rotation vs Weekly vs first routine)
    let todayRoutine: any = null;
    if (routines.length > 0) {
      if (preferences.planMode === 'ROTATION') {
        const lastTitle = sessions[0]?.title?.toLowerCase() ?? '';
        const ordered = routines.slice().sort((a, b) => (a.rotationOrder ?? 99) - (b.rotationOrder ?? 99));
        const lastIdx = ordered.findIndex((r) => r.title.toLowerCase() === lastTitle);
        todayRoutine = lastIdx >= 0 ? ordered[(lastIdx + 1) % ordered.length] : ordered[0];
      } else {
        todayRoutine =
          routines.find((r) => Array.isArray(r.assignedWeekdays) && r.assignedWeekdays.includes(analytics.todayDayKey)) ??
          routines[0];
      }
    }

    return {
      ...analytics,
      preferences,
      todayRoutine,
      routines,
      assignedWorkoutTitle: assignedWorkout?.planTitle ?? null,
      recentSessions: sessions.slice(0, 8),
      prs: prs.slice(0, 20),
    };
  }

  async listRoutines(userId?: string, includeArchived = false) {
    const profile = await this.resolveMyProfile(userId);
    return this.repo.listRoutines(profile.id, includeArchived);
  }

  async createRoutine(userId: string | undefined, input: any) {
    const profile = await this.resolveMyProfile(userId);
    const branchId = profile.branchId ?? PRIMARY_BRANCH_ID;
    const saved = await this.repo.createRoutine({
      branchId,
      memberId: profile.id,
      folder: input.folder || 'My Routines',
      title: input.title,
      colorToken: input.colorToken || 'gold',
      note: input.note?.trim() || null,
      assignedWeekdays: Array.isArray(input.assignedWeekdays) ? input.assignedWeekdays : [],
      rotationOrder: input.rotationOrder ?? null,
      exercises: input.exercises,
    });
    invalidateTenantCacheScopes(branchId, 'workouts');
    return saved;
  }

  async updateRoutine(userId: string | undefined, routineId: string, input: any) {
    const profile = await this.resolveMyProfile(userId);
    const existing = await this.repo.findRoutineById(routineId);
    if (!existing || existing.memberId !== profile.id) {
      throw new NotFoundError('Routine not found');
    }
    const patch: Record<string, any> = {};
    if (input.folder !== undefined) patch.folder = input.folder;
    if (input.title !== undefined) patch.title = input.title;
    if (input.colorToken !== undefined) patch.colorToken = input.colorToken;
    if (input.note !== undefined) patch.note = input.note?.trim() || null;
    if (input.assignedWeekdays !== undefined) patch.assignedWeekdays = input.assignedWeekdays;
    if (input.rotationOrder !== undefined) patch.rotationOrder = input.rotationOrder;
    if (input.isArchived !== undefined) patch.isArchived = Boolean(input.isArchived);
    if (input.exercises !== undefined) patch.exercises = input.exercises;

    const updated = await this.repo.updateRoutine(existing.id, patch);
    invalidateTenantCacheScopes(profile.branchId ?? PRIMARY_BRANCH_ID, 'workouts');
    return updated;
  }

  async deleteRoutine(userId: string | undefined, routineId: string) {
    const profile = await this.resolveMyProfile(userId);
    const existing = await this.repo.findRoutineById(routineId);
    if (!existing || existing.memberId !== profile.id) {
      throw new NotFoundError('Routine not found');
    }
    await this.repo.deleteRoutine(existing.id);
    invalidateTenantCacheScopes(profile.branchId ?? PRIMARY_BRANCH_ID, 'workouts');
    return { deleted: true, id: existing.id };
  }

  async getPreferences(userId?: string) {
    const profile = await this.resolveMyProfile(userId);
    const row = await this.repo.getPreferences(profile.id);
    return row ?? { ...DEFAULT_PREFS, memberId: profile.id };
  }

  async updatePreferences(userId: string | undefined, input: any) {
    const profile = await this.resolveMyProfile(userId);
    const patch: Record<string, any> = {};
    if (input.planMode !== undefined) patch.planMode = input.planMode;
    if (input.weeklyGoalDays !== undefined) patch.weeklyGoalDays = Number(input.weeklyGoalDays);
    if (input.restDefaultSeconds !== undefined) patch.restDefaultSeconds = Number(input.restDefaultSeconds);
    if (input.preferredUnit !== undefined) patch.preferredUnit = input.preferredUnit;
    if (input.effortMode !== undefined) patch.effortMode = input.effortMode;
    if (input.goalWeightKg !== undefined) patch.goalWeightKg = input.goalWeightKg;
    return this.repo.upsertPreferences(profile.id, profile.branchId ?? PRIMARY_BRANCH_ID, patch);
  }

  async listMyProgress(userId?: string) {
    const profile = await this.resolveMyProfile(userId);
    const rows = await this.repo.listProgress(profile.id);
    const heightCm = profile.heightCm ?? profile.height ?? null;
    return {
      heightCm,
      entries: rows,
    };
  }

  async logMyProgress(userId: string | undefined, input: any) {
    const profile = await this.resolveMyProfile(userId);
    return this.repo.createProgress({
      branchId: profile.branchId ?? PRIMARY_BRANCH_ID,
      memberId: profile.id,
      recordedAt: input.recordedAt ? new Date(input.recordedAt) : new Date(),
      weightKg: Number(input.weightKg),
      bodyFatPercent: input.bodyFatPercent ?? null,
      chestCm: input.chestCm ?? null,
      armCm: input.armCm ?? null,
      waistCm: input.waistCm ?? null,
      notes: input.notes?.trim() || null,
      recordedBy: profile.userId,
    });
  }

  async deleteMyProgress(userId: string | undefined, entryId: string) {
    const profile = await this.resolveMyProfile(userId);
    const existing = await this.repo.findProgressById(entryId);
    if (!existing || existing.memberId !== profile.id) {
      throw new NotFoundError('Progress entry not found');
    }
    await this.repo.deleteProgress(existing.id);
    return { deleted: true, id: existing.id };
  }

  async listJournal(userId?: string, search?: string) {
    const profile = await this.resolveMyProfile(userId);
    return this.repo.listJournal(profile.id, search);
  }

  async createJournal(userId: string | undefined, input: any) {
    const profile = await this.resolveMyProfile(userId);
    return this.repo.createJournal({
      branchId: profile.branchId ?? PRIMARY_BRANCH_ID,
      memberId: profile.id,
      title: input.title,
      body: input.body,
      mood: input.mood ?? null,
      entryDate: input.entryDate ? new Date(input.entryDate) : new Date(),
    });
  }

  async updateJournal(userId: string | undefined, id: string, input: any) {
    const profile = await this.resolveMyProfile(userId);
    const existing = await this.repo.findJournalById(id);
    if (!existing || existing.memberId !== profile.id) {
      throw new NotFoundError('Journal note not found');
    }
    const patch: Record<string, any> = {};
    if (input.title !== undefined) patch.title = input.title;
    if (input.body !== undefined) patch.body = input.body;
    if (input.mood !== undefined) patch.mood = input.mood ?? null;
    if (input.entryDate !== undefined) patch.entryDate = new Date(input.entryDate);
    return this.repo.updateJournal(existing.id, patch);
  }

  async deleteJournal(userId: string | undefined, id: string) {
    const profile = await this.resolveMyProfile(userId);
    const existing = await this.repo.findJournalById(id);
    if (!existing || existing.memberId !== profile.id) {
      throw new NotFoundError('Journal note not found');
    }
    await this.repo.deleteJournal(existing.id);
    return { deleted: true, id: existing.id };
  }

  async exportMyData(userId?: string) {
    const profile = await this.resolveMyProfile(userId);
    const [sessions, prs, , bodyProgress, prefsRow, routines, assignedWorkout] =
      await this.repo.findSummaryInputs(profile.id);
    const journal = await this.repo.listJournal(profile.id);
    return {
      exportedAt: new Date().toISOString(),
      app: 'Lakzee Fitness Studio',
      schemaVersion: 1,
      memberId: profile.memberId,
      preferences: prefsRow ?? DEFAULT_PREFS,
      assignedWorkout,
      routines,
      workoutSessions: sessions,
      personalRecords: prs,
      bodyProgress,
      journalNotes: journal,
    };
  }
}

export const memberPortalService = new MemberPortalService();
