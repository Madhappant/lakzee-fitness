import { API_URL, apiRequest, getAuthToken, getStoredActiveBranch } from "./config";
import type {
  ApiResponse,
  CreateCustomFoodPayload,
  DietGoal,
  FoodCategory,
  FoodDietType,
  FoodItemRecord,
  MemberDietPlanRecord,
  MemberDietResponse,
  SaveMemberDietPayload,
} from "./types";

export const FOOD_CATEGORIES: readonly FoodCategory[] = [
  "Protein",
  "Carbs",
  "Healthy Fats",
  "Vegetables",
  "Supplements",
  "Beverages",
];

export const FOOD_DIET_TYPES: readonly FoodDietType[] = [
  "Veg",
  "Eggetarian",
  "Non-Veg",
  "Vegan",
];

export const DIET_GOALS: readonly DietGoal[] = [
  "Bulking",
  "Cutting",
  "Maintenance",
  "Body Recomp",
];

export const DIET_GOAL_PRESETS: Record<
  DietGoal,
  {
    planTitle: string;
    targetCalories: number;
    targetProteinG: number;
    targetCarbsG: number;
    targetFatsG: number;
    waterTargetLiters: number;
  }
> = {
  Bulking: {
    planTitle: "Lean Bulking — 2800 kcal",
    targetCalories: 2800,
    targetProteinG: 175,
    targetCarbsG: 360,
    targetFatsG: 75,
    waterTargetLiters: 4.0,
  },
  Cutting: {
    planTitle: "Fat Loss — 1900 kcal",
    targetCalories: 1900,
    targetProteinG: 150,
    targetCarbsG: 190,
    targetFatsG: 55,
    waterTargetLiters: 4.0,
  },
  Maintenance: {
    planTitle: "Performance Maintenance — 2300 kcal",
    targetCalories: 2300,
    targetProteinG: 145,
    targetCarbsG: 265,
    targetFatsG: 70,
    waterTargetLiters: 3.5,
  },
  "Body Recomp": {
    planTitle: "Body Recomp — 2200 kcal",
    targetCalories: 2200,
    targetProteinG: 165,
    targetCarbsG: 230,
    targetFatsG: 65,
    waterTargetLiters: 4.0,
  },
};

export const DEFAULT_DIET_MEAL_SLOTS: Array<{ slotName: string; time: string }> = [
  { slotName: "Breakfast", time: "08:00 AM" },
  { slotName: "Pre-Workout", time: "11:30 AM" },
  { slotName: "Lunch", time: "01:30 PM" },
  { slotName: "Post-Workout", time: "05:30 PM" },
  { slotName: "Dinner", time: "08:30 PM" },
];

export const EXTRA_MEAL_SLOT_SUGGESTIONS: Array<{ slotName: string; time: string }> = [
  { slotName: "Early Morning", time: "06:30 AM" },
  { slotName: "Mid-Morning", time: "10:30 AM" },
  { slotName: "Evening Snack", time: "04:30 PM" },
  { slotName: "Bedtime", time: "10:15 PM" },
];

export interface FetchFoodsFilters {
  category?: FoodCategory | "";
  dietType?: FoodDietType | "";
  search?: string;
}

export const fetchFoods = (filters: FetchFoodsFilters = {}) => {
  const params = new URLSearchParams();
  if (filters.category) params.set("category", filters.category);
  if (filters.dietType) params.set("dietType", filters.dietType);
  if (filters.search?.trim()) params.set("search", filters.search.trim());
  const qs = params.toString();

  return apiRequest<ApiResponse<FoodItemRecord[]>>(
    `/foods${qs ? `?${qs}` : ""}`,
    {},
    "Failed to fetch food library"
  );
};

export const createCustomFood = (payload: CreateCustomFoodPayload) =>
  apiRequest<ApiResponse<FoodItemRecord>>(
    "/foods",
    { method: "POST", body: payload },
    "Failed to add custom food item"
  );

export const fetchMemberDiet = (memberId: string) =>
  apiRequest<ApiResponse<MemberDietResponse>>(
    `/members/${encodeURIComponent(memberId)}/diet`,
    {},
    "Failed to load member diet chart"
  );

export const saveMemberDiet = (memberId: string, payload: SaveMemberDietPayload) =>
  apiRequest<ApiResponse<MemberDietPlanRecord>>(
    `/members/${encodeURIComponent(memberId)}/diet`,
    { method: "PUT", body: payload },
    "Failed to save member diet chart"
  );

export async function downloadMemberDietPdf(memberId: string, filename?: string): Promise<void> {
  const token = getAuthToken();
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;

  if (typeof window !== "undefined") {
    try {
      const rawUser = localStorage.getItem("lakzee_user");
      if (rawUser) {
        const parsed = JSON.parse(rawUser) as { role?: string };
        if (parsed?.role === "SUPER_ADMIN") {
          const branchId = getStoredActiveBranch();
          if (branchId) headers["X-Branch-Id"] = branchId;
        }
      }
    } catch {
      // Ignore header fallback failures
    }
  }

  const res = await fetch(`${API_URL}/members/${encodeURIComponent(memberId)}/diet/pdf`, {
    method: "GET",
    headers,
    credentials: "include",
  });

  if (!res.ok) {
    const errPayload = await res.json().catch(() => ({}));
    throw new Error((errPayload as { message?: string })?.message || "Failed to download diet chart PDF");
  }

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename || `Diet-Chart-${memberId.slice(0, 8)}.pdf`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function fmtNum(val: number): string {
  return Number.isInteger(val) ? String(val) : val.toFixed(1);
}

export function formatDietChartWhatsAppText(
  memberName: string,
  memberCode: string,
  plan: MemberDietPlanRecord,
  gymName = "Lakzee Fitness Studio"
): string {
  const lines: string[] = [
    `*${gymName} — Personalized Diet Chart*`,
    `Member: *${memberName}* (#${memberCode})`,
    `Plan: *${plan.planTitle}*`,
    `Goal: ${plan.goal} | Preference: ${plan.dietPreference}`,
    "",
    `*Daily Targets & Planned Intake:*`,
    `• Calories: ${fmtNum(plan.totals.calories)} / ${plan.targetCalories} kcal`,
    `• Protein: ${fmtNum(plan.totals.proteinG)}g / ${fmtNum(plan.targetProteinG)}g`,
    `• Carbs: ${fmtNum(plan.totals.carbsG)}g / ${fmtNum(plan.targetCarbsG)}g`,
    `• Fats: ${fmtNum(plan.totals.fatsG)}g / ${fmtNum(plan.targetFatsG)}g`,
    `• Hydration: ${fmtNum(plan.waterTargetLiters)} L water/day`,
    "",
    `*Daily Meal Schedule:*`,
  ];

  for (const meal of plan.meals) {
    const mCal = meal.mealTotals?.calories ?? meal.items.reduce((s, i) => s + i.calories, 0);
    const mPro = meal.mealTotals?.proteinG ?? meal.items.reduce((s, i) => s + i.proteinG, 0);
    lines.push(``);
    lines.push(`*${meal.slotName}* (${meal.time}) — ${fmtNum(mCal)} kcal | ${fmtNum(mPro)}g Protein`);
    if (meal.items.length === 0) {
      lines.push(`  _Rest / flexible slot_`);
    } else {
      for (const item of meal.items) {
        lines.push(
          `  - ${item.foodName} × ${fmtNum(item.servings)} (${item.servingSize}) → ${fmtNum(item.calories)} kcal, P:${fmtNum(item.proteinG)}g`
        );
      }
    }
    if (meal.notes?.trim()) {
      lines.push(`  Note: ${meal.notes.trim()}`);
    }
  }

  if (plan.supplementsNote?.trim()) {
    lines.push("");
    lines.push(`*Supplements & Coaching Notes:*`);
    lines.push(plan.supplementsNote.trim());
  }

  return lines.join("\n");
}

export function normalizeWhatsAppDigits(rawPhone?: string | null): string | null {
  if (!rawPhone) return null;
  const digits = rawPhone.replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  if (digits.length >= 11 && digits.length <= 15) return digits;
  return null;
}

export function buildDietWhatsAppShareUrl(
  rawPhone: string | null | undefined,
  text: string
): string {
  const digits = normalizeWhatsAppDigits(rawPhone);
  const encodedText = encodeURIComponent(text);
  return digits ? `https://wa.me/${digits}?text=${encodedText}` : `https://wa.me/?text=${encodedText}`;
}
