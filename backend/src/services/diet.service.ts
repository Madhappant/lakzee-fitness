import {
  DietRepository,
  dietRepository,
  StoredDietMealItem,
  StoredDietMealSlot,
} from '../repositories/diet.repository';
import { DietPdfService, dietPdfService } from './nutrition/diet-pdf.service';
import { invalidateTenantCacheScopes } from '../utils/cache';
import { AppError, ForbiddenError, NotFoundError } from '../utils/errors';
import { assertBranchOwnership, PRIMARY_BRANCH_ID, resolveWriteBranchId, TenantScope } from '../utils/tenant';

export interface CreateFoodInput {
  name: string;
  category: string;
  servingSize: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatsG: number;
  dietType: string;
}

export interface UpsertMemberDietInput {
  planTitle: string;
  goal: string;
  dietPreference: string;
  targetCalories: number;
  targetProteinG: number;
  targetCarbsG: number;
  targetFatsG: number;
  waterTargetLiters: number;
  meals: Array<{
    slotName: string;
    time: string;
    items: Array<{
      foodId: string;
      servings: number;
    }>;
    notes?: string;
  }>;
  supplementsNote?: string;
}

export interface MacroTotals {
  calories: number;
  proteinG: number;
  carbsG: number;
  fatsG: number;
}

export interface HydratedDietMealSlot extends StoredDietMealSlot {
  mealTotals: MacroTotals;
}

export function roundMacro(value: number, decimals: number = 1): number {
  const factor = Math.pow(10, decimals);
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

export function computeScaledFoodItemMacros(
  food: {
    id: string;
    name: string;
    servingSize: string;
    category?: string;
    dietType?: string;
    calories: number;
    proteinG: number;
    carbsG: number;
    fatsG: number;
  },
  servingsRaw: number
): StoredDietMealItem {
  const servings = roundMacro(servingsRaw, 2);
  return {
    foodId: food.id,
    foodName: food.name,
    servingSize: food.servingSize,
    category: food.category,
    dietType: food.dietType,
    servings,
    calories: roundMacro(food.calories * servings, 1),
    proteinG: roundMacro(food.proteinG * servings, 1),
    carbsG: roundMacro(food.carbsG * servings, 1),
    fatsG: roundMacro(food.fatsG * servings, 1),
  };
}

function pctOfTarget(actual: number, target: number): number {
  if (!target || target <= 0) return 0;
  return roundMacro((actual / target) * 100, 1);
}

/**
 * Pure nutrition & macro aggregation seam.
 * Computes per-meal subtotals, daily totals, and variance against target macros.
 */
export function computeDietPlanAnalytics(
  meals: readonly StoredDietMealSlot[],
  targets: {
    targetCalories: number;
    targetProteinG: number;
    targetCarbsG: number;
    targetFatsG: number;
  }
): {
  mealsWithTotals: HydratedDietMealSlot[];
  totals: MacroTotals;
  targetComparison: {
    calorieDiff: number;
    proteinDiff: number;
    carbsDiff: number;
    fatsDiff: number;
    caloriePct: number;
    proteinPct: number;
    carbsPct: number;
    fatsPct: number;
  };
} {
  let dailyCalories = 0;
  let dailyProtein = 0;
  let dailyCarbs = 0;
  let dailyFats = 0;

  const mealsWithTotals: HydratedDietMealSlot[] = meals.map((meal) => {
    let mealCalories = 0;
    let mealProtein = 0;
    let mealCarbs = 0;
    let mealFats = 0;

    const items = Array.isArray(meal.items) ? meal.items : [];
    for (const item of items) {
      mealCalories += Number(item.calories) || 0;
      mealProtein += Number(item.proteinG) || 0;
      mealCarbs += Number(item.carbsG) || 0;
      mealFats += Number(item.fatsG) || 0;
    }

    const mealTotals: MacroTotals = {
      calories: roundMacro(mealCalories, 1),
      proteinG: roundMacro(mealProtein, 1),
      carbsG: roundMacro(mealCarbs, 1),
      fatsG: roundMacro(mealFats, 1),
    };

    dailyCalories += mealTotals.calories;
    dailyProtein += mealTotals.proteinG;
    dailyCarbs += mealTotals.carbsG;
    dailyFats += mealTotals.fatsG;

    return {
      slotName: meal.slotName,
      time: meal.time,
      notes: meal.notes ?? '',
      items,
      mealTotals,
    };
  });

  const totals: MacroTotals = {
    calories: roundMacro(dailyCalories, 1),
    proteinG: roundMacro(dailyProtein, 1),
    carbsG: roundMacro(dailyCarbs, 1),
    fatsG: roundMacro(dailyFats, 1),
  };

  return {
    mealsWithTotals,
    totals,
    targetComparison: {
      calorieDiff: roundMacro(totals.calories - targets.targetCalories, 1),
      proteinDiff: roundMacro(totals.proteinG - targets.targetProteinG, 1),
      carbsDiff: roundMacro(totals.carbsG - targets.targetCarbsG, 1),
      fatsDiff: roundMacro(totals.fatsG - targets.targetFatsG, 1),
      caloriePct: pctOfTarget(totals.calories, targets.targetCalories),
      proteinPct: pctOfTarget(totals.proteinG, targets.targetProteinG),
      carbsPct: pctOfTarget(totals.carbsG, targets.targetCarbsG),
      fatsPct: pctOfTarget(totals.fatsG, targets.targetFatsG),
    },
  };
}

export class DietService {
  constructor(
    private readonly repo: DietRepository = dietRepository,
    private readonly pdfGenerator: DietPdfService = dietPdfService
  ) {}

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

  private hydrateDietRecord(record: any) {
    if (!record) return null;
    const rawMeals: StoredDietMealSlot[] = Array.isArray(record.meals) ? record.meals : [];
    const analytics = computeDietPlanAnalytics(rawMeals, {
      targetCalories: record.targetCalories,
      targetProteinG: record.targetProteinG,
      targetCarbsG: record.targetCarbsG,
      targetFatsG: record.targetFatsG,
    });

    return {
      id: record.id,
      branchId: record.branchId ?? PRIMARY_BRANCH_ID,
      memberId: record.memberId,
      planTitle: record.planTitle,
      goal: record.goal,
      dietPreference: record.dietPreference,
      targetCalories: record.targetCalories,
      targetProteinG: record.targetProteinG,
      targetCarbsG: record.targetCarbsG,
      targetFatsG: record.targetFatsG,
      waterTargetLiters: record.waterTargetLiters,
      meals: analytics.mealsWithTotals,
      totals: analytics.totals,
      targetComparison: analytics.targetComparison,
      supplementsNote: record.supplementsNote ?? null,
      updatedBy: record.updatedBy ?? null,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
    };
  }

  listFoods(
    filters: {
      category?: string;
      dietType?: string;
      search?: string;
    },
    tenant?: TenantScope
  ) {
    return this.repo.findFoods({
      ...filters,
      tenant,
    });
  }

  async createCustomFood(
    input: CreateFoodInput,
    requester?: { id: string; role: string; branchId?: string | null },
    tenant?: TenantScope
  ) {
    const isGlobalSuperAdmin = tenant?.actorRole === 'SUPER_ADMIN' && tenant.isGlobalView;
    const branchId = isGlobalSuperAdmin
      ? null
      : resolveWriteBranchId({
          userRole: tenant?.actorRole ?? requester?.role,
          userBranchId: requester?.branchId,
          requestedBranchId: tenant?.branchId,
          fallbackBranchId: PRIMARY_BRANCH_ID,
        });

    const duplicate = await this.repo.findDuplicateFood(input.name, branchId);
    if (duplicate) {
      throw new AppError(`Food item "${duplicate.name}" already exists in library`, 409, 'DUPLICATE_FOOD');
    }

    return this.repo.createFood({
      name: input.name.trim(),
      category: input.category,
      servingSize: input.servingSize.trim(),
      calories: roundMacro(input.calories, 1),
      proteinG: roundMacro(input.proteinG, 1),
      carbsG: roundMacro(input.carbsG, 1),
      fatsG: roundMacro(input.fatsG, 1),
      dietType: input.dietType,
      isGlobal: isGlobalSuperAdmin,
      branchId,
    });
  }

  async getMemberDiet(
    targetId: string,
    requester?: { id: string; role: string; branchId?: string | null },
    tenant?: TenantScope
  ) {
    const profile = await this.repo.findMemberProfileByAnyId(targetId);
    if (!profile) {
      throw new NotFoundError('Member profile not found');
    }

    if (requester?.role === 'MEMBER' && profile.userId !== requester.id) {
      throw new ForbiddenError('Forbidden: You can only view your own diet chart');
    }

    this.assertScope(profile.branchId, requester, tenant);

    const memberBranchId = profile.branchId ?? PRIMARY_BRANCH_ID;
    const [dietRecord, settings] = await Promise.all([
      this.repo.findMemberDietByMemberId(profile.id),
      this.repo.findGymBrandSettings(memberBranchId),
    ]);

    const memberName = [profile.user?.firstName, profile.user?.lastName].filter(Boolean).join(' ').trim() || 'Member';
    return {
      member: {
        id: profile.id,
        userId: profile.userId,
        branchId: memberBranchId,
        memberCode: profile.memberId,
        name: memberName,
        phone: profile.user?.phone ?? null,
        whatsappNumber: profile.whatsappNumber ?? profile.whatsapp ?? profile.user?.phone ?? null,
        gymName: settings?.gymName ?? 'Lakzee Fitness Studio',
        branchName: profile.branch?.name ?? 'Main Studio',
        branchLocation: profile.branch?.location ?? null,
      },
      plan: this.hydrateDietRecord(dietRecord),
    };
  }

  async upsertMemberDiet(
    targetId: string,
    input: UpsertMemberDietInput,
    requester?: { id: string; role: string; branchId?: string | null },
    tenant?: TenantScope
  ) {
    const profile = await this.repo.findMemberProfileByAnyId(targetId);
    if (!profile) {
      throw new NotFoundError('Member profile not found');
    }

    this.assertScope(profile.branchId, requester, tenant);

    const memberBranchId = profile.branchId ?? PRIMARY_BRANCH_ID;
    const allFoodIds = Array.from(
      new Set(
        input.meals.flatMap((meal) => meal.items.map((item) => item.foodId))
      )
    );

    const foods = await this.repo.findFoodsByIds(allFoodIds);
    const foodMap = new Map(foods.map((food) => [food.id, food]));

    for (const foodId of allFoodIds) {
      const food = foodMap.get(foodId);
      if (!food) {
        throw new NotFoundError(`Referenced food item (${foodId}) was not found`);
      }
      if (!food.isGlobal && food.branchId && food.branchId !== memberBranchId) {
        throw new ForbiddenError('Cannot assign a custom food item from another branch');
      }
    }

    const canonicalMeals: StoredDietMealSlot[] = input.meals.map((meal) => ({
      slotName: meal.slotName.trim(),
      time: meal.time.trim(),
      notes: meal.notes?.trim() || undefined,
      items: meal.items.map((item) => computeScaledFoodItemMacros(foodMap.get(item.foodId)!, item.servings)),
    }));

    const saved = await this.repo.upsertMemberDiet({
      memberId: profile.id,
      branchId: memberBranchId,
      planTitle: input.planTitle.trim(),
      goal: input.goal,
      dietPreference: input.dietPreference,
      targetCalories: Math.round(input.targetCalories),
      targetProteinG: roundMacro(input.targetProteinG, 1),
      targetCarbsG: roundMacro(input.targetCarbsG, 1),
      targetFatsG: roundMacro(input.targetFatsG, 1),
      waterTargetLiters: roundMacro(input.waterTargetLiters ?? 3.5, 1),
      meals: canonicalMeals,
      supplementsNote: input.supplementsNote?.trim() || null,
      updatedBy: requester?.id ?? null,
    });

    invalidateTenantCacheScopes(memberBranchId, 'members', 'dashboard', 'reports', `auth:${profile.userId}`);

    const hydrated = this.hydrateDietRecord(saved);
    return {
      plan: hydrated,
      branchId: memberBranchId,
      memberId: profile.id,
      userId: profile.userId,
    };
  }

  async generateMemberDietPdf(
    targetId: string,
    requester?: { id: string; role: string; branchId?: string | null },
    tenant?: TenantScope
  ) {
    const context = await this.getMemberDiet(targetId, requester, tenant);
    if (!context.plan) {
      throw new NotFoundError('No active structured diet chart found for this member');
    }

    const plan = context.plan;
    const buffer = await this.pdfGenerator.generateDietChartPdf({
      gymName: context.member.gymName,
      branchName: context.member.branchName,
      branchLocation: context.member.branchLocation,
      memberName: context.member.name,
      memberCode: context.member.memberCode,
      planTitle: plan.planTitle,
      goal: plan.goal,
      dietPreference: plan.dietPreference,
      waterTargetLiters: plan.waterTargetLiters,
      targets: {
        calories: plan.targetCalories,
        proteinG: plan.targetProteinG,
        carbsG: plan.targetCarbsG,
        fatsG: plan.targetFatsG,
      },
      totals: plan.totals,
      meals: plan.meals,
      supplementsNote: plan.supplementsNote,
      updatedAt: new Date(plan.updatedAt),
    });

    const safeMemberCode = String(context.member.memberCode || 'member').replace(/[^a-zA-Z0-9_-]/g, '');
    return {
      buffer,
      filename: `Diet-Chart-${safeMemberCode}.pdf`,
    };
  }
}

export const dietService = new DietService();
