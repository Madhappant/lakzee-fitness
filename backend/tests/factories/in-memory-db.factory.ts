/* eslint-disable @typescript-eslint/no-explicit-any */
import crypto from 'crypto';
import type { PrismaClient } from '@prisma/client';

export interface TestBranchRecord {
  id: string;
  name: string;
  code: string;
  location: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface TestUserRecord {
  id: string;
  email: string;
  password: string;
  role: string;
  branchId?: string | null;
  firstName: string;
  lastName: string;
  phone: string | null;
  resetOtp: string | null;
  resetOtpExpiry: Date | null;
  phoneOtp: string | null;
  phoneOtpExpiry: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface TestMemberProfileRecord {
  id: string;
  userId: string;
  branchId?: string | null;
  memberId: string;
  qrCode: string;
  whatsapp?: string | null;
  whatsappNumber?: string | null;
  notificationsEnabled?: boolean;
  gender: 'MALE' | 'FEMALE' | 'OTHER';
  dob: Date | null;
  height?: number | null;
  heightCm?: number | null;
  bloodGroup: string | null;
  address: string | null;
  emergencyContact: string | null;
  photoUrl: string | null;
  trainerId: string | null;
  joiningDate: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface TestRefreshSessionRecord {
  id: string;
  familyId: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
  replacedById: string | null;
  userAgent?: string | null;
  ipAddress?: string | null;
}

export interface TestMembershipPlanRecord {
  id: string;
  branchId?: string | null;
  name: string;
  description: string | null;
  price: number;
  priceInPaise?: number | null;
  durationDays: number;
  gstPercentage: number;
  taxPercent?: number | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface TestSubscriptionRecord {
  id: string;
  branchId?: string | null;
  memberId: string;
  planId: string;
  startDate: Date;
  endDate: Date;
  status: string;
  paymentStatus: string;
  paymentMethod: string;
  balanceAmount: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface TestAttendanceRecord {
  id: string;
  branchId?: string | null;
  memberId: string;
  date: Date;
  checkIn: Date;
  checkOut: Date | null;
}

export interface InMemorySeedOptions {
  branches?: TestBranchRecord[];
  users?: TestUserRecord[];
  memberProfiles?: TestMemberProfileRecord[];
  plans?: TestMembershipPlanRecord[];
  subscriptions?: TestSubscriptionRecord[];
  attendances?: TestAttendanceRecord[];
  exercises?: any[];
  memberWorkouts?: any[];
  memberRoutineTemplates?: any[];
  memberTrainingPreferences?: any[];
  memberJournalNotes?: any[];
  workoutSessions?: any[];
  workoutSetLogs?: any[];
  exercisePersonalRecords?: any[];
  bodyProgress?: any[];
  foods?: any[];
  memberDietPlans?: any[];
  trainers?: any[];
  ptAssignments?: any[];
  ptSessionLogs?: any[];
  trainerPayouts?: any[];
  products?: any[];
  posSales?: any[];
}

function matchesBranchWhere(recordBranchId: string | null | undefined, where: any): boolean {
  if (!where) return true;
  if (Array.isArray(where.AND)) {
    for (const clause of where.AND) {
      if (!matchesBranchWhere(recordBranchId, clause)) return false;
    }
  }
  const effective = recordBranchId ?? 'branch-primary-001';
  if (typeof where.branchId === 'string') {
    return effective === where.branchId;
  }
  if (Array.isArray(where.OR)) {
    const branchConds = where.OR.filter((c: any) => c && ('branchId' in c));
    if (branchConds.length > 0) {
      return branchConds.some((c: any) =>
        c.branchId === null
          ? recordBranchId === null || recordBranchId === undefined
          : recordBranchId === c.branchId
      );
    }
  }
  return true;
}

function applySelectAndOmit<T extends Record<string, any>>(
  record: T,
  args?: { select?: Record<string, any>; omit?: Record<string, boolean> }
): any {
  const out: Record<string, any> = {};
  if (args?.select) {
    for (const [k, v] of Object.entries(args.select)) {
      if (v) out[k] = record[k];
    }
    return out;
  }
  for (const [k, v] of Object.entries(record)) {
    if (args?.omit?.[k]) continue;
    out[k] = v;
  }
  return out;
}

/**
 * Stateful, transaction-safe in-memory Prisma database double for deterministic unit,
 * HTTP integration, and E2E browser testing with zero risk to live databases.
 */
export class InMemoryPrismaDatabase {
  branches: TestBranchRecord[] = [];
  users: TestUserRecord[] = [];
  memberProfiles: TestMemberProfileRecord[] = [];
  refreshSessions: TestRefreshSessionRecord[] = [];
  plans: TestMembershipPlanRecord[] = [];
  subscriptions: TestSubscriptionRecord[] = [];
  attendances: TestAttendanceRecord[] = [];
  invoices: any[] = [];
  payments: any[] = [];
  dietPlans: any[] = [];
  workoutRoutines: any[] = [];
  announcements: any[] = [];
  expenses: any[] = [];
  settings: any[] = [];
  inquiries: any[] = [];
  auditLogs: any[] = [];
  notificationLogs: any[] = [];
  exercises: any[] = [];
  memberWorkouts: any[] = [];
  memberRoutineTemplates: any[] = [];
  memberTrainingPreferences: any[] = [];
  memberJournalNotes: any[] = [];
  workoutSessions: any[] = [];
  workoutSetLogs: any[] = [];
  exercisePersonalRecords: any[] = [];
  bodyProgress: any[] = [];
  foods: any[] = [];
  memberDietPlans: any[] = [];
  trainers: any[] = [];
  ptAssignments: any[] = [];
  ptSessionLogs: any[] = [];
  trainerPayouts: any[] = [];
  products: any[] = [];
  posSales: any[] = [];
  failNextHealthProbe = false;

  reset(seed: InMemorySeedOptions = {}): void {
    const now = new Date(Date.UTC(2026, 0, 1, 0, 0, 0));
    this.branches = (seed.branches ?? [
      {
        id: 'branch-primary-001',
        name: 'Lakzee Primary Studio',
        code: 'BR-001',
        location: 'Main Studio Campus',
        status: 'ACTIVE',
        createdAt: now,
        updatedAt: now,
      },
    ]).map((b) => ({ ...b }));
    this.users = (seed.users ?? []).map((u) => ({
      ...u,
      branchId: u.branchId ?? 'branch-primary-001',
    }));
    this.memberProfiles = (seed.memberProfiles ?? []).map((p) => ({
      ...p,
      branchId: p.branchId ?? 'branch-primary-001',
      notificationsEnabled: p.notificationsEnabled ?? true,
    }));
    this.plans = (seed.plans ?? []).map((p) => ({
      ...p,
      branchId: p.branchId ?? 'branch-primary-001',
      priceInPaise: p.priceInPaise ?? Math.round(Number(p.price) * 100),
      taxPercent: p.taxPercent ?? p.gstPercentage ?? 18.0,
    }));
    this.subscriptions = (seed.subscriptions ?? []).map((s) => ({
      ...s,
      branchId: s.branchId ?? 'branch-primary-001',
    }));
    this.attendances = (seed.attendances ?? []).map((a) => ({
      ...a,
      branchId: a.branchId ?? 'branch-primary-001',
    }));
    this.refreshSessions = [];
    this.invoices = [];
    this.payments = [];
    this.dietPlans = [];
    this.workoutRoutines = [];
    this.announcements = [];
    this.expenses = [];
    this.settings = [];
    this.inquiries = [];
    this.auditLogs = [];
    this.notificationLogs = [];
    this.exercises = (seed.exercises ?? []).map((ex) => ({
      isGlobal: true,
      branchId: null,
      createdAt: now,
      updatedAt: now,
      ...ex,
    }));
    this.memberWorkouts = (seed.memberWorkouts ?? []).map((w) => ({
      branchId: 'branch-primary-001',
      routineNote: null,
      createdAt: now,
      updatedAt: now,
      ...w,
    }));
    this.memberRoutineTemplates = (seed.memberRoutineTemplates ?? []).map((r) => ({ ...r }));
    this.memberTrainingPreferences = (seed.memberTrainingPreferences ?? []).map((p) => ({ ...p }));
    this.memberJournalNotes = (seed.memberJournalNotes ?? []).map((j) => ({ ...j }));
    this.workoutSessions = (seed.workoutSessions ?? []).map((s) => ({
      branchId: 'branch-primary-001',
      clientSessionId: null,
      sourceRoutineId: null,
      routineDayName: null,
      durationSeconds: 0,
      totalVolumeKg: 0,
      totalSets: 0,
      completedSets: 0,
      notes: null,
      bodyWeightKg: null,
      effortMode: 'RIR',
      isBackfill: false,
      status: 'COMPLETED',
      createdAt: now,
      updatedAt: now,
      ...s,
    }));
    this.workoutSetLogs = (seed.workoutSetLogs ?? []).map((l) => ({
      ...l,
    }));
    this.exercisePersonalRecords = (seed.exercisePersonalRecords ?? []).map((r) => ({
      branchId: 'branch-primary-001',
      createdAt: now,
      updatedAt: now,
      ...r,
    }));
    this.bodyProgress = (seed.bodyProgress ?? []).map((bp) => ({
      branchId: 'branch-primary-001',
      createdAt: now,
      updatedAt: now,
      ...bp,
    }));
    this.foods = (seed.foods ?? []).map((f) => ({
      isGlobal: true,
      branchId: null,
      createdAt: now,
      updatedAt: now,
      ...f,
    }));
    this.memberDietPlans = (seed.memberDietPlans ?? []).map((d) => ({
      branchId: 'branch-primary-001',
      createdAt: now,
      updatedAt: now,
      ...d,
    }));
    this.trainers = (seed.trainers ?? []).map((t) => ({
      branchId: 'branch-primary-001',
      specializations: [],
      baseSalaryInPaise: 0,
      commissionRate: 0,
      sessionRateInPaise: 0,
      status: 'ACTIVE',
      joinedAt: now,
      createdAt: now,
      updatedAt: now,
      ...t,
    }));
    this.ptAssignments = (seed.ptAssignments ?? []).map((a) => ({
      branchId: 'branch-primary-001',
      completedSessions: 0,
      status: 'ACTIVE',
      startDate: now,
      createdAt: now,
      updatedAt: now,
      ...a,
    }));
    this.ptSessionLogs = (seed.ptSessionLogs ?? []).map((s) => ({
      branchId: 'branch-primary-001',
      durationMinutes: 60,
      status: 'COMPLETED',
      sessionDate: now,
      createdAt: now,
      ...s,
    }));
    this.trainerPayouts = (seed.trainerPayouts ?? []).map((p) => ({
      branchId: 'branch-primary-001',
      sessionsCompleted: 0,
      status: 'PENDING',
      createdAt: now,
      updatedAt: now,
      ...p,
    }));
    this.products = (seed.products ?? []).map((p) => ({
      branchId: 'branch-primary-001',
      lowStockThreshold: 5,
      isActive: true,
      createdAt: now,
      updatedAt: now,
      ...p,
    }));
    this.posSales = (seed.posSales ?? []).map((s) => ({
      branchId: 'branch-primary-001',
      discountInPaise: 0,
      paymentMethod: 'UPI',
      soldAt: now,
      createdAt: now,
      ...s,
    }));
    this.failNextHealthProbe = false;
  }

  private hydrateUser(user: TestUserRecord, args?: any): any {
    const profile = this.memberProfiles.find((p) => p.userId === user.id) ?? null;
    const base = applySelectAndOmit(user, args);

    const wantsProfile =
      Boolean(args?.include?.memberProfile) ||
      Boolean(args?.select?.memberProfile) ||
      args?.select?.memberProfile !== undefined;

    if (wantsProfile) {
      if (!profile) {
        base.memberProfile = null;
      } else {
        const subArgs = args?.select?.memberProfile?.select?.subscriptions;
        const memberSubs = this.subscriptions
          .filter((s) => s.memberId === profile.id)
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
          .map((sub) => ({
            ...sub,
            plan: this.plans.find((pl) => pl.id === sub.planId) ?? null,
          }));
        const ptArgs = args?.select?.memberProfile?.select?.ptAssignments;
        const memberPtAssignments = this.ptAssignments
          .filter((a) => a.memberId === profile.id)
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
          .map((assign) => ({
            ...assign,
            trainer: this.trainers.find((t) => t.id === assign.trainerId) ?? null,
          }));
        const hydratedProfile: Record<string, any> = args?.select?.memberProfile?.select
          ? applySelectAndOmit(profile, args.select.memberProfile)
          : { ...profile };
        if (subArgs) {
          hydratedProfile.subscriptions = memberSubs.slice(0, subArgs.take ?? memberSubs.length);
        }
        if (ptArgs) {
          hydratedProfile.ptAssignments = memberPtAssignments.slice(
            0,
            ptArgs.take ?? memberPtAssignments.length
          );
        }
        base.memberProfile = hydratedProfile;
      }
    }

    if (args?.include?.assignedMembers) {
      base.assignedMembers = [];
    }
    return base;
  }

  createDelegate(): PrismaClient {
    const db = this;

    const delegate: any = {
      $connect: async () => undefined,
      $disconnect: async () => undefined,
      $queryRaw: async () => {
        if (db.failNextHealthProbe) {
          throw new Error('Isolated test DB probe failure');
        }
        return [{ '?column?': 1 }];
      },
      $transaction: async (cb: (tx: any) => Promise<any>) => {
        const productsSnapshot = db.products.map((p) => ({ ...p }));
        const posSalesSnapshot = db.posSales.map((s) => ({ ...s }));
        try {
          return await cb(delegate);
        } catch (err) {
          db.products = productsSnapshot;
          db.posSales = posSalesSnapshot;
          throw err;
        }
      },

      branch: {
        findMany: async () =>
          [...db.branches].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()),
        findUnique: async ({ where }: any) =>
          db.branches.find((b) => b.id === where?.id) ?? null,
        findFirst: async ({ where }: any) => {
          const conds = where?.OR ?? [];
          return (
            db.branches.find((b) =>
              conds.some((c: any) => {
                if (c.code?.equals) return b.code.toLowerCase() === c.code.equals.toLowerCase();
                if (c.name?.equals) return b.name.toLowerCase() === c.name.equals.toLowerCase();
                return false;
              })
            ) ?? null
          );
        },
        upsert: async ({ where, update, create }: any) => {
          const existing = db.branches.find((b) => b.id === where.id);
          if (existing) {
            Object.assign(existing, update, { updatedAt: new Date() });
            return existing;
          }
          const now = new Date();
          const rec: TestBranchRecord = {
            id: create.id ?? `br-${crypto.randomUUID().slice(0, 8)}`,
            name: create.name,
            code: create.code,
            location: create.location,
            status: create.status ?? 'ACTIVE',
            createdAt: now,
            updatedAt: now,
          };
          db.branches.push(rec);
          return rec;
        },
        create: async ({ data }: any) => {
          const now = new Date();
          const rec: TestBranchRecord = {
            id: data.id ?? `br-${crypto.randomUUID().slice(0, 8)}`,
            name: data.name,
            code: data.code,
            location: data.location,
            status: data.status ?? 'ACTIVE',
            createdAt: now,
            updatedAt: now,
          };
          db.branches.push(rec);
          return rec;
        },
        update: async ({ where, data }: any) => {
          const target = db.branches.find((b) => b.id === where.id);
          if (!target) return null;
          Object.assign(target, data, { updatedAt: new Date() });
          return target;
        },
      },

      user: {
        findUnique: async (args: any) => {
          const where = args?.where ?? {};
          const found = db.users.find((u) => {
            if (where.id !== undefined) return u.id === where.id;
            if (where.email !== undefined) return u.email === where.email;
            return false;
          });
          return found ? db.hydrateUser(found, args) : null;
        },

        findMany: async (args: any = {}) => {
          let rows = [...db.users];
          if (args.where?.role) {
            if (typeof args.where.role === 'string') {
              rows = rows.filter((u) => u.role === args.where.role);
            } else if (Array.isArray(args.where?.role?.in)) {
              rows = rows.filter((u) => args.where.role.in.includes(u.role));
            }
          }
          rows = rows.filter((u) => matchesBranchWhere(u.branchId, args.where));

          if (Array.isArray(args.orderBy) || args.orderBy) {
            const orders = Array.isArray(args.orderBy) ? args.orderBy : [args.orderBy];
            rows.sort((a, b) => {
              for (const ord of orders) {
                if (ord.createdAt) {
                  const cmp = a.createdAt.getTime() - b.createdAt.getTime();
                  if (cmp !== 0) return ord.createdAt === 'desc' ? -cmp : cmp;
                }
                if (ord.memberProfile?.memberId) {
                  const pa = db.memberProfiles.find((p) => p.userId === a.id)?.memberId ?? '';
                  const pb = db.memberProfiles.find((p) => p.userId === b.id)?.memberId ?? '';
                  const cmp = pa.localeCompare(pb, 'en', { numeric: true });
                  if (cmp !== 0) return ord.memberProfile.memberId === 'desc' ? -cmp : cmp;
                }
                if (ord.id) {
                  const cmp = a.id.localeCompare(b.id);
                  if (cmp !== 0) return ord.id === 'desc' ? -cmp : cmp;
                }
              }
              return 0;
            });
          }

          if (args.cursor?.id) {
            const idx = rows.findIndex((u) => u.id === args.cursor.id);
            if (idx >= 0) {
              rows = rows.slice(idx + (args.skip ?? 0));
            }
          }
          if (args.take !== undefined) {
            rows = rows.slice(0, args.take);
          }

          return rows.map((u) => db.hydrateUser(u, args));
        },

        create: async (args: any) => {
          const now = new Date();
          const id = args.data.id ?? `u-${crypto.randomUUID().slice(0, 8)}`;
          const newUser: TestUserRecord = {
            id,
            email: args.data.email,
            password: args.data.password,
            role: args.data.role ?? 'MEMBER',
            branchId: args.data.branchId ?? 'branch-primary-001',
            firstName: args.data.firstName,
            lastName: args.data.lastName,
            phone: args.data.phone ?? null,
            resetOtp: null,
            resetOtpExpiry: null,
            phoneOtp: null,
            phoneOtpExpiry: null,
            createdAt: args.data.createdAt ?? now,
            updatedAt: now,
          };
          db.users.push(newUser);

          if (args.data.memberProfile?.create) {
            const p = args.data.memberProfile.create;
            const newProfile: TestMemberProfileRecord = {
              id: `mp-${crypto.randomUUID().slice(0, 8)}`,
              userId: id,
              branchId: p.branchId ?? newUser.branchId ?? 'branch-primary-001',
              memberId: p.memberId,
              qrCode: p.qrCode ?? `LAKZEE-QR-${p.memberId}`,
              whatsappNumber: p.whatsappNumber ?? null,
              notificationsEnabled: p.notificationsEnabled ?? true,
              gender: p.gender ?? 'MALE',
              dob: p.dob ?? null,
              height: p.height ?? null,
              heightCm: p.heightCm ?? null,
              bloodGroup: p.bloodGroup ?? null,
              address: p.address ?? null,
              emergencyContact: p.emergencyContact ?? null,
              photoUrl: p.photoUrl ?? null,
              trainerId: null,
              joiningDate: p.joiningDate ?? now,
              createdAt: now,
              updatedAt: now,
            };
            db.memberProfiles.push(newProfile);
          }

          return db.hydrateUser(newUser, args);
        },

        update: async (args: any) => {
          const target = db.users.find((u) => u.id === args.where.id);
          if (!target) {
            const err: any = new Error('Record not found');
            err.code = 'P2025';
            throw err;
          }

          const { memberProfile: profileOp, ...userFields } = args.data;
          for (const [k, v] of Object.entries(userFields)) {
            if (v !== undefined) (target as any)[k] = v;
          }
          target.updatedAt = new Date();

          if (profileOp?.update) {
            const existingProfile = db.memberProfiles.find((p) => p.userId === target.id);
            if (existingProfile) {
              for (const [k, v] of Object.entries(profileOp.update)) {
                if (v !== undefined) (existingProfile as any)[k] = v;
              }
              existingProfile.updatedAt = new Date();
            }
          } else if (profileOp?.create) {
            const now = new Date();
            db.memberProfiles.push({
              id: `mp-${crypto.randomUUID().slice(0, 8)}`,
              userId: target.id,
              memberId: profileOp.create.memberId,
              qrCode: `LAKZEE-QR-${profileOp.create.memberId}`,
              gender: profileOp.create.gender ?? 'MALE',
              dob: profileOp.create.dob ?? null,
              bloodGroup: profileOp.create.bloodGroup ?? null,
              address: profileOp.create.address ?? null,
              emergencyContact: profileOp.create.emergencyContact ?? null,
              photoUrl: profileOp.create.photoUrl ?? null,
              trainerId: null,
              joiningDate: now,
              createdAt: now,
              updatedAt: now,
            });
          }

          return db.hydrateUser(target, args);
        },

        delete: async (args: any) => {
          const idx = db.users.findIndex((u) => u.id === args.where.id);
          if (idx === -1) {
            const err: any = new Error('Record not found');
            err.code = 'P2025';
            throw err;
          }
          const [removed] = db.users.splice(idx, 1);
          return removed;
        },

        count: async (args?: any) => {
          let rows = [...db.users];
          if (args?.where?.role) {
            rows = rows.filter((u) => u.role === args.where.role);
          }
          rows = rows.filter((u) => matchesBranchWhere(u.branchId, args?.where));
          if (args?.where?.createdAt?.gte) {
            rows = rows.filter((u) => u.createdAt >= args.where.createdAt.gte);
          }
          if (args?.where?.createdAt?.lt) {
            rows = rows.filter((u) => u.createdAt < args.where.createdAt.lt);
          }
          return rows.length;
        },

        updateMany: async (args: any) => {
          let count = 0;
          for (const u of db.users) {
            if (args?.where?.branchId === null && u.branchId != null) continue;
            Object.assign(u, args.data);
            count++;
          }
          return { count };
        },
      },

      memberProfile: {
        findMany: async (args: any = {}) => {
          let rows = [...db.memberProfiles];
          const where = args.where;
          rows = rows.filter((p) => matchesBranchWhere(p.branchId, where));
          const profileOrArrays: any[] = [];
          if (Array.isArray(where?.OR)) profileOrArrays.push(where.OR);
          if (Array.isArray(where?.AND)) {
            for (const clause of where.AND) {
              if (clause && Array.isArray(clause.OR)) {
                profileOrArrays.push(clause.OR);
              }
            }
          }
          for (const orArr of profileOrArrays) {
            const idOrNameConds = orArr.filter((c: any) => !('branchId' in c));
            if (idOrNameConds.length > 0) {
              rows = rows.filter((p) => {
                const user = db.users.find((u) => u.id === p.userId);
                return idOrNameConds.some((cond: any) => {
                  if (cond.memberId?.equals) return p.memberId.toLowerCase() === cond.memberId.equals.toLowerCase();
                  if (cond.qrCode?.equals) return p.qrCode.toLowerCase() === cond.qrCode.equals.toLowerCase();
                  if (cond.user?.firstName?.contains && user) {
                    return user.firstName.toLowerCase().includes(cond.user.firstName.contains.toLowerCase());
                  }
                  if (cond.user?.lastName?.contains && user) {
                    return user.lastName.toLowerCase().includes(cond.user.lastName.contains.toLowerCase());
                  }
                  return false;
                });
              });
            }
          }
          if (where?.subscriptions?.some) {
            const { endDate, status } = where.subscriptions.some;
            rows = rows.filter((p) =>
              db.subscriptions.some(
                (s) =>
                  s.memberId === p.id &&
                  (!status || s.status === status) &&
                  (!endDate?.gte || s.endDate >= endDate.gte)
              )
            );
          }
          if (where?.user?.createdAt?.gte) {
            rows = rows.filter((p) => {
              const user = db.users.find((u) => u.id === p.userId);
              return user && user.createdAt >= where.user.createdAt.gte;
            });
          }
          if (where?.dob?.not === null) {
            rows = rows.filter((p) => p.dob !== null);
          }
          return rows.map((p) => {
            const user = db.users.find((u) => u.id === p.userId);
            const subs = db.subscriptions
              .filter((s) => s.memberId === p.id)
              .map((s) => ({ ...s, plan: db.plans.find((pl) => pl.id === s.planId) ?? null }));
            const out: Record<string, any> = args.select ? applySelectAndOmit(p, args) : { ...p };
            if (args.select?.user) out.user = user ? applySelectAndOmit(user, args.select.user) : null;
            if (args.select?.subscriptions) out.subscriptions = subs;
            return out;
          });
        },

        findUnique: async (args: any) => {
          const where = args?.where ?? {};
          const found = db.memberProfiles.find((p) => {
            if (where.id !== undefined) return p.id === where.id;
            if (where.memberId !== undefined) return p.memberId === where.memberId;
            if (where.userId !== undefined) return p.userId === where.userId;
            return false;
          });
          if (!found) return null;
          const out = applySelectAndOmit(found, args);
          if (args?.include?.user) {
            const user = db.users.find((u) => u.id === found.userId) ?? null;
            out.user = user ? applySelectAndOmit(user, args.include.user) : null;
          }
          if (args?.include?.branch) {
            out.branch = db.branches.find((b) => b.id === (found.branchId ?? 'branch-primary-001')) ?? null;
          }
          if (args?.include?.subscriptions) {
            const subCfg = args.include.subscriptions;
            let subs = db.subscriptions
              .filter((s) => s.memberId === found.id)
              .map((s) => ({
                ...s,
                ...(subCfg.include?.plan ? { plan: db.plans.find((pl) => pl.id === s.planId) ?? null } : {}),
              }));
            subs.sort((a, b) => b.endDate.getTime() - a.endDate.getTime());
            if (subCfg.take) subs = subs.slice(0, subCfg.take);
            out.subscriptions = subs;
          }
          return out;
        },

        findFirst: async (args: any) => {
          const where = args?.where ?? {};
          const found = db.memberProfiles.find((p) => {
            if (!matchesBranchWhere(p.branchId, where)) return false;
            if (where.id !== undefined && p.id !== where.id) return false;
            if (where.memberId !== undefined) {
              const eq = typeof where.memberId === 'object' ? where.memberId.equals : where.memberId;
              if (eq && p.memberId.toLowerCase() !== String(eq).toLowerCase()) return false;
            }
            if (where.qrCode !== undefined) {
              const eq = typeof where.qrCode === 'object' ? where.qrCode.equals : where.qrCode;
              if (eq && p.qrCode.toLowerCase() !== String(eq).toLowerCase()) return false;
            }
            if (where.userId !== undefined && p.userId !== where.userId) return false;
            if (Array.isArray(where.OR)) {
              const idOrClauses = where.OR.filter((c: any) => c && ('id' in c || 'userId' in c));
              if (idOrClauses.length > 0) {
                const matchedOr = idOrClauses.some((c: any) => {
                  if (c.id !== undefined && p.id === c.id) return true;
                  if (c.userId !== undefined && p.userId === c.userId) return true;
                  return false;
                });
                if (!matchedOr) return false;
              }
            }
            return true;
          });
          if (!found) return null;
          const out = applySelectAndOmit(found, args);
          if (args?.include?.user) {
            const user = db.users.find((u) => u.id === found.userId) ?? null;
            out.user = user ? applySelectAndOmit(user, args.include.user) : null;
          }
          if (args?.include?.branch) {
            out.branch = db.branches.find((b) => b.id === (found.branchId ?? 'branch-primary-001')) ?? null;
          }
          return out;
        },

        update: async ({ where, data, select }: any) => {
          const target = db.memberProfiles.find((p) =>
            where?.id !== undefined ? p.id === where.id : p.userId === where?.userId
          );
          if (!target) {
            const err: any = new Error('MemberProfile not found');
            err.code = 'P2025';
            throw err;
          }
          Object.assign(target, data, { updatedAt: new Date() });
          return applySelectAndOmit(target, { select });
        },

        updateMany: async (args: any) => {
          let count = 0;
          for (const p of db.memberProfiles) {
            if (args?.where?.trainerId !== undefined && p.trainerId !== args.where.trainerId) continue;
            if (args?.where?.branchId === null && p.branchId != null) continue;
            Object.assign(p, args.data);
            count++;
          }
          return { count };
        },

        delete: async (args: any) => {
          const idx = db.memberProfiles.findIndex((p) => p.id === args.where.id);
          if (idx === -1) return null;
          const [removed] = db.memberProfiles.splice(idx, 1);
          return removed;
        },
      },

      refreshSession: {
        create: async ({ data }: any) => {
          const rec: TestRefreshSessionRecord & { createdAt?: Date } = {
            ...data,
            revokedAt: null,
            replacedById: null,
            createdAt: new Date(),
          };
          db.refreshSessions.push(rec);
          return rec;
        },
        findMany: async (args: any = {}) => {
          const w = args.where ?? {};
          return db.refreshSessions.filter((s: any) => {
            if (w.revokedAt === null && s.revokedAt !== null) return false;
            if (w.expiresAt?.gte && s.expiresAt < w.expiresAt.gte) return false;
            if (w.createdAt?.gte && (s.createdAt ?? new Date()) < w.createdAt.gte) return false;
            if (Array.isArray(w.user?.role?.in)) {
              const user = db.users.find((u) => u.id === s.userId);
              if (!user || !w.user.role.in.includes(user.role)) return false;
            }
            return true;
          });
        },
        findUnique: async ({ where }: any) =>
          db.refreshSessions.find((s) =>
            where.tokenHash ? s.tokenHash === where.tokenHash : s.id === where.id
          ) ?? null,
        update: async ({ where, data }: any) => {
          const target = db.refreshSessions.find((s) => s.id === where.id);
          if (target) Object.assign(target, data);
          return target ?? null;
        },
        updateMany: async ({ where, data }: any) => {
          let count = 0;
          for (const s of db.refreshSessions) {
            if (where?.familyId && s.familyId !== where.familyId) continue;
            if (where?.tokenHash && s.tokenHash !== where.tokenHash) continue;
            if (where?.userId && s.userId !== where.userId) continue;
            if (where?.revokedAt === null && s.revokedAt !== null) continue;
            Object.assign(s, data);
            count++;
          }
          return { count };
        },
      },

      membershipPlan: {
        findMany: async (args: any = {}) => {
          const w = args?.where ?? {};
          let rows = db.plans.filter((p) => {
            if (typeof w.isActive === 'boolean' && Boolean(p.isActive) !== w.isActive) {
              return false;
            }
            return matchesBranchWhere(p.branchId, w);
          });
          if (Array.isArray(args?.orderBy)) {
            rows = [...rows].sort((a, b) => {
              const activeDiff = Number(Boolean(b.isActive)) - Number(Boolean(a.isActive));
              if (activeDiff !== 0) return activeDiff;
              return Number(a.price) - Number(b.price);
            });
          } else if (args?.orderBy?.price === 'asc') {
            rows = [...rows].sort((a, b) => Number(a.price) - Number(b.price));
          }
          return rows;
        },
        findUnique: async ({ where }: any) => db.plans.find((p) => p.id === where.id) ?? null,
        create: async ({ data }: any) => {
          const now = new Date();
          const priceNum = Number(data.price);
          const gstNum = Number(data.gstPercentage ?? data.taxPercent ?? 18.0);
          const plan: TestMembershipPlanRecord = {
            id: `plan-${crypto.randomUUID().slice(0, 8)}`,
            branchId: data.branchId ?? 'branch-primary-001',
            name: data.name,
            description: data.description ?? null,
            price: priceNum,
            priceInPaise: data.priceInPaise ?? Math.round(priceNum * 100),
            durationDays: Number(data.durationDays),
            gstPercentage: gstNum,
            taxPercent: data.taxPercent ?? gstNum,
            isActive: data.isActive ?? true,
            createdAt: now,
            updatedAt: now,
          };
          db.plans.push(plan);
          return plan;
        },
        update: async ({ where, data }: any) => {
          const target = db.plans.find((p) => p.id === where.id);
          if (target) Object.assign(target, data, { updatedAt: new Date() });
          return target ?? null;
        },
        updateMany: async ({ where, data }: any) => {
          let count = 0;
          for (const p of db.plans) {
            if (where?.branchId === null && p.branchId != null) continue;
            Object.assign(p, data);
            count++;
          }
          return { count };
        },
      },

      subscription: {
        count: async (args: any = {}) =>
          db.subscriptions.filter((s) => matchesBranchWhere(s.branchId, args?.where)).length,
        findMany: async (args: any = {}) => {
          let rows = [...db.subscriptions];
          const w = args.where ?? {};
          rows = rows.filter((s) => matchesBranchWhere(s.branchId, w));
          if (w.memberId) {
            rows = rows.filter((s) => s.memberId === w.memberId);
          }
          if (w.paymentStatus) {
            rows = rows.filter((s) => s.paymentStatus === w.paymentStatus);
          }
          if (typeof w.status === 'string') {
            rows = rows.filter((s) => s.status === w.status);
          } else if (Array.isArray(w.status?.in)) {
            rows = rows.filter((s) => w.status.in.includes(s.status));
          } else if (Array.isArray(w.status?.notIn)) {
            rows = rows.filter((s) => !w.status.notIn.includes(s.status));
          }
          if (w.createdAt?.gte) {
            rows = rows.filter((s) => s.createdAt >= w.createdAt.gte);
          }
          if (w.createdAt?.lt) {
            rows = rows.filter((s) => s.createdAt < w.createdAt.lt);
          }
          if (w.startDate?.gte) {
            rows = rows.filter((s) => s.startDate >= w.startDate.gte);
          }
          if (w.startDate?.lt) {
            rows = rows.filter((s) => s.startDate < w.startDate.lt);
          }
          if (w.startDate?.lte) {
            rows = rows.filter((s) => s.startDate <= w.startDate.lte);
          }
          if (w.endDate?.gte) {
            rows = rows.filter((s) => s.endDate >= w.endDate.gte);
          }
          if (w.endDate?.lte) {
            rows = rows.filter((s) => s.endDate <= w.endDate.lte);
          }
          if (w.endDate?.lt) {
            rows = rows.filter((s) => s.endDate < w.endDate.lt);
          }
          const allOrClauses: any[] = [];
          if (Array.isArray(w.OR)) allOrClauses.push(w.OR);
          if (Array.isArray(w.AND)) {
            for (const clause of w.AND) {
              if (clause && Array.isArray(clause.OR)) {
                allOrClauses.push(clause.OR);
              }
            }
          }
          for (const orArr of allOrClauses) {
            const nonBranchOr = orArr.filter((cond: any) => !('branchId' in cond));
            if (nonBranchOr.length > 0) {
              rows = rows.filter((s) =>
                nonBranchOr.some((cond: any) => {
                  if (cond.status && s.status === cond.status) return true;
                  if (cond.endDate?.lt && s.endDate < cond.endDate.lt) return true;
                  return false;
                })
              );
            }
          }
          if (w.member?.subscriptions?.none) {
            const noneCond = w.member.subscriptions.none;
            rows = rows.filter(
              (s) =>
                !db.subscriptions.some(
                  (other) =>
                    other.memberId === s.memberId &&
                    (!noneCond.status || other.status === noneCond.status) &&
                    (!noneCond.endDate?.gte || other.endDate >= noneCond.endDate.gte)
                )
            );
          }
          return rows.map((s) => {
            const member = db.memberProfiles.find((m) => m.id === s.memberId);
            const user = member ? db.users.find((u) => u.id === member.userId) : null;
            const plan = db.plans.find((pl) => pl.id === s.planId) ?? null;
            const branch = db.branches.find((b) => b.id === (s.branchId ?? 'branch-primary-001')) ?? null;
            return {
              ...s,
              plan,
              branch,
              member: member ? { ...member, user } : null,
            };
          });
        },
        findFirst: async ({ where, orderBy }: any = {}) => {
          let rows = db.subscriptions.filter(
            (s) =>
              (!where?.memberId || s.memberId === where.memberId) &&
              (!where?.status || s.status === where.status)
          );
          if (orderBy?.endDate === 'desc') {
            rows = rows.sort((a, b) => b.endDate.getTime() - a.endDate.getTime());
          } else if (orderBy?.createdAt === 'desc') {
            rows = rows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
          }
          const found = rows[0] ?? null;
          if (!found) return null;
          return {
            ...found,
            plan: db.plans.find((pl) => pl.id === found.planId) ?? null,
          };
        },
        create: async ({ data }: any) => {
          const now = new Date();
          const sub: TestSubscriptionRecord = {
            id: `sub-${crypto.randomUUID().slice(0, 8)}`,
            branchId: data.branchId ?? 'branch-primary-001',
            memberId: data.memberId,
            planId: data.planId,
            startDate: new Date(data.startDate),
            endDate: new Date(data.endDate),
            status: data.status ?? 'ACTIVE',
            paymentStatus: data.paymentStatus ?? 'PAID',
            paymentMethod: data.paymentMethod ?? 'CASH',
            balanceAmount: Number(data.balanceAmount ?? 0),
            createdAt: now,
            updatedAt: now,
          };
          db.subscriptions.push(sub);
          return {
            ...sub,
            plan: db.plans.find((pl) => pl.id === sub.planId) ?? null,
          };
        },
        update: async ({ where, data }: any) => {
          const target = db.subscriptions.find((s) => s.id === where.id);
          if (!target) return null;
          Object.assign(target, data, { updatedAt: new Date() });
          return target;
        },
        updateMany: async ({ where, data }: any) => {
          let count = 0;
          for (const s of db.subscriptions) {
            if (where?.branchId === null && s.branchId != null) continue;
            if (where?.status && s.status !== where.status) continue;
            if (where?.endDate?.lt && !(s.endDate < where.endDate.lt)) continue;
            Object.assign(s, data);
            count++;
          }
          return { count };
        },
        deleteMany: async ({ where }: any) => {
          const before = db.subscriptions.length;
          db.subscriptions = db.subscriptions.filter((s) => s.memberId !== where?.memberId);
          return { count: before - db.subscriptions.length };
        },
      },

      attendance: {
        count: async (args: any = {}) => {
          const w = args?.where ?? {};
          return db.attendances.filter((a) => {
            if (!matchesBranchWhere(a.branchId, w)) return false;
            if (w.date?.gte && new Date(a.date) < new Date(w.date.gte)) return false;
            if (w.checkIn?.gte && new Date(a.checkIn) < new Date(w.checkIn.gte)) return false;
            if (w.checkIn?.lte && new Date(a.checkIn) > new Date(w.checkIn.lte)) return false;
            return true;
          }).length;
        },
        findMany: async (args: any = {}) => {
          const w = args?.where ?? {};
          return db.attendances
            .filter((a) => {
              if (!matchesBranchWhere(a.branchId, w)) return false;
              if (w.checkIn?.gte && new Date(a.checkIn) < new Date(w.checkIn.gte)) return false;
              if (w.checkIn?.lte && new Date(a.checkIn) > new Date(w.checkIn.lte)) return false;
              if (w.date?.gte && new Date(a.date) < new Date(w.date.gte)) return false;
              return true;
            })
            .sort((a, b) => b.checkIn.getTime() - a.checkIn.getTime())
            .map((a) => {
              const member = db.memberProfiles.find((m) => m.id === a.memberId) ?? null;
              const user = member ? db.users.find((u) => u.id === member.userId) ?? null : null;
              return {
                ...a,
                member: member ? { ...member, user } : null,
              };
            });
        },
        findFirst: async ({ where }: any) =>
          db.attendances.find((a) => a.memberId === where?.memberId && a.checkOut === null) ?? null,
        create: async ({ data }: any) => {
          const rec: TestAttendanceRecord = {
            id: `att-${crypto.randomUUID().slice(0, 8)}`,
            branchId: data.branchId ?? 'branch-primary-001',
            memberId: data.memberId,
            date: data.date,
            checkIn: data.checkIn ?? data.date,
            checkOut: null,
          };
          db.attendances.push(rec);
          return rec;
        },
        update: async ({ where, data }: any) => {
          const target = db.attendances.find((a) => a.id === where.id);
          if (target) Object.assign(target, data);
          return target ?? null;
        },
        deleteMany: async ({ where }: any) => {
          const before = db.attendances.length;
          db.attendances = db.attendances.filter((a) => a.memberId !== where?.memberId);
          return { count: before - db.attendances.length };
        },
        updateMany: async ({ where, data }: any) => {
          let count = 0;
          for (const a of db.attendances) {
            if (where?.branchId === null && a.branchId != null) continue;
            Object.assign(a, data);
            count++;
          }
          return { count };
        },
      },

      invoice: {
        findMany: async ({ where }: any = {}) =>
          where?.memberId ? db.invoices.filter((i) => i.memberId === where.memberId) : db.invoices,
        findUnique: async ({ where }: any) =>
          db.invoices.find((i) => (where?.id ? i.id === where.id : where?.invoiceNumber ? i.invoiceNumber === where.invoiceNumber : false)) ?? null,
        findFirst: async ({ where }: any = {}) =>
          db.invoices.find(
            (i) =>
              (!where?.branchId || (i.branchId ?? 'branch-primary-001') === where.branchId) &&
              (!where?.memberId || i.memberId === where.memberId)
          ) ?? null,
        create: async ({ data }: any) => {
          if (data.invoiceNumber && db.invoices.some((i) => i.invoiceNumber === data.invoiceNumber)) {
            const err: any = new Error('Unique constraint failed on invoiceNumber');
            err.code = 'P2002';
            err.meta = { target: ['invoiceNumber'] };
            throw err;
          }
          const rec = {
            id: `inv-${crypto.randomUUID().slice(0, 8)}`,
            branchId: data.branchId ?? 'branch-primary-001',
            invoiceNumber: data.invoiceNumber,
            memberId: data.memberId,
            subscriptionId: data.subscriptionId ?? null,
            subtotal: Number(data.subtotal),
            discount: Number(data.discount ?? 0),
            gstAmount: Number(data.gstAmount),
            totalAmount: Number(data.totalAmount),
            status: data.status ?? 'PENDING',
            createdAt: new Date(),
          };
          db.invoices.push(rec);
          return rec;
        },
        update: async ({ where, data }: any) => {
          const target = db.invoices.find((i) => i.id === where.id);
          if (!target) return null;
          Object.assign(target, data);
          return target;
        },
        updateMany: async ({ where, data }: any) => {
          let count = 0;
          for (const inv of db.invoices) {
            if (where?.branchId === null && inv.branchId != null) continue;
            Object.assign(inv, data);
            count++;
          }
          return { count };
        },
        deleteMany: async ({ where }: any) => {
          const before = db.invoices.length;
          db.invoices = db.invoices.filter((i) => i.memberId !== where?.memberId);
          return { count: before - db.invoices.length };
        },
      },

      payment: {
        count: async (args: any = {}) => {
          const w = args?.where ?? {};
          return db.payments.filter(
            (p) =>
              matchesBranchWhere(p.branchId, w) &&
              (!w.status || p.status === w.status) &&
              (!w.invoiceNumber?.startsWith ||
                (typeof p.invoiceNumber === 'string' && p.invoiceNumber.startsWith(w.invoiceNumber.startsWith)))
          ).length;
        },
        findUnique: async ({ where }: any) => {
          const found =
            db.payments.find(
              (p) =>
                (where?.id !== undefined && p.id === where.id) ||
                (where?.razorpayOrderId !== undefined && p.razorpayOrderId === where.razorpayOrderId) ||
                (where?.razorpayPaymentId !== undefined && p.razorpayPaymentId === where.razorpayPaymentId) ||
                (where?.utrNumber !== undefined && p.utrNumber === where.utrNumber) ||
                (where?.invoiceNumber !== undefined && p.invoiceNumber === where.invoiceNumber)
            ) ?? null;
          if (!found) return null;
          const member = found.memberId ? db.memberProfiles.find((m) => m.id === found.memberId) ?? null : null;
          const user = member ? db.users.find((u) => u.id === member.userId) ?? null : null;
          const plan = found.planId ? db.plans.find((pl) => pl.id === found.planId) ?? null : null;
          const invoice = found.invoiceId ? db.invoices.find((inv) => inv.id === found.invoiceId) ?? null : null;
          const branch = db.branches.find((b) => b.id === (found.branchId ?? 'branch-primary-001')) ?? null;
          return {
            ...found,
            member: member ? { ...member, user } : null,
            plan,
            invoice,
            branch,
          };
        },
        findFirst: async ({ where }: any = {}) => {
          const w = where ?? {};
          const found =
            db.payments.find(
              (p) =>
                matchesBranchWhere(p.branchId, w) &&
                (!w.razorpayOrderId || p.razorpayOrderId === w.razorpayOrderId) &&
                (!w.razorpayPaymentId || p.razorpayPaymentId === w.razorpayPaymentId) &&
                (!w.memberId || p.memberId === w.memberId) &&
                (!w.status || p.status === w.status)
            ) ?? null;
          if (!found) return null;
          const member = found.memberId ? db.memberProfiles.find((m) => m.id === found.memberId) ?? null : null;
          const user = member ? db.users.find((u) => u.id === member.userId) ?? null : null;
          const plan = found.planId ? db.plans.find((pl) => pl.id === found.planId) ?? null : null;
          const invoice = found.invoiceId ? db.invoices.find((inv) => inv.id === found.invoiceId) ?? null : null;
          const branch = db.branches.find((b) => b.id === (found.branchId ?? 'branch-primary-001')) ?? null;
          return {
            ...found,
            member: member ? { ...member, user } : null,
            plan,
            invoice,
            branch,
          };
        },
        create: async ({ data }: any) => {
          if (data.razorpayOrderId && db.payments.some((p) => p.razorpayOrderId === data.razorpayOrderId)) {
            const err: any = new Error('Unique constraint failed on razorpayOrderId');
            err.code = 'P2002';
            throw err;
          }
          if (data.razorpayPaymentId && db.payments.some((p) => p.razorpayPaymentId === data.razorpayPaymentId)) {
            const err: any = new Error('Unique constraint failed on razorpayPaymentId');
            err.code = 'P2002';
            throw err;
          }
          if (data.utrNumber && db.payments.some((p) => p.utrNumber === data.utrNumber)) {
            const err: any = new Error('Unique constraint failed on utrNumber');
            err.code = 'P2002';
            throw err;
          }
          if (data.invoiceNumber && db.payments.some((p) => p.invoiceNumber === data.invoiceNumber)) {
            const err: any = new Error('Unique constraint failed on invoiceNumber');
            err.code = 'P2002';
            throw err;
          }
          const rec = {
            id: data.id ?? `pay-${crypto.randomUUID().slice(0, 8)}`,
            branchId: data.branchId ?? 'branch-primary-001',
            invoiceId: data.invoiceId ?? null,
            memberId: data.memberId ?? null,
            planId: data.planId ?? null,
            amount: Number(data.amount),
            amountInPaise: data.amountInPaise ?? Math.round(Number(data.amount) * 100),
            currency: data.currency ?? 'INR',
            method: data.method,
            transactionId: data.transactionId ?? null,
            utrNumber: data.utrNumber ?? null,
            upiAccountUsed: data.upiAccountUsed ?? null,
            razorpayOrderId: data.razorpayOrderId ?? null,
            razorpayPaymentId: data.razorpayPaymentId ?? null,
            razorpaySignature: data.razorpaySignature ?? null,
            invoiceNumber: data.invoiceNumber ?? null,
            receiptUrl: data.receiptUrl ?? null,
            previousExpiryDate: data.previousExpiryDate ? new Date(data.previousExpiryDate) : null,
            newExpiryDate: data.newExpiryDate ? new Date(data.newExpiryDate) : null,
            status: data.status ?? 'COMPLETED',
            paymentDate: data.paymentDate ? new Date(data.paymentDate) : new Date(),
            submittedAt: data.submittedAt ? new Date(data.submittedAt) : null,
            paidAt: data.paidAt ? new Date(data.paidAt) : null,
            verifiedByUserId: data.verifiedByUserId ?? null,
            verifiedAt: data.verifiedAt ? new Date(data.verifiedAt) : null,
            rejectionReason: data.rejectionReason ?? null,
            failureReason: data.failureReason ?? null,
            notes: data.notes ?? null,
          };
          db.payments.push(rec);
          return rec;
        },
        update: async ({ where, data }: any) => {
          const target = db.payments.find(
            (p) =>
              (where?.id !== undefined && p.id === where.id) ||
              (where?.razorpayOrderId !== undefined && p.razorpayOrderId === where.razorpayOrderId)
          );
          if (!target) {
            const err: any = new Error('Record not found');
            err.code = 'P2025';
            throw err;
          }
          if (
            data.razorpayPaymentId &&
            db.payments.some((p) => p.id !== target.id && p.razorpayPaymentId === data.razorpayPaymentId)
          ) {
            const err: any = new Error('Unique constraint failed on razorpayPaymentId');
            err.code = 'P2002';
            throw err;
          }
          if (
            data.invoiceNumber &&
            db.payments.some((p) => p.id !== target.id && p.invoiceNumber === data.invoiceNumber)
          ) {
            const err: any = new Error('Unique constraint failed on invoiceNumber');
            err.code = 'P2002';
            throw err;
          }
          Object.assign(target, data);
          return target;
        },
        updateMany: async ({ where, data }: any) => {
          let count = 0;
          for (const p of db.payments) {
            if (where?.branchId === null && p.branchId != null) continue;
            Object.assign(p, data);
            count++;
          }
          return { count };
        },
        deleteMany: async () => ({ count: 0 }),
        findMany: async (args: any = {}) => {
          const w = args?.where ?? {};
          let rows = db.payments.filter((p) => matchesBranchWhere(p.branchId, w));
          if (w.memberId) rows = rows.filter((p) => p.memberId === w.memberId);
          if (w.status) {
            if (typeof w.status === 'string') rows = rows.filter((p) => p.status === w.status);
            else if (Array.isArray(w.status?.in)) rows = rows.filter((p) => w.status.in.includes(p.status));
          }
          if (w.method) rows = rows.filter((p) => p.method === w.method);
          if (w.paymentDate?.gte) rows = rows.filter((p) => p.paymentDate >= w.paymentDate.gte);
          if (w.paymentDate?.lt) rows = rows.filter((p) => p.paymentDate < w.paymentDate.lt);
          if (w.paymentDate?.lte) rows = rows.filter((p) => p.paymentDate <= w.paymentDate.lte);
          if (w.razorpayOrderId?.not === null) {
            rows = rows.filter((p) => p.razorpayOrderId !== null && p.razorpayOrderId !== undefined);
          }
          rows.sort((a, b) => b.paymentDate.getTime() - a.paymentDate.getTime());
          const sliced = typeof args.take === 'number' ? rows.slice(0, args.take) : rows;
          return sliced.map((p) => {
            const member = p.memberId ? db.memberProfiles.find((m) => m.id === p.memberId) ?? null : null;
            const user = member ? db.users.find((u) => u.id === member.userId) ?? null : null;
            const plan = p.planId ? db.plans.find((pl) => pl.id === p.planId) ?? null : null;
            const invoice = p.invoiceId ? db.invoices.find((inv) => inv.id === p.invoiceId) ?? null : null;
            const branch = db.branches.find((b) => b.id === (p.branchId ?? 'branch-primary-001')) ?? null;
            return {
              ...p,
              member: member ? { ...member, user } : null,
              plan,
              invoice,
              branch,
            };
          });
        },
      },

      dietPlan: {
        findFirst: async ({ where, orderBy }: any = {}) => {
          let rows = db.dietPlans.filter((d) => {
            if (where?.memberId !== undefined && d.memberId !== where.memberId) return false;
            if (where?.isActive !== undefined && d.isActive !== where.isActive) return false;
            return true;
          });
          if (orderBy?.createdAt === 'desc') {
            rows = [...rows].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
          }
          return rows[0] ? { ...rows[0] } : null;
        },
        updateMany: async ({ where, data }: any = {}) => {
          let count = 0;
          for (const d of db.dietPlans) {
            if (where?.memberId !== undefined && d.memberId !== where.memberId) continue;
            if (where?.isActive !== undefined && d.isActive !== where.isActive) continue;
            Object.assign(d, data, { updatedAt: new Date() });
            count++;
          }
          return { count };
        },
        create: async ({ data }: any) => {
          const now = new Date();
          const rec = {
            id: data.id ?? `dp-${crypto.randomUUID().slice(0, 8)}`,
            memberId: data.memberId,
            assignedBy: data.assignedBy ?? null,
            title: data.title ?? 'Personalized Diet Plan',
            notes: data.notes ?? null,
            mealsData: data.mealsData,
            isActive: data.isActive ?? true,
            createdAt: now,
            updatedAt: now,
          };
          db.dietPlans.push(rec);
          return { ...rec };
        },
        deleteMany: async ({ where }: any = {}) => {
          const before = db.dietPlans.length;
          if (where?.memberId) {
            db.dietPlans = db.dietPlans.filter((d) => d.memberId !== where.memberId);
          } else {
            db.dietPlans = [];
          }
          return { count: before - db.dietPlans.length };
        },
      },
      workoutRoutine: {
        findFirst: async ({ where, orderBy }: any = {}) => {
          let rows = db.workoutRoutines.filter((w) => {
            if (where?.memberId !== undefined && w.memberId !== where.memberId) return false;
            if (where?.isActive !== undefined && w.isActive !== where.isActive) return false;
            return true;
          });
          if (orderBy?.createdAt === 'desc') {
            rows = [...rows].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
          }
          return rows[0] ? { ...rows[0] } : null;
        },
        updateMany: async ({ where, data }: any = {}) => {
          let count = 0;
          for (const w of db.workoutRoutines) {
            if (where?.memberId !== undefined && w.memberId !== where.memberId) continue;
            if (where?.isActive !== undefined && w.isActive !== where.isActive) continue;
            Object.assign(w, data, { updatedAt: new Date() });
            count++;
          }
          return { count };
        },
        create: async ({ data }: any) => {
          const now = new Date();
          const rec = {
            id: data.id ?? `wr-${crypto.randomUUID().slice(0, 8)}`,
            memberId: data.memberId,
            assignedBy: data.assignedBy ?? null,
            title: data.title ?? 'Personalized Workout Routine',
            notes: data.notes ?? null,
            exercisesData: data.exercisesData,
            isActive: data.isActive ?? true,
            createdAt: now,
            updatedAt: now,
          };
          db.workoutRoutines.push(rec);
          return { ...rec };
        },
        deleteMany: async ({ where }: any = {}) => {
          const before = db.workoutRoutines.length;
          if (where?.memberId) {
            db.workoutRoutines = db.workoutRoutines.filter((w) => w.memberId !== where.memberId);
          } else {
            db.workoutRoutines = [];
          }
          return { count: before - db.workoutRoutines.length };
        },
      },
      announcement: {
        findMany: async (args: any = {}) =>
          db.announcements.filter((a) => matchesBranchWhere(a.branchId, args?.where)),
        findUnique: async ({ where }: any) => db.announcements.find((a) => a.id === where.id) ?? null,
        deleteMany: async () => ({ count: 0 }),
        updateMany: async ({ where, data }: any) => {
          let count = 0;
          for (const a of db.announcements) {
            if (where?.branchId === null && a.branchId != null) continue;
            Object.assign(a, data);
            count++;
          }
          return { count };
        },
      },
      expense: {
        findMany: async (args: any = {}) => {
          const w = args?.where ?? {};
          let rows = db.expenses.filter((e) => matchesBranchWhere(e.branchId, w));
          if (w.date?.gte) rows = rows.filter((e) => new Date(e.date) >= new Date(w.date.gte));
          if (w.date?.lt) rows = rows.filter((e) => new Date(e.date) < new Date(w.date.lt));
          if (w.date?.lte) rows = rows.filter((e) => new Date(e.date) <= new Date(w.date.lte));
          if (typeof w.category === 'string') {
            rows = rows.filter((e) => e.category === w.category);
          } else if (Array.isArray(w.category?.in)) {
            rows = rows.filter((e) => w.category.in.includes(e.category));
          }
          if (args?.orderBy?.date === 'desc') {
            rows.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
          }
          return rows.map((e) => ({ ...e }));
        },
        findUnique: async ({ where }: any) => {
          const found = db.expenses.find((e) => e.id === where.id);
          return found ? { ...found } : null;
        },
        create: async ({ data }: any) => {
          const now = new Date();
          const amountInPaise =
            data.amountInPaise !== undefined && data.amountInPaise !== null
              ? Math.trunc(data.amountInPaise)
              : Math.round(Number(data.amount || 0) * 100);
          const rec = {
            id: data.id ?? `exp-${crypto.randomUUID().slice(0, 8)}`,
            branchId: data.branchId ?? 'branch-primary-001',
            title: data.title,
            category: data.category,
            amount: Number(data.amount ?? amountInPaise / 100),
            amountInPaise,
            date: data.date ? new Date(data.date) : now,
            paymentMethod: data.paymentMethod ?? 'CASH',
            isRecurring: Boolean(data.isRecurring),
            recordedBy: data.recordedBy ?? null,
            notes: data.notes ?? null,
            createdAt: now,
            updatedAt: now,
          };
          db.expenses.push(rec);
          return { ...rec };
        },
        update: async ({ where, data }: any) => {
          const existing = db.expenses.find((e) => e.id === where?.id);
          if (!existing) {
            const err: any = new Error('Expense not found');
            err.code = 'P2025';
            throw err;
          }
          Object.assign(existing, data, { updatedAt: new Date() });
          return { ...existing };
        },
        delete: async ({ where }: any) => {
          const idx = db.expenses.findIndex((e) => e.id === where?.id);
          if (idx === -1) {
            const err: any = new Error('Expense not found');
            err.code = 'P2025';
            throw err;
          }
          const [removed] = db.expenses.splice(idx, 1);
          return { ...removed };
        },
        aggregate: async (args: any = {}) => {
          const w = args?.where ?? {};
          let rows = db.expenses.filter((e) => matchesBranchWhere(e.branchId, w));
          if (w.date?.gte) rows = rows.filter((e) => new Date(e.date) >= new Date(w.date.gte));
          if (w.date?.lt) rows = rows.filter((e) => new Date(e.date) < new Date(w.date.lt));
          if (w.date?.lte) rows = rows.filter((e) => new Date(e.date) <= new Date(w.date.lte));
          const sum = rows.reduce((s, e) => s + Number(e.amount || 0), 0);
          return { _sum: { amount: sum } };
        },
        updateMany: async ({ where, data }: any) => {
          let count = 0;
          for (const e of db.expenses) {
            if (where?.branchId === null && e.branchId != null) continue;
            Object.assign(e, data);
            count++;
          }
          return { count };
        },
      },
      settings: {
        findFirst: async (args: any = {}) =>
          db.settings.find((s) => matchesBranchWhere(s.branchId, args?.where)) ??
          db.settings[0] ?? {
            id: '1',
            branchId: 'branch-primary-001',
            gymName: 'Lakzee Fitness Studio',
            contactEmail: 'studio@lakzee.fit',
            contactPhone: '+918072360246',
            address: 'Chennai',
            whatsappRemindersEnabled: true,
            emailRemindersEnabled: true,
            reminderMilestones: '7,3,1,0',
            onlinePaymentMode: 'BOTH',
            upiId: '9087689926-xdda@axl',
            upiPayeeName: 'Sakthivel Dharman',
            upiQrImageUrl: '/qr/upi-primary.jpg',
            secondaryUpiId: '9087520750-3@ybl',
            secondaryUpiPayeeName: 'D SAKTHIVEL',
            secondaryUpiQrImageUrl: '/qr/upi-secondary.jpg',
          },
        findUnique: async ({ where }: any) => db.settings.find((s) => s.id === where?.id) ?? null,
        create: async ({ data }: any) => {
          const rec = {
            whatsappRemindersEnabled: true,
            emailRemindersEnabled: true,
            reminderMilestones: '7,3,1,0',
            onlinePaymentMode: 'BOTH',
            upiId: '9087689926-xdda@axl',
            upiPayeeName: 'Sakthivel Dharman',
            upiQrImageUrl: '/qr/upi-primary.jpg',
            secondaryUpiId: '9087520750-3@ybl',
            secondaryUpiPayeeName: 'D SAKTHIVEL',
            secondaryUpiQrImageUrl: '/qr/upi-secondary.jpg',
            ...data,
          };
          db.settings.push(rec);
          return rec;
        },
        upsert: async ({ where, update, create }: any) => {
          const existing = db.settings.find((s) => s.id === where.id);
          if (existing) {
            Object.assign(existing, update);
            return existing;
          }
          const rec = {
            whatsappRemindersEnabled: true,
            emailRemindersEnabled: true,
            reminderMilestones: '7,3,1,0',
            onlinePaymentMode: 'BOTH',
            upiId: '9087689926-xdda@axl',
            upiPayeeName: 'Sakthivel Dharman',
            upiQrImageUrl: '/qr/upi-primary.jpg',
            secondaryUpiId: '9087520750-3@ybl',
            secondaryUpiPayeeName: 'D SAKTHIVEL',
            secondaryUpiQrImageUrl: '/qr/upi-secondary.jpg',
            ...create,
          };
          db.settings.push(rec);
          return rec;
        },
        updateMany: async ({ where, data }: any) => {
          let count = 0;
          for (const s of db.settings) {
            if (where?.branchId === null && s.branchId != null) continue;
            Object.assign(s, data);
            count++;
          }
          return { count };
        },
      },
      consultationInquiry: {
        updateMany: async ({ where, data }: any) => {
          let count = 0;
          for (const i of db.inquiries) {
            if (where?.branchId === null && i.branchId != null) continue;
            Object.assign(i, data);
            count++;
          }
          return { count };
        },
      },
      gymSettings: {
        findFirst: async () => ({
          id: 'settings-1',
          gymName: 'Lakzee Fitness Studio',
          phone: '9999999999',
          email: 'studio@lakzee.fit',
          address: 'Chennai',
        }),
      },
      auditLog: {
        create: async ({ data }: any) => {
          const rec = {
            id: `aud-${crypto.randomUUID().slice(0, 8)}`,
            branchId: data.branchId ?? 'branch-primary-001',
            userId: data.userId ?? null,
            actorId: data.actorId ?? null,
            actorRole: data.actorRole ?? null,
            action: data.action,
            targetId: data.targetId ?? null,
            ipAddress: data.ipAddress ?? null,
            description: data.description,
            metadata: data.metadata ?? null,
            createdAt: new Date(),
          };
          db.auditLogs.push(rec);
          return rec;
        },
        findMany: async (args: any = {}) => {
          let rows = [...db.auditLogs];
          rows = rows.filter((entry) => matchesBranchWhere(entry.branchId, args?.where));
          if (args.where?.action) {
            rows = rows.filter((entry) => entry.action === args.where.action);
          }
          rows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
          return rows.slice(0, args.take ?? 50);
        },
        updateMany: async ({ where, data }: any) => {
          let count = 0;
          for (const a of db.auditLogs) {
            if (where?.branchId === null && a.branchId != null) continue;
            Object.assign(a, data);
            count++;
          }
          return { count };
        },
      },

      notificationLog: {
        findUnique: async ({ where }: any) => {
          if (where?.id) {
            const found = db.notificationLogs.find((n) => n.id === where.id) ?? null;
            if (!found) return null;
            const member = db.memberProfiles.find((m) => m.id === found.memberId) ?? null;
            const user = member ? db.users.find((u) => u.id === member.userId) ?? null : null;
            const branch = db.branches.find((b) => b.id === found.branchId) ?? null;
            return { ...found, member: member ? { ...member, user } : null, branch };
          }
          const k = where?.memberId_channel_milestone_cycleExpiryDate;
          if (!k) return null;
          const targetTs = new Date(k.cycleExpiryDate).getTime();
          return (
            db.notificationLogs.find(
              (n) =>
                n.memberId === k.memberId &&
                n.channel === k.channel &&
                n.milestone === k.milestone &&
                new Date(n.cycleExpiryDate).getTime() === targetTs
            ) ?? null
          );
        },
        findFirst: async ({ where }: any = {}) => {
          const w = where ?? {};
          return (
            db.notificationLogs.find(
              (n) =>
                (!w.memberId || n.memberId === w.memberId) &&
                (!w.channel || n.channel === w.channel) &&
                (!w.milestone || n.milestone === w.milestone) &&
                (!w.cycleExpiryDate ||
                  new Date(n.cycleExpiryDate).getTime() === new Date(w.cycleExpiryDate).getTime())
            ) ?? null
          );
        },
        findMany: async (args: any = {}) => {
          const w = args.where ?? {};
          let rows = db.notificationLogs.filter((n) => matchesBranchWhere(n.branchId, w));
          if (w.status) rows = rows.filter((n) => n.status === w.status);
          if (w.channel) rows = rows.filter((n) => n.channel === w.channel);
          if (w.memberId) rows = rows.filter((n) => n.memberId === w.memberId);
          rows.sort((a, b) => b.sentAt.getTime() - a.sentAt.getTime());
          const sliced = rows.slice(0, args.take ?? 50);
          return sliced.map((n) => {
            const member = db.memberProfiles.find((m) => m.id === n.memberId) ?? null;
            const user = member ? db.users.find((u) => u.id === member.userId) ?? null : null;
            const branch = db.branches.find((b) => b.id === n.branchId) ?? null;
            return {
              ...n,
              member: member
                ? {
                    ...member,
                    user: user
                      ? {
                          id: user.id,
                          firstName: user.firstName,
                          lastName: user.lastName,
                          email: user.email,
                          phone: user.phone,
                        }
                      : null,
                  }
                : null,
              branch,
            };
          });
        },
        create: async ({ data }: any) => {
          const cycleTs = new Date(data.cycleExpiryDate).getTime();
          const duplicate = db.notificationLogs.find(
            (n) =>
              n.memberId === data.memberId &&
              n.channel === data.channel &&
              n.milestone === data.milestone &&
              new Date(n.cycleExpiryDate).getTime() === cycleTs
          );
          if (duplicate) {
            const err: any = new Error('Unique constraint failed on notificationLog');
            err.code = 'P2002';
            err.meta = { target: ['memberId', 'channel', 'milestone', 'cycleExpiryDate'] };
            throw err;
          }
          const rec = {
            id: `nlog-${crypto.randomUUID().slice(0, 8)}`,
            branchId: data.branchId ?? 'branch-primary-001',
            memberId: data.memberId,
            channel: data.channel,
            milestone: data.milestone,
            cycleExpiryDate: new Date(cycleTs),
            status: data.status,
            providerMessageId: data.providerMessageId ?? null,
            errorMessage: data.errorMessage ?? null,
            sentAt: data.sentAt ? new Date(data.sentAt) : new Date(),
          };
          db.notificationLogs.push(rec);
          return rec;
        },
        update: async ({ where, data }: any) => {
          const target = db.notificationLogs.find((n) => n.id === where.id);
          if (!target) {
            const err: any = new Error('Record not found');
            err.code = 'P2025';
            throw err;
          }
          Object.assign(target, data);
          return target;
        },
        deleteMany: async ({ where }: any = {}) => {
          const before = db.notificationLogs.length;
          if (where?.memberId) {
            db.notificationLogs = db.notificationLogs.filter((n) => n.memberId !== where.memberId);
          }
          return { count: before - db.notificationLogs.length };
        },
        updateMany: async ({ where, data }: any = {}) => {
          let count = 0;
          for (const n of db.notificationLogs) {
            if (where?.branchId === null && n.branchId != null) continue;
            if (where?.branchId !== undefined && where?.branchId !== null && !matchesBranchWhere(n.branchId, where)) continue;
            if (where?.status && n.status !== where.status) continue;
            if (Array.isArray(where?.OR)) {
              const matchedOr = where.OR.some((clause: any) => {
                const sub = clause?.errorMessage?.contains;
                return sub ? String(n.errorMessage || '').includes(sub) : false;
              });
              if (!matchedOr) continue;
            }
            Object.assign(n, data);
            count++;
          }
          return { count };
        },
      },

      exercise: {
        findMany: async (args: any = {}) => {
          const matchesWhereClause = (ex: any, clause: any): boolean => {
            if (!clause || typeof clause !== 'object') return true;
            if (Array.isArray(clause.AND)) {
              if (!clause.AND.every((c: any) => matchesWhereClause(ex, c))) return false;
            }
            if (Array.isArray(clause.OR)) {
              const matched = clause.OR.some((c: any) => {
                if ('isGlobal' in c && Boolean(ex.isGlobal) === Boolean(c.isGlobal)) return true;
                if ('branchId' in c) {
                  if (c.branchId === null) return ex.branchId === null || ex.branchId === undefined;
                  return ex.branchId === c.branchId;
                }
                if (c.name?.contains) {
                  return ex.name.toLowerCase().includes(String(c.name.contains).toLowerCase());
                }
                if (c.formCue?.contains) {
                  return ex.formCue.toLowerCase().includes(String(c.formCue.contains).toLowerCase());
                }
                return matchesWhereClause(ex, c);
              });
              if (!matched) return false;
            }
            if (clause.id?.in && Array.isArray(clause.id.in)) {
              if (!clause.id.in.includes(ex.id)) return false;
            }
            if (clause.muscleGroup && ex.muscleGroup !== clause.muscleGroup) return false;
            if (clause.equipment && ex.equipment !== clause.equipment) return false;
            if (clause.era && ex.era !== clause.era) return false;
            if (typeof clause.isGlobal === 'boolean' && Boolean(ex.isGlobal) !== clause.isGlobal) return false;
            return true;
          };

          const rows = db.exercises
            .filter((ex) => matchesWhereClause(ex, args.where))
            .sort((a, b) => a.name.localeCompare(b.name));

          return rows.map((ex) => (args.select || args.omit ? applySelectAndOmit(ex, args) : { ...ex }));
        },
        findUnique: async ({ where }: any) => db.exercises.find((ex) => ex.id === where?.id) ?? null,
        findFirst: async ({ where }: any) => {
          if (!where) return db.exercises[0] ?? null;
          const matchEx = (ex: any, clause: any): boolean => {
            if (!clause) return true;
            if (Array.isArray(clause.AND) && !clause.AND.every((c: any) => matchEx(ex, c))) return false;
            if (Array.isArray(clause.OR) && !clause.OR.some((c: any) => matchEx(ex, c))) return false;
            if (clause.name) {
              if (typeof clause.name === 'string' && ex.name !== clause.name) return false;
              if (typeof clause.name === 'object' && clause.name.equals !== undefined) {
                const a = clause.name.mode === 'insensitive' ? String(ex.name || '').toLowerCase() : ex.name;
                const b = clause.name.mode === 'insensitive' ? String(clause.name.equals || '').toLowerCase() : clause.name.equals;
                if (a !== b) return false;
              }
            }
            if (typeof clause.isGlobal === 'boolean' && Boolean(ex.isGlobal) !== clause.isGlobal) return false;
            if (clause.branchId !== undefined && ex.branchId !== clause.branchId) return false;
            return true;
          };
          return db.exercises.find((ex) => matchEx(ex, where)) ?? null;
        },
        create: async ({ data }: any) => {
          const now = new Date();
          const rec = {
            id: data.id ?? `ex-${crypto.randomUUID().slice(0, 8)}`,
            name: data.name,
            muscleGroup: data.muscleGroup,
            equipment: data.equipment,
            era: data.era,
            difficulty: data.difficulty ?? 'Intermediate',
            defaultSets: data.defaultSets ?? 3,
            defaultReps: data.defaultReps ?? '10-12',
            formCue: data.formCue,
            isGlobal: data.isGlobal ?? false,
            branchId: data.branchId ?? null,
            createdAt: now,
            updatedAt: now,
          };
          db.exercises.push(rec);
          return { ...rec };
        },
        update: async ({ where, data }: any) => {
          const existing = db.exercises.find((ex) => ex.id === where?.id);
          if (!existing) {
            const err: any = new Error('Record not found');
            err.code = 'P2025';
            throw err;
          }
          Object.assign(existing, data, { updatedAt: new Date() });
          return { ...existing };
        },
        upsert: async ({ where, update, create }: any) => {
          const existing = db.exercises.find((ex) => ex.id === where?.id);
          if (existing) {
            Object.assign(existing, update, { updatedAt: new Date() });
            return { ...existing };
          }
          const now = new Date();
          const rec = {
            id: where?.id ?? create.id ?? `ex-${crypto.randomUUID().slice(0, 8)}`,
            ...create,
            createdAt: now,
            updatedAt: now,
          };
          db.exercises.push(rec);
          return { ...rec };
        },
      },

      memberWorkout: {
        findUnique: async ({ where }: any) => {
          const found = db.memberWorkouts.find((w) =>
            where?.memberId !== undefined ? w.memberId === where.memberId : w.id === where?.id
          );
          return found ? { ...found } : null;
        },
        upsert: async ({ where, update, create }: any) => {
          const existing = db.memberWorkouts.find((w) => w.memberId === where?.memberId);
          if (existing) {
            Object.assign(existing, update, { updatedAt: new Date() });
            return { ...existing };
          }
          const now = new Date();
          const rec = {
            id: `mw-${crypto.randomUUID().slice(0, 8)}`,
            branchId: create.branchId ?? 'branch-primary-001',
            memberId: create.memberId,
            planTitle: create.planTitle,
            routineNote: create.routineNote ?? null,
            assignedDays: create.assignedDays,
            updatedBy: create.updatedBy ?? null,
            createdAt: now,
            updatedAt: now,
          };
          db.memberWorkouts.push(rec);
          return { ...rec };
        },
        update: async ({ where, data }: any) => {
          const existing = db.memberWorkouts.find((w) =>
            where?.memberId !== undefined ? w.memberId === where.memberId : w.id === where?.id
          );
          if (!existing) throw new Error('MemberWorkout not found');
          Object.assign(existing, data, { updatedAt: new Date() });
          return { ...existing };
        },
        deleteMany: async ({ where }: any = {}) => {
          const before = db.memberWorkouts.length;
          if (where?.memberId) {
            db.memberWorkouts = db.memberWorkouts.filter((w) => w.memberId !== where.memberId);
          }
          return { count: before - db.memberWorkouts.length };
        },
      },

      bodyProgress: {
        findMany: async (args: any = {}) => {
          const w = args.where ?? {};
          const rows = db.bodyProgress
            .filter((entry) => {
              if (!matchesBranchWhere(entry.branchId, w)) return false;
              if (w.memberId !== undefined && entry.memberId !== w.memberId) return false;
              return true;
            })
            .sort((a, b) => {
              const tDiff = new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime();
              if (tDiff !== 0) return tDiff;
              return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
            });
          return rows.map((r) => ({ ...r }));
        },
        findUnique: async ({ where }: any) => {
          const found = db.bodyProgress.find((r) => r.id === where?.id);
          return found ? { ...found } : null;
        },
        create: async ({ data }: any) => {
          const now = new Date();
          const rec = {
            id: data.id ?? `bp-${crypto.randomUUID().slice(0, 8)}`,
            branchId: data.branchId ?? 'branch-primary-001',
            memberId: data.memberId,
            recordedAt: data.recordedAt ? new Date(data.recordedAt) : now,
            weightKg: Number(data.weightKg),
            bodyFatPercent: data.bodyFatPercent ?? null,
            chestCm: data.chestCm ?? null,
            armCm: data.armCm ?? null,
            waistCm: data.waistCm ?? null,
            notes: data.notes ?? null,
            recordedBy: data.recordedBy ?? null,
            createdAt: now,
            updatedAt: now,
          };
          db.bodyProgress.push(rec);
          return { ...rec };
        },
        delete: async ({ where }: any) => {
          const idx = db.bodyProgress.findIndex((r) => r.id === where?.id);
          if (idx === -1) {
            const err: any = new Error('Record not found');
            err.code = 'P2025';
            throw err;
          }
          const [removed] = db.bodyProgress.splice(idx, 1);
          return removed;
        },
        deleteMany: async ({ where }: any = {}) => {
          const before = db.bodyProgress.length;
          if (where?.memberId) {
            db.bodyProgress = db.bodyProgress.filter((r) => r.memberId !== where.memberId);
          }
          return { count: before - db.bodyProgress.length };
        },
      },

      foodItem: {
        findMany: async (args: any = {}) => {
          const matchesFoodClause = (food: any, clause: any): boolean => {
            if (!clause || typeof clause !== 'object') return true;
            if (Array.isArray(clause.AND)) {
              if (!clause.AND.every((c: any) => matchesFoodClause(food, c))) return false;
            }
            if (Array.isArray(clause.OR)) {
              const matched = clause.OR.some((c: any) => {
                if ('isGlobal' in c && Boolean(food.isGlobal) === Boolean(c.isGlobal)) return true;
                if ('branchId' in c) {
                  if (c.branchId === null) return food.branchId === null || food.branchId === undefined;
                  return food.branchId === c.branchId;
                }
                if (c.name?.contains) {
                  return food.name.toLowerCase().includes(String(c.name.contains).toLowerCase());
                }
                if (c.category?.contains) {
                  return food.category.toLowerCase().includes(String(c.category.contains).toLowerCase());
                }
                if (c.servingSize?.contains) {
                  return food.servingSize.toLowerCase().includes(String(c.servingSize.contains).toLowerCase());
                }
                return matchesFoodClause(food, c);
              });
              if (!matched) return false;
            }
            if (clause.id?.in && Array.isArray(clause.id.in)) {
              if (!clause.id.in.includes(food.id)) return false;
            }
            if (clause.category && typeof clause.category === 'string' && food.category !== clause.category) {
              return false;
            }
            if (clause.dietType && typeof clause.dietType === 'string' && food.dietType !== clause.dietType) {
              return false;
            }
            if (typeof clause.isGlobal === 'boolean' && Boolean(food.isGlobal) !== clause.isGlobal) {
              return false;
            }
            return true;
          };

          const rows = db.foods
            .filter((f) => matchesFoodClause(f, args.where))
            .sort((a, b) => a.name.localeCompare(b.name));

          return rows.map((f) => (args.select || args.omit ? applySelectAndOmit(f, args) : { ...f }));
        },
        findUnique: async ({ where }: any) => db.foods.find((f) => f.id === where?.id) ?? null,
        findFirst: async ({ where }: any) => {
          if (!where) return db.foods[0] ?? null;
          const matchFood = (f: any, clause: any): boolean => {
            if (!clause) return true;
            if (Array.isArray(clause.AND) && !clause.AND.every((c: any) => matchFood(f, c))) return false;
            if (Array.isArray(clause.OR) && !clause.OR.some((c: any) => matchFood(f, c))) return false;
            if (clause.name) {
              if (typeof clause.name === 'string' && f.name !== clause.name) return false;
              if (typeof clause.name === 'object' && clause.name.equals !== undefined) {
                const a = clause.name.mode === 'insensitive' ? String(f.name || '').toLowerCase() : f.name;
                const b = clause.name.mode === 'insensitive' ? String(clause.name.equals || '').toLowerCase() : clause.name.equals;
                if (a !== b) return false;
              }
            }
            if (typeof clause.isGlobal === 'boolean' && Boolean(f.isGlobal) !== clause.isGlobal) return false;
            if (clause.branchId !== undefined && f.branchId !== clause.branchId) return false;
            return true;
          };
          return db.foods.find((f) => matchFood(f, where)) ?? null;
        },
        create: async ({ data }: any) => {
          const now = new Date();
          const rec = {
            id: data.id ?? `food-${crypto.randomUUID().slice(0, 8)}`,
            name: data.name,
            category: data.category,
            servingSize: data.servingSize,
            calories: Number(data.calories),
            proteinG: Number(data.proteinG),
            carbsG: Number(data.carbsG),
            fatsG: Number(data.fatsG),
            dietType: data.dietType,
            isGlobal: data.isGlobal ?? false,
            branchId: data.branchId ?? null,
            createdAt: now,
            updatedAt: now,
          };
          db.foods.push(rec);
          return { ...rec };
        },
        update: async ({ where, data }: any) => {
          const existing = db.foods.find((f) => f.id === where?.id);
          if (!existing) {
            const err: any = new Error('Record not found');
            err.code = 'P2025';
            throw err;
          }
          Object.assign(existing, data, { updatedAt: new Date() });
          return { ...existing };
        },
        upsert: async ({ where, update, create }: any) => {
          const existing = db.foods.find((f) => f.id === where?.id);
          if (existing) {
            Object.assign(existing, update, { updatedAt: new Date() });
            return { ...existing };
          }
          const now = new Date();
          const rec = {
            id: where?.id ?? create.id ?? `food-${crypto.randomUUID().slice(0, 8)}`,
            ...create,
            createdAt: now,
            updatedAt: now,
          };
          db.foods.push(rec);
          return { ...rec };
        },
      },

      memberDietPlan: {
        findUnique: async ({ where }: any) => {
          const found = db.memberDietPlans.find((d) =>
            where?.memberId !== undefined ? d.memberId === where.memberId : d.id === where?.id
          );
          return found ? { ...found } : null;
        },
        upsert: async ({ where, update, create }: any) => {
          const existing = db.memberDietPlans.find((d) => d.memberId === where?.memberId);
          if (existing) {
            Object.assign(existing, update, { updatedAt: new Date() });
            return { ...existing };
          }
          const now = new Date();
          const rec = {
            id: `mdp-${crypto.randomUUID().slice(0, 8)}`,
            branchId: create.branchId ?? 'branch-primary-001',
            memberId: create.memberId,
            planTitle: create.planTitle,
            goal: create.goal,
            dietPreference: create.dietPreference,
            targetCalories: Number(create.targetCalories),
            targetProteinG: Number(create.targetProteinG),
            targetCarbsG: Number(create.targetCarbsG),
            targetFatsG: Number(create.targetFatsG),
            waterTargetLiters: Number(create.waterTargetLiters ?? 3.5),
            meals: create.meals,
            supplementsNote: create.supplementsNote ?? null,
            updatedBy: create.updatedBy ?? null,
            createdAt: now,
            updatedAt: now,
          };
          db.memberDietPlans.push(rec);
          return { ...rec };
        },
        deleteMany: async ({ where }: any = {}) => {
          const before = db.memberDietPlans.length;
          if (where?.memberId) {
            db.memberDietPlans = db.memberDietPlans.filter((d) => d.memberId !== where.memberId);
          }
          return { count: before - db.memberDietPlans.length };
        },
      },

      trainer: {
        findMany: async (args: any = {}) => {
          const w = args.where ?? {};
          const rows = db.trainers
            .filter((t) => {
              if (!matchesBranchWhere(t.branchId, w)) return false;
              if (w.status !== undefined && t.status !== w.status) return false;
              return true;
            })
            .sort((a, b) => {
              if (a.status !== b.status) return a.status.localeCompare(b.status);
              return a.name.localeCompare(b.name);
            });
          return rows.map((t) => (args.select ? applySelectAndOmit(t, args) : { ...t }));
        },
        findUnique: async ({ where }: any) => {
          const found = db.trainers.find((t) =>
            where?.id !== undefined ? t.id === where.id : t.userId === where?.userId
          );
          return found ? { ...found } : null;
        },
        create: async ({ data }: any) => {
          const now = new Date();
          const rec = {
            id: data.id ?? `tr-${crypto.randomUUID().slice(0, 8)}`,
            branchId: data.branchId ?? 'branch-primary-001',
            userId: data.userId ?? null,
            name: data.name,
            phone: data.phone ?? null,
            email: data.email ?? null,
            specializations: Array.isArray(data.specializations) ? [...data.specializations] : [],
            certification: data.certification ?? null,
            baseSalaryInPaise: Number(data.baseSalaryInPaise ?? 0),
            commissionModel: data.commissionModel,
            commissionRate: Number(data.commissionRate ?? 0),
            sessionRateInPaise: Number(data.sessionRateInPaise ?? 0),
            status: data.status ?? 'ACTIVE',
            joinedAt: data.joinedAt ? new Date(data.joinedAt) : now,
            createdAt: now,
            updatedAt: now,
          };
          db.trainers.push(rec);
          return { ...rec };
        },
        update: async ({ where, data }: any) => {
          const existing = db.trainers.find((t) => t.id === where?.id);
          if (!existing) {
            const err: any = new Error('Trainer not found');
            err.code = 'P2025';
            throw err;
          }
          Object.assign(existing, data, { updatedAt: new Date() });
          return { ...existing };
        },
      },

      pTAssignment: {
        findMany: async (args: any = {}) => {
          const w = args.where ?? {};
          const rows = db.ptAssignments
            .filter((a) => {
              if (!matchesBranchWhere(a.branchId, w)) return false;
              if (w.trainerId !== undefined && a.trainerId !== w.trainerId) return false;
              if (w.memberId !== undefined && a.memberId !== w.memberId) return false;
              if (w.status !== undefined && a.status !== w.status) return false;
              if (w.startDate) {
                const sd = new Date(a.startDate).getTime();
                if (w.startDate.gte && sd < new Date(w.startDate.gte).getTime()) return false;
                if (w.startDate.lt && sd >= new Date(w.startDate.lt).getTime()) return false;
              }
              return true;
            })
            .sort((a, b) => {
              if (a.status !== b.status) return a.status.localeCompare(b.status);
              return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
            });

          return rows.map((a) => {
            const out: any = args.select ? applySelectAndOmit(a, args) : { ...a };
            if (args.include?.member) {
              const memberProfile = db.memberProfiles.find((m) => m.id === a.memberId) ?? null;
              if (memberProfile) {
                const mCopy: any = { ...memberProfile };
                if (args.include.member.include?.user) {
                  const u = db.users.find((usr) => usr.id === memberProfile.userId) ?? null;
                  mCopy.user = u ? applySelectAndOmit(u, args.include.member.include.user) : null;
                }
                out.member = mCopy;
              } else {
                out.member = null;
              }
            }
            if (args.include?.trainer) {
              out.trainer = db.trainers.find((t) => t.id === a.trainerId) ?? null;
            }
            return out;
          });
        },
        findUnique: async (args: any) => {
          const found = db.ptAssignments.find((a) => a.id === args?.where?.id);
          if (!found) return null;
          const out: any = { ...found };
          if (args?.include?.trainer) {
            out.trainer = db.trainers.find((t) => t.id === found.trainerId) ?? null;
          }
          if (args?.include?.member) {
            const memberProfile = db.memberProfiles.find((m) => m.id === found.memberId) ?? null;
            if (memberProfile) {
              const mCopy: any = { ...memberProfile };
              if (args.include.member.include?.user) {
                const u = db.users.find((usr) => usr.id === memberProfile.userId) ?? null;
                mCopy.user = u ? applySelectAndOmit(u, args.include.member.include.user) : null;
              }
              out.member = mCopy;
            } else {
              out.member = null;
            }
          }
          return out;
        },
        create: async ({ data }: any) => {
          const now = new Date();
          const rec = {
            id: data.id ?? `pta-${crypto.randomUUID().slice(0, 8)}`,
            branchId: data.branchId ?? 'branch-primary-001',
            memberId: data.memberId,
            trainerId: data.trainerId,
            packageTitle: data.packageTitle,
            totalSessions: Number(data.totalSessions),
            completedSessions: Number(data.completedSessions ?? 0),
            packageFeeInPaise: Number(data.packageFeeInPaise),
            startDate: data.startDate ? new Date(data.startDate) : now,
            expiryDate: new Date(data.expiryDate),
            status: data.status ?? 'ACTIVE',
            paymentId: data.paymentId ?? null,
            createdAt: now,
            updatedAt: now,
          };
          db.ptAssignments.push(rec);
          return { ...rec };
        },
        update: async ({ where, data }: any) => {
          const existing = db.ptAssignments.find((a) => a.id === where?.id);
          if (!existing) {
            const err: any = new Error('PTAssignment not found');
            err.code = 'P2025';
            throw err;
          }
          Object.assign(existing, data, { updatedAt: new Date() });
          return { ...existing };
        },
        updateMany: async ({ where, data }: any) => {
          let count = 0;
          for (const a of db.ptAssignments) {
            if (where?.id !== undefined && a.id !== where.id) continue;
            if (
              where?.completedSessions?.lt !== undefined &&
              !(a.completedSessions < where.completedSessions.lt)
            ) {
              continue;
            }
            Object.assign(a, data, { updatedAt: new Date() });
            count += 1;
          }
          return { count };
        },
        deleteMany: async ({ where }: any = {}) => {
          const before = db.ptAssignments.length;
          if (where?.memberId) {
            db.ptAssignments = db.ptAssignments.filter((a) => a.memberId !== where.memberId);
          }
          return { count: before - db.ptAssignments.length };
        },
      },

      pTSessionLog: {
        findMany: async (args: any = {}) => {
          const w = args.where ?? {};
          let rows = db.ptSessionLogs
            .filter((s) => {
              if (!matchesBranchWhere(s.branchId, w)) return false;
              if (w.trainerId !== undefined && s.trainerId !== w.trainerId) return false;
              if (w.assignmentId !== undefined && s.assignmentId !== w.assignmentId) return false;
              if (w.memberId !== undefined && s.memberId !== w.memberId) return false;
              if (w.status !== undefined && s.status !== w.status) return false;
              if (w.sessionDate) {
                const sd = new Date(s.sessionDate).getTime();
                if (w.sessionDate.gte && sd < new Date(w.sessionDate.gte).getTime()) return false;
                if (w.sessionDate.lt && sd >= new Date(w.sessionDate.lt).getTime()) return false;
              }
              return true;
            })
            .sort((a, b) => {
              const sDiff = new Date(b.sessionDate).getTime() - new Date(a.sessionDate).getTime();
              if (sDiff !== 0) return sDiff;
              return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
            });

          if (typeof args.take === 'number') {
            rows = rows.slice(0, args.take);
          }

          return rows.map((s) => {
            const out: any = args.select ? applySelectAndOmit(s, args) : { ...s };
            if (args.include?.member) {
              const memberProfile = db.memberProfiles.find((m) => m.id === s.memberId) ?? null;
              if (memberProfile) {
                const mCopy: any = { ...memberProfile };
                if (args.include.member.include?.user) {
                  const u = db.users.find((usr) => usr.id === memberProfile.userId) ?? null;
                  mCopy.user = u ? applySelectAndOmit(u, args.include.member.include.user) : null;
                }
                out.member = mCopy;
              } else {
                out.member = null;
              }
            }
            if (args.include?.assignment) {
              const assign = db.ptAssignments.find((a) => a.id === s.assignmentId) ?? null;
              out.assignment = assign ? applySelectAndOmit(assign, args.include.assignment) : null;
            }
            return out;
          });
        },
        create: async ({ data }: any) => {
          const now = new Date();
          const rec = {
            id: data.id ?? `pts-${crypto.randomUUID().slice(0, 8)}`,
            branchId: data.branchId ?? 'branch-primary-001',
            assignmentId: data.assignmentId,
            trainerId: data.trainerId,
            memberId: data.memberId,
            sessionDate: data.sessionDate ? new Date(data.sessionDate) : now,
            durationMinutes: Number(data.durationMinutes ?? 60),
            status: data.status ?? 'COMPLETED',
            notes: data.notes ?? null,
            loggedBy: data.loggedBy ?? null,
            createdAt: now,
          };
          db.ptSessionLogs.push(rec);
          return { ...rec };
        },
        deleteMany: async ({ where }: any = {}) => {
          const before = db.ptSessionLogs.length;
          if (where?.memberId) {
            db.ptSessionLogs = db.ptSessionLogs.filter((s) => s.memberId !== where.memberId);
          }
          return { count: before - db.ptSessionLogs.length };
        },
      },

      trainerPayout: {
        findMany: async (args: any = {}) => {
          const w = args.where ?? {};
          return db.trainerPayouts
            .filter((p) => {
              if (!matchesBranchWhere(p.branchId, w)) return false;
              if (w.trainerId !== undefined && p.trainerId !== w.trainerId) return false;
              if (w.month !== undefined && p.month !== w.month) return false;
              if (w.status !== undefined && p.status !== w.status) return false;
              return true;
            })
            .map((p) => ({ ...p }));
        },
        findFirst: async ({ where }: any) => {
          const found = db.trainerPayouts.find((p) => {
            if (where?.branchId !== undefined && p.branchId !== where.branchId) return false;
            if (where?.trainerId !== undefined && p.trainerId !== where.trainerId) return false;
            if (where?.month !== undefined && p.month !== where.month) return false;
            return true;
          });
          return found ? { ...found } : null;
        },
        findUnique: async ({ where }: any) => {
          const comp = where?.branchId_trainerId_month;
          const found = comp
            ? db.trainerPayouts.find(
                (p) =>
                  p.branchId === comp.branchId &&
                  p.trainerId === comp.trainerId &&
                  p.month === comp.month
              )
            : db.trainerPayouts.find((p) => p.id === where?.id);
          return found ? { ...found } : null;
        },
        create: async ({ data }: any) => {
          const dup = db.trainerPayouts.find(
            (p) =>
              p.branchId === (data.branchId ?? 'branch-primary-001') &&
              p.trainerId === data.trainerId &&
              p.month === data.month
          );
          if (dup) {
            const err: any = new Error('Unique constraint failed on (branchId, trainerId, month)');
            err.code = 'P2002';
            throw err;
          }
          const now = new Date();
          const rec = {
            id: data.id ?? `paytr-${crypto.randomUUID().slice(0, 8)}`,
            branchId: data.branchId ?? 'branch-primary-001',
            trainerId: data.trainerId,
            month: data.month,
            baseSalaryInPaise: Number(data.baseSalaryInPaise),
            sessionsCompleted: Number(data.sessionsCompleted ?? 0),
            commissionEarnedInPaise: Number(data.commissionEarnedInPaise),
            totalPayableInPaise: Number(data.totalPayableInPaise),
            status: data.status ?? 'PENDING',
            paidAt: data.paidAt ? new Date(data.paidAt) : null,
            paymentMethod: data.paymentMethod ?? null,
            notes: data.notes ?? null,
            createdAt: now,
            updatedAt: now,
          };
          db.trainerPayouts.push(rec);
          return { ...rec };
        },
        update: async ({ where, data }: any) => {
          const existing = db.trainerPayouts.find((p) => p.id === where?.id);
          if (!existing) {
            const err: any = new Error('TrainerPayout not found');
            err.code = 'P2025';
            throw err;
          }
          Object.assign(existing, data, { updatedAt: new Date() });
          return { ...existing };
        },
      },

      product: {
        findMany: async (args: any = {}) => {
          const w = args?.where ?? {};
          let rows = db.products.filter((p) => matchesBranchWhere(p.branchId, w));
          if (Array.isArray(w.id?.in)) {
            rows = rows.filter((p) => w.id.in.includes(p.id));
          }
          if (typeof w.category === 'string') {
            rows = rows.filter((p) => p.category === w.category);
          }
          if (typeof w.isActive === 'boolean') {
            rows = rows.filter((p) => Boolean(p.isActive) === w.isActive);
          }
          rows.sort((a, b) => {
            const activeCmp = Number(Boolean(b.isActive)) - Number(Boolean(a.isActive));
            if (activeCmp !== 0) return activeCmp;
            return String(a.name).localeCompare(String(b.name));
          });
          return rows.map((p) => ({ ...p }));
        },
        findUnique: async ({ where }: any) => {
          const found = db.products.find((p) => p.id === where?.id);
          return found ? { ...found } : null;
        },
        findFirst: async ({ where }: any = {}) => {
          const w = where ?? {};
          const found = db.products.find(
            (p) =>
              matchesBranchWhere(p.branchId, w) &&
              (w.sku === undefined || p.sku === w.sku)
          );
          return found ? { ...found } : null;
        },
        create: async ({ data }: any) => {
          const branchId = data.branchId ?? 'branch-primary-001';
          if (db.products.some((p) => (p.branchId ?? 'branch-primary-001') === branchId && p.sku === data.sku)) {
            const err: any = new Error('Unique constraint failed on branchId_sku');
            err.code = 'P2002';
            throw err;
          }
          const now = new Date();
          const rec = {
            id: data.id ?? `prod-${crypto.randomUUID().slice(0, 8)}`,
            branchId,
            name: data.name,
            category: data.category,
            sku: data.sku,
            costPriceInPaise: Math.trunc(data.costPriceInPaise),
            sellingPriceInPaise: Math.trunc(data.sellingPriceInPaise),
            stockQty: Math.trunc(data.stockQty ?? 0),
            lowStockThreshold: Math.trunc(data.lowStockThreshold ?? 5),
            isActive: data.isActive ?? true,
            createdAt: now,
            updatedAt: now,
          };
          db.products.push(rec);
          return { ...rec };
        },
        update: async ({ where, data }: any) => {
          const existing = db.products.find((p) => p.id === where?.id);
          if (!existing) {
            const err: any = new Error('Product not found');
            err.code = 'P2025';
            throw err;
          }
          const next = { ...data };
          if (typeof next.stockQty === 'object' && next.stockQty !== null) {
            if (typeof next.stockQty.increment === 'number') {
              next.stockQty = existing.stockQty + next.stockQty.increment;
            } else if (typeof next.stockQty.decrement === 'number') {
              next.stockQty = existing.stockQty - next.stockQty.decrement;
            }
          }
          Object.assign(existing, next, { updatedAt: new Date() });
          return { ...existing };
        },
        updateMany: async ({ where, data }: any) => {
          let count = 0;
          for (const p of db.products) {
            if (where?.id && p.id !== where.id) continue;
            if (!matchesBranchWhere(p.branchId, where)) continue;
            if (where?.stockQty?.gte !== undefined && p.stockQty < where.stockQty.gte) continue;
            if (typeof data?.stockQty === 'object' && data.stockQty !== null) {
              if (typeof data.stockQty.decrement === 'number') {
                p.stockQty -= data.stockQty.decrement;
              } else if (typeof data.stockQty.increment === 'number') {
                p.stockQty += data.stockQty.increment;
              }
            } else if (data?.stockQty !== undefined) {
              p.stockQty = data.stockQty;
            }
            p.updatedAt = new Date();
            count += 1;
          }
          return { count };
        },
      },

      pOSSale: {
        findMany: async (args: any = {}) => {
          const w = args?.where ?? {};
          let rows = db.posSales.filter((s) => matchesBranchWhere(s.branchId, w));
          if (w.soldAt?.gte) rows = rows.filter((s) => new Date(s.soldAt) >= new Date(w.soldAt.gte));
          if (w.soldAt?.lt) rows = rows.filter((s) => new Date(s.soldAt) < new Date(w.soldAt.lt));
          if (w.paymentMethod) rows = rows.filter((s) => s.paymentMethod === w.paymentMethod);
          if (w.invoiceNumber?.startsWith) {
            rows = rows.filter((s) => String(s.invoiceNumber).startsWith(w.invoiceNumber.startsWith));
          }
          rows.sort((a, b) => new Date(b.soldAt).getTime() - new Date(a.soldAt).getTime());
          const sliced = typeof args?.take === 'number' ? rows.slice(0, args.take) : rows;
          return sliced.map((s) => {
            const member = s.memberId ? db.memberProfiles.find((m) => m.id === s.memberId) ?? null : null;
            const user = member ? db.users.find((u) => u.id === member.userId) ?? null : null;
            return {
              ...s,
              member: member ? { ...member, user } : null,
            };
          });
        },
        create: async ({ data }: any) => {
          const branchId = data.branchId ?? 'branch-primary-001';
          if (
            db.posSales.some(
              (s) => (s.branchId ?? 'branch-primary-001') === branchId && s.invoiceNumber === data.invoiceNumber
            )
          ) {
            const err: any = new Error('Unique constraint failed on branchId_invoiceNumber');
            err.code = 'P2002';
            throw err;
          }
          const now = new Date();
          const rec = {
            id: data.id ?? `pos-${crypto.randomUUID().slice(0, 8)}`,
            branchId,
            invoiceNumber: data.invoiceNumber,
            memberId: data.memberId ?? null,
            customerName: data.customerName ?? null,
            items: Array.isArray(data.items) ? data.items.map((it: any) => ({ ...it })) : [],
            subtotalInPaise: Math.trunc(data.subtotalInPaise),
            discountInPaise: Math.trunc(data.discountInPaise ?? 0),
            totalInPaise: Math.trunc(data.totalInPaise),
            totalCogsInPaise: Math.trunc(data.totalCogsInPaise),
            paymentMethod: data.paymentMethod ?? 'UPI',
            soldBy: data.soldBy ?? null,
            soldAt: data.soldAt ? new Date(data.soldAt) : now,
            createdAt: now,
          };
          db.posSales.push(rec);
          const member = rec.memberId ? db.memberProfiles.find((m) => m.id === rec.memberId) ?? null : null;
          const user = member ? db.users.find((u) => u.id === member.userId) ?? null : null;
          return {
            ...rec,
            member: member ? { ...member, user } : null,
          };
        },
      },
      workoutSession: {
        findMany: async (args: any = {}) => {
          const where = args.where ?? {};
          let rows = db.workoutSessions.filter((s) => {
            if (where.memberId && s.memberId !== where.memberId) return false;
            if (where.status && s.status !== where.status) return false;
            if (where.startedAt?.gte && new Date(s.startedAt) < new Date(where.startedAt.gte)) return false;
            if (where.startedAt?.lte && new Date(s.startedAt) > new Date(where.startedAt.lte)) return false;
            if (where.sets?.some) {
              const sm = where.sets.some;
              const matched = db.workoutSetLogs.some((st) => {
                if (st.sessionId !== s.id) return false;
                if (sm.exerciseKey && st.exerciseKey !== sm.exerciseKey) return false;
                if (sm.completed !== undefined && Boolean(st.completed) !== Boolean(sm.completed)) return false;
                return true;
              });
              if (!matched) return false;
            }
            return true;
          });
          const orderBy = Array.isArray(args.orderBy) ? args.orderBy : args.orderBy ? [args.orderBy] : [];
          if (orderBy.length > 0) {
            rows = rows.slice().sort((a, b) => {
              for (const rule of orderBy) {
                const [field, dir] = Object.entries(rule)[0] as [string, string];
                const mult = dir === 'desc' ? -1 : 1;
                const av = a[field] instanceof Date ? a[field].getTime() : String(a[field] ?? '');
                const bv = b[field] instanceof Date ? b[field].getTime() : String(b[field] ?? '');
                if (av < bv) return -1 * mult;
                if (av > bv) return 1 * mult;
              }
              return 0;
            });
          }
          if (typeof args.take === 'number') {
            rows = rows.slice(0, args.take);
          }
          return rows.map((s) => {
            const hydrated: any = { ...s };
            if (args.select?.sets) {
              const setWhere = typeof args.select.sets === 'object' ? args.select.sets.where : null;
              hydrated.sets = db.workoutSetLogs
                .filter((st) => st.sessionId === s.id && (!setWhere?.exerciseKey || st.exerciseKey === setWhere.exerciseKey))
                .sort((x, y) => (x.orderIndex ?? 0) - (y.orderIndex ?? 0) || (x.setNumber ?? 0) - (y.setNumber ?? 0));
            }
            return hydrated;
          });
        },
        findUnique: async (args: any) => {
          const where = args.where ?? {};
          const found = where.id
            ? db.workoutSessions.find((s) => s.id === where.id)
            : where.memberId_clientSessionId
              ? db.workoutSessions.find(
                  (s) =>
                    s.memberId === where.memberId_clientSessionId.memberId &&
                    s.clientSessionId === where.memberId_clientSessionId.clientSessionId
                )
              : null;
          if (!found) return null;
          const out: any = { ...found };
          if (args.select?.sets || !args.select) {
            out.sets = db.workoutSetLogs
              .filter((st) => st.sessionId === found.id)
              .sort((x, y) => (x.orderIndex ?? 0) - (y.orderIndex ?? 0) || (x.setNumber ?? 0) - (y.setNumber ?? 0));
          }
          return out;
        },
        create: async (args: any) => {
          const now = new Date();
          const data = args.data ?? {};
          const sessionId = crypto.randomUUID();
          const rec: any = {
            id: sessionId,
            clientSessionId: data.clientSessionId ?? null,
            branchId: data.branchId ?? 'branch-primary-001',
            memberId: data.memberId,
            sourceRoutineId: data.sourceRoutineId ?? null,
            routineDayName: data.routineDayName ?? null,
            title: data.title,
            startedAt: data.startedAt ? new Date(data.startedAt) : now,
            endedAt: data.endedAt ? new Date(data.endedAt) : null,
            durationSeconds: data.durationSeconds ?? 0,
            totalVolumeKg: data.totalVolumeKg ?? 0,
            totalSets: data.totalSets ?? 0,
            completedSets: data.completedSets ?? 0,
            notes: data.notes ?? null,
            bodyWeightKg: data.bodyWeightKg ?? null,
            effortMode: data.effortMode ?? 'RIR',
            isBackfill: Boolean(data.isBackfill),
            status: data.status ?? 'COMPLETED',
            createdAt: now,
            updatedAt: now,
          };
          db.workoutSessions.push(rec);
          const createdSets = (data.sets?.create ?? []).map((st: any) => {
            const setRec = { id: crypto.randomUUID(), sessionId, ...st };
            db.workoutSetLogs.push(setRec);
            return setRec;
          });
          return { ...rec, sets: createdSets };
        },
        update: async (args: any) => {
          const idx = db.workoutSessions.findIndex((s) => s.id === args.where.id);
          if (idx === -1) throw new Error('WorkoutSession not found');
          const data = args.data ?? {};
          const { sets: setsOp, ...scalar } = data;
          const updated = { ...db.workoutSessions[idx], ...scalar, updatedAt: new Date() };
          db.workoutSessions[idx] = updated;
          if (setsOp?.create) {
            for (const st of setsOp.create) {
              db.workoutSetLogs.push({ id: crypto.randomUUID(), sessionId: updated.id, ...st });
            }
          }
          const sets = db.workoutSetLogs
            .filter((st) => st.sessionId === updated.id)
            .sort((x, y) => (x.orderIndex ?? 0) - (y.orderIndex ?? 0) || (x.setNumber ?? 0) - (y.setNumber ?? 0));
          return { ...updated, sets };
        },
        delete: async (args: any) => {
          const idx = db.workoutSessions.findIndex((s) => s.id === args.where.id);
          if (idx === -1) throw new Error('WorkoutSession not found');
          const [removed] = db.workoutSessions.splice(idx, 1);
          db.workoutSetLogs = db.workoutSetLogs.filter((st) => st.sessionId !== removed.id);
          return removed;
        },
      },
      workoutSetLog: {
        deleteMany: async (args: any = {}) => {
          const sid = args.where?.sessionId;
          const before = db.workoutSetLogs.length;
          db.workoutSetLogs = db.workoutSetLogs.filter((st) => (sid ? st.sessionId !== sid : false));
          return { count: before - db.workoutSetLogs.length };
        },
        updateMany: async (args: any = {}) => {
          const ids: string[] = args.where?.id?.in ?? [];
          const idSet = new Set(ids);
          let count = 0;
          for (let i = 0; i < db.workoutSetLogs.length; i += 1) {
            if (idSet.has(db.workoutSetLogs[i].id)) {
              db.workoutSetLogs[i] = { ...db.workoutSetLogs[i], ...(args.data ?? {}) };
              count += 1;
            }
          }
          return { count };
        },
      },
      exercisePersonalRecord: {
        findMany: async (args: any = {}) => {
          const where = args.where ?? {};
          return db.exercisePersonalRecords
            .filter((r) => !where.memberId || r.memberId === where.memberId)
            .slice()
            .sort((a, b) => new Date(b.achievedAt).getTime() - new Date(a.achievedAt).getTime());
        },
        deleteMany: async (args: any = {}) => {
          const mid = args.where?.memberId;
          const before = db.exercisePersonalRecords.length;
          db.exercisePersonalRecords = db.exercisePersonalRecords.filter((r) =>
            mid ? r.memberId !== mid : false
          );
          return { count: before - db.exercisePersonalRecords.length };
        },
        createMany: async (args: any = {}) => {
          const now = new Date();
          const rows = Array.isArray(args.data) ? args.data : [];
          for (const row of rows) {
            db.exercisePersonalRecords.push({
              id: crypto.randomUUID(),
              ...row,
              createdAt: now,
              updatedAt: now,
            });
          }
          return { count: rows.length };
        },
      },
      memberRoutineTemplate: {
        findMany: async (args: any = {}) => {
          const w = args.where ?? {};
          return db.memberRoutineTemplates
            .filter((r) => {
              if (w.memberId && r.memberId !== w.memberId) return false;
              if (w.isArchived !== undefined && Boolean(r.isArchived) !== Boolean(w.isArchived)) return false;
              return true;
            })
            .slice()
            .sort((a, b) => (a.rotationOrder ?? 999) - (b.rotationOrder ?? 999));
        },
        findUnique: async ({ where }: any) => {
          const found = db.memberRoutineTemplates.find((r) => r.id === where?.id);
          return found ? { ...found } : null;
        },
        create: async ({ data }: any) => {
          const now = new Date();
          const rec = {
            id: crypto.randomUUID(),
            isArchived: false,
            assignedWeekdays: [],
            rotationOrder: null,
            note: null,
            ...data,
            createdAt: now,
            updatedAt: now,
          };
          db.memberRoutineTemplates.push(rec);
          return { ...rec };
        },
        update: async ({ where, data }: any) => {
          const existing = db.memberRoutineTemplates.find((r) => r.id === where?.id);
          if (!existing) throw new Error('Routine not found');
          Object.assign(existing, data, { updatedAt: new Date() });
          return { ...existing };
        },
        delete: async ({ where }: any) => {
          const idx = db.memberRoutineTemplates.findIndex((r) => r.id === where?.id);
          if (idx === -1) throw new Error('Routine not found');
          return db.memberRoutineTemplates.splice(idx, 1)[0];
        },
      },
      memberTrainingPreferences: {
        findUnique: async ({ where }: any) => {
          const found = db.memberTrainingPreferences.find((p) => p.memberId === where?.memberId);
          return found ? { ...found } : null;
        },
        upsert: async ({ where, update, create }: any) => {
          const existing = db.memberTrainingPreferences.find((p) => p.memberId === where?.memberId);
          if (existing) {
            Object.assign(existing, update, { updatedAt: new Date() });
            return { ...existing };
          }
          const now = new Date();
          const rec = { id: crypto.randomUUID(), ...create, createdAt: now, updatedAt: now };
          db.memberTrainingPreferences.push(rec);
          return { ...rec };
        },
      },
      memberJournalNote: {
        findMany: async (args: any = {}) => {
          const w = args.where ?? {};
          return db.memberJournalNotes
            .filter((n) => {
              if (w.memberId && n.memberId !== w.memberId) return false;
              if (Array.isArray(w.OR)) {
                return w.OR.some((c: any) => {
                  if (c.title?.contains) return String(n.title).toLowerCase().includes(String(c.title.contains).toLowerCase());
                  if (c.body?.contains) return String(n.body).toLowerCase().includes(String(c.body.contains).toLowerCase());
                  return false;
                });
              }
              return true;
            })
            .slice()
            .sort((a, b) => new Date(b.entryDate).getTime() - new Date(a.entryDate).getTime());
        },
        findUnique: async ({ where }: any) => {
          const found = db.memberJournalNotes.find((n) => n.id === where?.id);
          return found ? { ...found } : null;
        },
        create: async ({ data }: any) => {
          const now = new Date();
          const rec = { id: crypto.randomUUID(), ...data, createdAt: now, updatedAt: now };
          db.memberJournalNotes.push(rec);
          return { ...rec };
        },
        update: async ({ where, data }: any) => {
          const existing = db.memberJournalNotes.find((n) => n.id === where?.id);
          if (!existing) throw new Error('Journal note not found');
          Object.assign(existing, data, { updatedAt: new Date() });
          return { ...existing };
        },
        delete: async ({ where }: any) => {
          const idx = db.memberJournalNotes.findIndex((n) => n.id === where?.id);
          if (idx === -1) throw new Error('Journal note not found');
          return db.memberJournalNotes.splice(idx, 1)[0];
        },
      },
    };

    return delegate as unknown as PrismaClient;
  }

  /**
   * Binds all Prisma delegates on the runtime singleton to this isolated in-memory database
   * and returns an automatic cleanup hook to restore original delegates on teardown.
   */
  installOnto(prismaInstance: any): () => void {
    const fake = this.createDelegate() as Record<string, any>;
    const saved = new Map<string, PropertyDescriptor | undefined>();

    for (const key of Object.keys(fake)) {
      saved.set(key, Object.getOwnPropertyDescriptor(prismaInstance, key));
      Object.defineProperty(prismaInstance, key, {
        value: fake[key],
        writable: true,
        configurable: true,
        enumerable: true,
      });
    }

    return () => {
      for (const [key, desc] of saved.entries()) {
        if (desc) {
          Object.defineProperty(prismaInstance, key, desc);
        } else {
          delete prismaInstance[key];
        }
      }
    };
  }
}
