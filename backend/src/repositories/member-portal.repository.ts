import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';

export class MemberPortalRepository {
  constructor(private readonly db = prisma) {}

  findMemberProfileByAnyId(targetId: string) {
    return this.db.memberProfile.findFirst({
      where: { OR: [{ id: targetId }, { userId: targetId }] },
      select: { id: true, userId: true, branchId: true, memberId: true, heightCm: true, height: true },
    });
  }

  findSummaryInputs(memberId: string) {
    const start120d = new Date(Date.now() - 120 * 86_400_000);
    return Promise.all([
      this.db.workoutSession.findMany({
        where: { memberId, status: 'COMPLETED' },
        select: {
          id: true,
          title: true,
          routineDayName: true,
          startedAt: true,
          durationSeconds: true,
          totalVolumeKg: true,
          completedSets: true,
          status: true,
          sets: {
            select: {
              exerciseName: true,
              exerciseKey: true,
              muscleGroup: true,
              setType: true,
              weightKg: true,
              reps: true,
              completed: true,
              isPr: true,
            },
          },
        },
        orderBy: [{ startedAt: 'desc' }],
        take: 250,
      }),
      this.db.exercisePersonalRecord.findMany({
        where: { memberId },
        orderBy: [{ achievedAt: 'desc' }],
      }),
      this.db.attendance.findMany({
        where: { memberId, date: { gte: start120d } },
        select: { date: true, checkIn: true },
        orderBy: [{ date: 'desc' }],
      }),
      this.db.bodyProgress.findMany({
        where: { memberId },
        select: { id: true, recordedAt: true, weightKg: true, bodyFatPercent: true, chestCm: true, armCm: true, waistCm: true },
        orderBy: [{ recordedAt: 'desc' }],
        take: 60,
      }),
      this.db.memberTrainingPreferences.findUnique({ where: { memberId } }),
      this.db.memberRoutineTemplate.findMany({
        where: { memberId, isArchived: false },
        orderBy: [{ rotationOrder: 'asc' }, { updatedAt: 'desc' }],
      }),
      this.db.memberWorkout.findUnique({ where: { memberId } }),
    ]);
  }

  listRoutines(memberId: string, includeArchived = false) {
    return this.db.memberRoutineTemplate.findMany({
      where: includeArchived ? { memberId } : { memberId, isArchived: false },
      orderBy: [{ isArchived: 'asc' }, { rotationOrder: 'asc' }, { updatedAt: 'desc' }],
    });
  }

  findRoutineById(id: string) {
    return this.db.memberRoutineTemplate.findUnique({ where: { id } });
  }

  createRoutine(data: {
    branchId: string | null;
    memberId: string;
    folder: string;
    title: string;
    colorToken: string;
    note: string | null;
    assignedWeekdays: string[];
    rotationOrder: number | null;
    exercises: unknown;
  }) {
    return this.db.memberRoutineTemplate.create({
      data: {
        ...data,
        exercises: data.exercises as Prisma.InputJsonValue,
      },
    });
  }

  updateRoutine(id: string, data: Record<string, any>) {
    return this.db.memberRoutineTemplate.update({
      where: { id },
      data,
    });
  }

  deleteRoutine(id: string) {
    return this.db.memberRoutineTemplate.delete({ where: { id } });
  }

  getPreferences(memberId: string) {
    return this.db.memberTrainingPreferences.findUnique({ where: { memberId } });
  }

  upsertPreferences(memberId: string, branchId: string | null, data: Record<string, any>) {
    return this.db.memberTrainingPreferences.upsert({
      where: { memberId },
      update: data,
      create: {
        memberId,
        branchId,
        planMode: data.planMode ?? 'WEEKLY',
        weeklyGoalDays: data.weeklyGoalDays ?? 4,
        restDefaultSeconds: data.restDefaultSeconds ?? 90,
        preferredUnit: data.preferredUnit ?? 'kg',
        effortMode: data.effortMode ?? 'RIR',
        goalWeightKg: data.goalWeightKg ?? null,
      },
    });
  }

  listProgress(memberId: string) {
    return this.db.bodyProgress.findMany({
      where: { memberId },
      orderBy: [{ recordedAt: 'asc' }, { createdAt: 'asc' }],
    });
  }

  findProgressById(id: string) {
    return this.db.bodyProgress.findUnique({ where: { id } });
  }

  createProgress(data: {
    branchId: string | null;
    memberId: string;
    recordedAt: Date;
    weightKg: number;
    bodyFatPercent: number | null;
    chestCm: number | null;
    armCm: number | null;
    waistCm: number | null;
    notes: string | null;
    recordedBy: string;
  }) {
    return this.db.bodyProgress.create({ data });
  }

  deleteProgress(id: string) {
    return this.db.bodyProgress.delete({ where: { id } });
  }

  listJournal(memberId: string, search?: string) {
    const q = search?.trim();
    return this.db.memberJournalNote.findMany({
      where: q
        ? {
            memberId,
            OR: [
              { title: { contains: q, mode: 'insensitive' } },
              { body: { contains: q, mode: 'insensitive' } },
            ],
          }
        : { memberId },
      orderBy: [{ entryDate: 'desc' }, { createdAt: 'desc' }],
      take: 100,
    });
  }

  findJournalById(id: string) {
    return this.db.memberJournalNote.findUnique({ where: { id } });
  }

  createJournal(data: {
    branchId: string | null;
    memberId: string;
    title: string;
    body: string;
    mood: string | null;
    entryDate: Date;
  }) {
    return this.db.memberJournalNote.create({ data });
  }

  updateJournal(id: string, data: Record<string, any>) {
    return this.db.memberJournalNote.update({ where: { id }, data });
  }

  deleteJournal(id: string) {
    return this.db.memberJournalNote.delete({ where: { id } });
  }
}

export const memberPortalRepository = new MemberPortalRepository();
