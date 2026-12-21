import { prisma } from '../config/prisma';
import { buildBranchWhere, PRIMARY_BRANCH_ID } from '../utils/tenant';

export interface BodyProgressRecord {
  id: string;
  branchId: string | null;
  memberId: string;
  recordedAt: Date;
  weightKg: number;
  bodyFatPercent: number | null;
  chestCm: number | null;
  armCm: number | null;
  waistCm: number | null;
  notes: string | null;
  recordedBy: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export class ProgressRepository {
  constructor(private readonly db = prisma) {}

  findMemberProfileByAnyId(targetId: string) {
    return this.db.memberProfile.findFirst({
      where: {
        OR: [{ id: targetId }, { userId: targetId }],
      },
      select: {
        id: true,
        userId: true,
        branchId: true,
        memberId: true,
        heightCm: true,
        height: true,
      },
    });
  }

  updateMemberHeightCm(profileId: string, heightCm: number) {
    return this.db.memberProfile.update({
      where: { id: profileId },
      data: { heightCm, height: heightCm },
      select: { id: true, heightCm: true },
    });
  }

  findProgressEntriesChronological(
    memberProfileId: string,
    branchId?: string | null
  ): Promise<BodyProgressRecord[]> {
    const resolvedBranchId = branchId ?? PRIMARY_BRANCH_ID;
    return this.db.bodyProgress.findMany({
      where: {
        ...buildBranchWhere(resolvedBranchId),
        memberId: memberProfileId,
      },
      orderBy: [{ recordedAt: 'asc' }, { createdAt: 'asc' }],
    });
  }

  createProgressEntry(data: {
    branchId: string;
    memberId: string;
    recordedAt: Date;
    weightKg: number;
    bodyFatPercent: number | null;
    chestCm: number | null;
    armCm: number | null;
    waistCm: number | null;
    notes: string | null;
    recordedBy: string | null;
  }): Promise<BodyProgressRecord> {
    return this.db.bodyProgress.create({ data });
  }

  findProgressEntryById(entryId: string): Promise<BodyProgressRecord | null> {
    return this.db.bodyProgress.findUnique({
      where: { id: entryId },
    });
  }

  deleteProgressEntry(entryId: string) {
    return this.db.bodyProgress.delete({
      where: { id: entryId },
    });
  }
}

export const progressRepository = new ProgressRepository();
