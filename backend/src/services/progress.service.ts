import {
  BodyProgressRecord,
  ProgressRepository,
  progressRepository,
} from '../repositories/progress.repository';
import { invalidateTenantCacheScopes } from '../utils/cache';
import { ForbiddenError, NotFoundError } from '../utils/errors';
import { assertBranchOwnership, PRIMARY_BRANCH_ID, TenantScope } from '../utils/tenant';

export interface BodyMetricDeltas {
  weightChange: number | null;
  bodyFatChange: number | null;
  chestChange: number | null;
  armChange: number | null;
  waistChange: number | null;
  bmiChange: number | null;
}

export interface BodyProgressSummary {
  totalEntries: number;
  heightCm: number | null;
  latestRecordedAt: Date | null;
  weightKg: number | null;
  bodyFatPercent: number | null;
  chestCm: number | null;
  armCm: number | null;
  waistCm: number | null;
  bmi: number | null;
  weightChange: number | null;
  bodyFatChange: number | null;
  chestChange: number | null;
  armChange: number | null;
  waistChange: number | null;
  bmiChange: number | null;
  vsPrevious: BodyMetricDeltas;
}

export interface LogBodyProgressInput {
  recordedAt?: string;
  weightKg: number;
  bodyFatPercent?: number;
  chestCm?: number;
  armCm?: number;
  waistCm?: number;
  heightCm?: number;
  notes?: string;
}

export function roundMetric(value: number, decimals: number = 1): number {
  const factor = Math.pow(10, decimals);
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function calculateBmi(weightKg: number | null, heightCm: number | null): number | null {
  if (!weightKg || !heightCm || weightKg <= 0 || heightCm <= 0) return null;
  const heightM = heightCm / 100;
  return roundMetric(weightKg / (heightM * heightM), 1);
}

function extractSeriesStats(
  entries: readonly BodyProgressRecord[],
  selector: (entry: BodyProgressRecord) => number | null
): {
  latest: number | null;
  vsFirst: number | null;
  vsPrevious: number | null;
} {
  const values: number[] = [];
  for (const entry of entries) {
    const val = selector(entry);
    if (typeof val === 'number' && Number.isFinite(val)) {
      values.push(val);
    }
  }
  if (values.length === 0) {
    return { latest: null, vsFirst: null, vsPrevious: null };
  }
  const latest = roundMetric(values[values.length - 1], 1);
  if (values.length === 1) {
    return { latest, vsFirst: null, vsPrevious: null };
  }
  const first = values[0];
  const previous = values[values.length - 2];
  return {
    latest,
    vsFirst: roundMetric(latest - first, 1),
    vsPrevious: roundMetric(latest - previous, 1),
  };
}

/**
 * Pure measurement aggregation & delta analytics seam.
 * Expects chronological entries (`oldest -> newest`).
 */
export function computeBodyProgressAnalytics(
  entries: readonly BodyProgressRecord[],
  heightCmRaw?: number | null
): BodyProgressSummary {
  const heightCm =
    typeof heightCmRaw === 'number' && Number.isFinite(heightCmRaw) && heightCmRaw > 0
      ? roundMetric(heightCmRaw, 1)
      : null;

  const weight = extractSeriesStats(entries, (e) => e.weightKg);
  const bodyFat = extractSeriesStats(entries, (e) => e.bodyFatPercent);
  const chest = extractSeriesStats(entries, (e) => e.chestCm);
  const arm = extractSeriesStats(entries, (e) => e.armCm);
  const waist = extractSeriesStats(entries, (e) => e.waistCm);
  const bmiStats = extractSeriesStats(entries, (e) => calculateBmi(e.weightKg, heightCm));

  const latestRecordedAt =
    entries.length > 0 ? entries[entries.length - 1].recordedAt : null;

  return {
    totalEntries: entries.length,
    heightCm,
    latestRecordedAt,
    weightKg: weight.latest,
    bodyFatPercent: bodyFat.latest,
    chestCm: chest.latest,
    armCm: arm.latest,
    waistCm: waist.latest,
    bmi: bmiStats.latest,
    weightChange: weight.vsFirst,
    bodyFatChange: bodyFat.vsFirst,
    chestChange: chest.vsFirst,
    armChange: arm.vsFirst,
    waistChange: waist.vsFirst,
    bmiChange: bmiStats.vsFirst,
    vsPrevious: {
      weightChange: weight.vsPrevious,
      bodyFatChange: bodyFat.vsPrevious,
      chestChange: chest.vsPrevious,
      armChange: arm.vsPrevious,
      waistChange: waist.vsPrevious,
      bmiChange: bmiStats.vsPrevious,
    },
  };
}

export class ProgressService {
  constructor(private readonly repo: ProgressRepository = progressRepository) {}

  private assertScope(
    profileBranchId: string | null | undefined,
    requester?: { id: string; role: string; branchId?: string | null },
    tenant?: TenantScope
  ) {
    assertBranchOwnership(profileBranchId, {
      branchId: tenant?.branchId,
      isGlobalView: tenant?.isGlobalView,
      role: tenant?.actorRole ?? requester?.role,
      userBranchId: requester?.branchId,
    });
  }

  async getMemberProgress(
    targetId: string,
    requester?: { id: string; role: string; branchId?: string | null },
    tenant?: TenantScope
  ) {
    const profile = await this.repo.findMemberProfileByAnyId(targetId);
    if (!profile) {
      throw new NotFoundError('Member profile not found');
    }

    if (requester?.role === 'MEMBER' && profile.userId !== requester.id) {
      throw new ForbiddenError('Forbidden: You can only view your own body progress');
    }

    this.assertScope(profile.branchId, requester, tenant);

    const memberBranchId = profile.branchId ?? PRIMARY_BRANCH_ID;
    const entries = await this.repo.findProgressEntriesChronological(profile.id, memberBranchId);
    const heightCm = profile.heightCm ?? profile.height ?? null;

    return {
      memberId: profile.id,
      userId: profile.userId,
      branchId: memberBranchId,
      entries: entries.map((entry) => ({
        ...entry,
        bmi: calculateBmi(entry.weightKg, heightCm),
      })),
      summary: computeBodyProgressAnalytics(entries, heightCm),
    };
  }

  async logMemberProgress(
    targetId: string,
    input: LogBodyProgressInput,
    requester?: { id: string; role: string; branchId?: string | null },
    tenant?: TenantScope
  ) {
    const profile = await this.repo.findMemberProfileByAnyId(targetId);
    if (!profile) {
      throw new NotFoundError('Member profile not found');
    }

    this.assertScope(profile.branchId, requester, tenant);

    const memberBranchId = profile.branchId ?? PRIMARY_BRANCH_ID;
    if (typeof input.heightCm === 'number' && Number.isFinite(input.heightCm)) {
      await this.repo.updateMemberHeightCm(profile.id, roundMetric(input.heightCm, 1));
    }

    const entry = await this.repo.createProgressEntry({
      branchId: memberBranchId,
      memberId: profile.id,
      recordedAt: input.recordedAt ? new Date(input.recordedAt) : new Date(),
      weightKg: roundMetric(input.weightKg, 1),
      bodyFatPercent:
        input.bodyFatPercent !== undefined ? roundMetric(input.bodyFatPercent, 1) : null,
      chestCm: input.chestCm !== undefined ? roundMetric(input.chestCm, 1) : null,
      armCm: input.armCm !== undefined ? roundMetric(input.armCm, 1) : null,
      waistCm: input.waistCm !== undefined ? roundMetric(input.waistCm, 1) : null,
      notes: input.notes?.trim() || null,
      recordedBy: requester?.id ?? null,
    });

    invalidateTenantCacheScopes(memberBranchId, 'members', 'dashboard', 'reports', `auth:${profile.userId}`);

    return {
      entry,
      memberId: profile.id,
      userId: profile.userId,
      branchId: memberBranchId,
    };
  }

  async deleteMemberProgressEntry(
    targetId: string,
    entryId: string,
    requester?: { id: string; role: string; branchId?: string | null },
    tenant?: TenantScope
  ) {
    const profile = await this.repo.findMemberProfileByAnyId(targetId);
    if (!profile) {
      throw new NotFoundError('Member profile not found');
    }

    this.assertScope(profile.branchId, requester, tenant);

    const existing = await this.repo.findProgressEntryById(entryId);
    if (!existing || existing.memberId !== profile.id) {
      throw new NotFoundError('Measurement entry not found');
    }

    this.assertScope(existing.branchId ?? profile.branchId, requester, tenant);

    await this.repo.deleteProgressEntry(existing.id);

    const memberBranchId = existing.branchId ?? profile.branchId ?? PRIMARY_BRANCH_ID;
    invalidateTenantCacheScopes(memberBranchId, 'members', 'dashboard', 'reports', `auth:${profile.userId}`);

    return {
      deletedId: existing.id,
      memberId: profile.id,
      userId: profile.userId,
      branchId: memberBranchId,
    };
  }
}

export const progressService = new ProgressService();
