import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { PRIMARY_BRANCH_ID, TenantScope } from '../utils/tenant';

export interface FoodListFilters {
  category?: string;
  dietType?: string;
  search?: string;
  tenant?: TenantScope;
}

export interface StoredDietMealItem {
  foodId: string;
  foodName: string;
  servingSize: string;
  category?: string;
  dietType?: string;
  servings: number;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatsG: number;
}

export interface StoredDietMealSlot {
  slotName: string;
  time: string;
  items: StoredDietMealItem[];
  notes?: string;
}

export class DietRepository {
  constructor(private readonly db = prisma) {}

  findFoods(filters: FoodListFilters) {
    const andClauses: Record<string, any>[] = [];

    if (filters.tenant && !filters.tenant.isGlobalView && filters.tenant.branchId) {
      andClauses.push({
        OR: [{ isGlobal: true }, { branchId: filters.tenant.branchId }],
      });
    }

    if (filters.category) {
      andClauses.push({ category: filters.category });
    }
    if (filters.dietType) {
      andClauses.push({ dietType: filters.dietType });
    }
    if (filters.search) {
      const term = filters.search.trim();
      if (term) {
        andClauses.push({
          OR: [
            { name: { contains: term, mode: 'insensitive' } },
            { category: { contains: term, mode: 'insensitive' } },
            { servingSize: { contains: term, mode: 'insensitive' } },
          ],
        });
      }
    }

    const where = andClauses.length > 0 ? { AND: andClauses } : {};

    return this.db.foodItem.findMany({
      where,
      orderBy: [{ isGlobal: 'desc' }, { category: 'asc' }, { name: 'asc' }],
    });
  }

  findFoodsByIds(ids: string[]) {
    if (ids.length === 0) return Promise.resolve([]);
    return this.db.foodItem.findMany({
      where: { id: { in: ids } },
    });
  }

  async findDuplicateFood(name: string, branchId?: string | null) {
    const trimmed = name.trim();
    const scopeWhere = branchId ? { OR: [{ isGlobal: true }, { branchId }] } : { isGlobal: true };
    if (typeof this.db.foodItem.findFirst === 'function') {
      return this.db.foodItem.findFirst({
        where: {
          AND: [scopeWhere, { name: { equals: trimmed, mode: 'insensitive' } }],
        },
        select: { id: true, name: true },
      });
    }
    const normalized = trimmed.toLowerCase();
    const candidates = await this.db.foodItem.findMany({
      where: scopeWhere,
      select: { id: true, name: true },
    });
    return candidates.find((c) => c.name.trim().toLowerCase() === normalized) ?? null;
  }

  createFood(data: {
    name: string;
    category: string;
    servingSize: string;
    calories: number;
    proteinG: number;
    carbsG: number;
    fatsG: number;
    dietType: string;
    isGlobal: boolean;
    branchId: string | null;
  }) {
    return this.db.foodItem.create({ data });
  }

  findMemberProfileByAnyId(targetId: string) {
    return this.db.memberProfile.findFirst({
      where: {
        OR: [{ id: targetId }, { userId: targetId }],
      },
      include: {
        user: {
          select: {
            firstName: true,
            lastName: true,
            email: true,
            phone: true,
          },
        },
        branch: {
          select: {
            name: true,
            location: true,
            code: true,
          },
        },
      },
    });
  }

  findGymBrandSettings(branchId: string) {
    return this.db.settings.findFirst({
      where: { branchId },
      select: { gymName: true },
    });
  }

  findMemberDietByMemberId(memberProfileId: string) {
    return this.db.memberDietPlan.findUnique({
      where: { memberId: memberProfileId },
    });
  }

  upsertMemberDiet(data: {
    memberId: string;
    branchId: string | null;
    planTitle: string;
    goal: string;
    dietPreference: string;
    targetCalories: number;
    targetProteinG: number;
    targetCarbsG: number;
    targetFatsG: number;
    waterTargetLiters: number;
    meals: StoredDietMealSlot[];
    supplementsNote: string | null;
    updatedBy?: string | null;
  }) {
    const effectiveBranchId = data.branchId ?? PRIMARY_BRANCH_ID;
    const serializedMeals = data.meals as unknown as Prisma.InputJsonValue;

    return this.db.memberDietPlan.upsert({
      where: { memberId: data.memberId },
      update: {
        branchId: effectiveBranchId,
        planTitle: data.planTitle,
        goal: data.goal,
        dietPreference: data.dietPreference,
        targetCalories: data.targetCalories,
        targetProteinG: data.targetProteinG,
        targetCarbsG: data.targetCarbsG,
        targetFatsG: data.targetFatsG,
        waterTargetLiters: data.waterTargetLiters,
        meals: serializedMeals,
        supplementsNote: data.supplementsNote,
        updatedBy: data.updatedBy ?? null,
      },
      create: {
        memberId: data.memberId,
        branchId: effectiveBranchId,
        planTitle: data.planTitle,
        goal: data.goal,
        dietPreference: data.dietPreference,
        targetCalories: data.targetCalories,
        targetProteinG: data.targetProteinG,
        targetCarbsG: data.targetCarbsG,
        targetFatsG: data.targetFatsG,
        waterTargetLiters: data.waterTargetLiters,
        meals: serializedMeals,
        supplementsNote: data.supplementsNote,
        updatedBy: data.updatedBy ?? null,
      },
    });
  }
}

export const dietRepository = new DietRepository();
