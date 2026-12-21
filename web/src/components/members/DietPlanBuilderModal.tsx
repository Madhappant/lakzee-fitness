"use client";

import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import {
  ChevronDown,
  Clock,
  Droplets,
  Flame,
  Loader2,
  Plus,
  Save,
  Search,
  Sparkles,
  Trash2,
  Utensils,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  createCustomFood,
  DEFAULT_DIET_MEAL_SLOTS,
  DIET_GOAL_PRESETS,
  DIET_GOALS,
  EXTRA_MEAL_SLOT_SUGGESTIONS,
  fetchFoods,
  FOOD_CATEGORIES,
  FOOD_DIET_TYPES,
  saveMemberDiet,
} from "@/lib/api/diet";
import type {
  DietGoal,
  DietMealItemRecord,
  DietMealSlotRecord,
  FoodCategory,
  FoodDietType,
  FoodItemRecord,
  MemberDietPlanRecord,
} from "@/lib/api/types";
import { useBranchScope } from "@/lib/branch-context";

const SERVING_PRESETS = [0.5, 1, 1.5, 2] as const;

function round1(val: number): number {
  return Math.round((val + Number.EPSILON) * 10) / 10;
}

function round2(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

function scaleFoodItem(food: FoodItemRecord, servings: number): DietMealItemRecord {
  const s = Math.max(0.1, round2(servings));
  return {
    foodId: food.id,
    foodName: food.name,
    servingSize: food.servingSize,
    category: food.category,
    dietType: food.dietType,
    servings: s,
    calories: round1(food.calories * s),
    proteinG: round1(food.proteinG * s),
    carbsG: round1(food.carbsG * s),
    fatsG: round1(food.fatsG * s),
  };
}

function rescaleExistingItem(item: DietMealItemRecord, nextServings: number): DietMealItemRecord {
  const prevServings = item.servings > 0 ? item.servings : 1;
  const s = Math.max(0.1, round2(nextServings));
  const unitCal = item.calories / prevServings;
  const unitPro = item.proteinG / prevServings;
  const unitCarbs = item.carbsG / prevServings;
  const unitFats = item.fatsG / prevServings;
  return {
    ...item,
    servings: s,
    calories: round1(unitCal * s),
    proteinG: round1(unitPro * s),
    carbsG: round1(unitCarbs * s),
    fatsG: round1(unitFats * s),
  };
}

interface DietPlanBuilderModalProps {
  isOpen: boolean;
  onClose: () => void;
  memberId: string;
  memberName: string;
  existingPlan: MemberDietPlanRecord | null;
}

export function DietPlanBuilderModal({
  isOpen,
  onClose,
  memberId,
  memberName,
  existingPlan,
}: DietPlanBuilderModalProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <DietPlanBuilderContent
          key={`${memberId}-${existingPlan?.updatedAt || "new"}`}
          onClose={onClose}
          memberId={memberId}
          memberName={memberName}
          existingPlan={existingPlan}
        />
      )}
    </AnimatePresence>
  );
}

function DietPlanBuilderContent({
  onClose,
  memberId,
  memberName,
  existingPlan,
}: Omit<DietPlanBuilderModalProps, "isOpen">) {
  const queryClient = useQueryClient();
  const { activeBranchId } = useBranchScope();

  const initialGoal: DietGoal = existingPlan?.goal ?? "Body Recomp";
  const initialPreset = DIET_GOAL_PRESETS[initialGoal];

  const [goal, setGoal] = useState<DietGoal>(initialGoal);
  const [dietPreference, setDietPreference] = useState<FoodDietType>(
    existingPlan?.dietPreference ?? "Veg"
  );
  const [planTitle, setPlanTitle] = useState(
    existingPlan?.planTitle || initialPreset.planTitle
  );
  const [targetCalories, setTargetCalories] = useState(
    existingPlan?.targetCalories ?? initialPreset.targetCalories
  );
  const [targetProteinG, setTargetProteinG] = useState(
    existingPlan?.targetProteinG ?? initialPreset.targetProteinG
  );
  const [targetCarbsG, setTargetCarbsG] = useState(
    existingPlan?.targetCarbsG ?? initialPreset.targetCarbsG
  );
  const [targetFatsG, setTargetFatsG] = useState(
    existingPlan?.targetFatsG ?? initialPreset.targetFatsG
  );
  const [waterTargetLiters, setWaterTargetLiters] = useState(
    existingPlan?.waterTargetLiters ?? initialPreset.waterTargetLiters
  );
  const [supplementsNote, setSupplementsNote] = useState(
    existingPlan?.supplementsNote ?? ""
  );

  const [meals, setMeals] = useState<DietMealSlotRecord[]>(() =>
    existingPlan && existingPlan.meals.length > 0
      ? existingPlan.meals.map((m) => ({
          slotName: m.slotName,
          time: m.time,
          notes: m.notes ?? "",
          items: m.items.map((item) => ({ ...item })),
        }))
      : DEFAULT_DIET_MEAL_SLOTS.map((slot) => ({
          slotName: slot.slotName,
          time: slot.time,
          notes: "",
          items: [],
        }))
  );
  const [activeSlotIdx, setActiveSlotIdx] = useState(0);

  // Food Picker Filters
  const [foodSearch, setFoodSearch] = useState("");
  const [selectedDietFilter, setSelectedDietFilter] = useState<FoodDietType | "">("");
  const [selectedCategory, setSelectedCategory] = useState<FoodCategory | "">("");

  // Custom Food Creator Toggle
  const [showCustomFood, setShowCustomFood] = useState(false);
  const [customFood, setCustomFood] = useState<{
    name: string;
    category: FoodCategory;
    servingSize: string;
    calories: string;
    proteinG: string;
    carbsG: string;
    fatsG: string;
    dietType: FoodDietType;
  }>({
    name: "",
    category: "Protein",
    servingSize: "100g",
    calories: "150",
    proteinG: "20",
    carbsG: "5",
    fatsG: "5",
    dietType: "Veg",
  });

  const { data: foodsRes, isLoading: loadingFoods } = useQuery({
    queryKey: ["foods", activeBranchId, selectedCategory, selectedDietFilter, foodSearch],
    queryFn: () =>
      fetchFoods({
        category: selectedCategory,
        dietType: selectedDietFilter,
        search: foodSearch,
      }),
  });

  const foodCatalog = useMemo(() => foodsRes?.data ?? [], [foodsRes]);

  const activeMeal = meals[activeSlotIdx] ?? meals[0];

  // Live instant macro computation
  const liveSummary = useMemo(() => {
    let calories = 0;
    let proteinG = 0;
    let carbsG = 0;
    let fatsG = 0;
    let itemCount = 0;

    for (const meal of meals) {
      for (const item of meal.items) {
        calories += item.calories;
        proteinG += item.proteinG;
        carbsG += item.carbsG;
        fatsG += item.fatsG;
        itemCount += 1;
      }
    }

    return {
      calories: round1(calories),
      proteinG: round1(proteinG),
      carbsG: round1(carbsG),
      fatsG: round1(fatsG),
      itemCount,
    };
  }, [meals]);

  const activeMealTotals = useMemo(() => {
    if (!activeMeal) return { calories: 0, proteinG: 0, carbsG: 0, fatsG: 0 };
    return {
      calories: round1(activeMeal.items.reduce((s, i) => s + i.calories, 0)),
      proteinG: round1(activeMeal.items.reduce((s, i) => s + i.proteinG, 0)),
      carbsG: round1(activeMeal.items.reduce((s, i) => s + i.carbsG, 0)),
      fatsG: round1(activeMeal.items.reduce((s, i) => s + i.fatsG, 0)),
    };
  }, [activeMeal]);

  const handleApplyGoalPreset = (selectedGoal: DietGoal) => {
    const preset = DIET_GOAL_PRESETS[selectedGoal];
    setGoal(selectedGoal);
    setPlanTitle(preset.planTitle);
    setTargetCalories(preset.targetCalories);
    setTargetProteinG(preset.targetProteinG);
    setTargetCarbsG(preset.targetCarbsG);
    setTargetFatsG(preset.targetFatsG);
    setWaterTargetLiters(preset.waterTargetLiters);
  };

  const handleAddFoodToActiveSlot = (food: FoodItemRecord) => {
    setMeals((prev) =>
      prev.map((slot, idx) => {
        if (idx !== activeSlotIdx) return slot;
        const existingIdx = slot.items.findIndex((i) => i.foodId === food.id);
        if (existingIdx !== -1) {
          return {
            ...slot,
            items: slot.items.map((item, iIdx) =>
              iIdx === existingIdx
                ? scaleFoodItem(food, item.servings + 0.5)
                : item
            ),
          };
        }
        return {
          ...slot,
          items: [...slot.items, scaleFoodItem(food, 1)],
        };
      })
    );
  };

  const handleUpdateItemServings = (itemIdx: number, nextServings: number) => {
    const clamped = Math.min(50, Math.max(0.25, nextServings));
    setMeals((prev) =>
      prev.map((slot, sIdx) => {
        if (sIdx !== activeSlotIdx) return slot;
        return {
          ...slot,
          items: slot.items.map((item, iIdx) => {
            if (iIdx !== itemIdx) return item;
            const catalogMatch = foodCatalog.find((f) => f.id === item.foodId);
            return catalogMatch
              ? scaleFoodItem(catalogMatch, clamped)
              : rescaleExistingItem(item, clamped);
          }),
        };
      })
    );
  };

  const handleRemoveItem = (itemIdx: number) => {
    setMeals((prev) =>
      prev.map((slot, sIdx) =>
        sIdx === activeSlotIdx
          ? { ...slot, items: slot.items.filter((_, iIdx) => iIdx !== itemIdx) }
          : slot
      )
    );
  };

  const handleAddMealSlot = (suggestion?: { slotName: string; time: string }) => {
    if (meals.length >= 12) {
      toast.error("Maximum 12 meal slots supported per diet plan.");
      return;
    }
    const nextIdx = meals.length;
    const slotToAdd = suggestion ?? {
      slotName: `Meal ${nextIdx + 1}`,
      time: "09:00 PM",
    };
    setMeals((prev) => [...prev, { ...slotToAdd, notes: "", items: [] }]);
    setActiveSlotIdx(nextIdx);
  };

  const handleRemoveActiveSlot = () => {
    if (meals.length <= 1) {
      toast.error("At least one meal slot is required.");
      return;
    }
    setMeals((prev) => prev.filter((_, idx) => idx !== activeSlotIdx));
    setActiveSlotIdx((prevIdx) => Math.max(0, prevIdx - 1));
  };

  const customFoodMutation = useMutation({
    mutationFn: () =>
      createCustomFood({
        name: customFood.name.trim(),
        category: customFood.category,
        servingSize: customFood.servingSize.trim(),
        calories: Number(customFood.calories) || 0,
        proteinG: Number(customFood.proteinG) || 0,
        carbsG: Number(customFood.carbsG) || 0,
        fatsG: Number(customFood.fatsG) || 0,
        dietType: customFood.dietType,
      }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["foods"] });
      if (res?.data) {
        handleAddFoodToActiveSlot(res.data);
      }
      setShowCustomFood(false);
      setCustomFood((prev) => ({ ...prev, name: "" }));
      toast.success("Custom food added & inserted into active meal slot");
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to create custom food");
    },
  });

  const saveDietMutation = useMutation({
    mutationFn: () =>
      saveMemberDiet(memberId, {
        planTitle: planTitle.trim() || `${goal} Plan`,
        goal,
        dietPreference,
        targetCalories: Math.max(500, Math.round(Number(targetCalories) || 2000)),
        targetProteinG: Math.max(10, round1(Number(targetProteinG) || 120)),
        targetCarbsG: Math.max(0, round1(Number(targetCarbsG) || 200)),
        targetFatsG: Math.max(5, round1(Number(targetFatsG) || 60)),
        waterTargetLiters: Math.min(15, Math.max(0.5, round1(Number(waterTargetLiters) || 3.5))),
        meals: meals.map((m) => ({
          slotName: m.slotName.trim() || "Meal",
          time: m.time.trim() || "12:00 PM",
          items: m.items.map((item) => ({
            foodId: item.foodId,
            servings: item.servings,
          })),
          notes: m.notes?.trim() || undefined,
        })),
        supplementsNote: supplementsNote.trim() || undefined,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["memberDiet", memberId] });
      toast.success(`Diet chart saved for ${memberName}`);
      onClose();
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to save diet chart");
    },
  });

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-2 sm:p-4 safe-modal bg-black/75 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label={`Diet chart builder for ${memberName}`}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 12 }}
        className="w-full max-w-6xl max-h-[94dvh] apple-glass-elevated rounded-3xl overflow-hidden flex flex-col border border-border shadow-2xl"
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-border flex items-center justify-between gap-3 shrink-0 bg-secondary/40">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Utensils className="w-4 h-4 text-[#DBA12C] shrink-0" aria-hidden="true" />
              <h2 className="font-display text-base sm:text-lg font-extrabold text-foreground truncate">
                Diet Chart & Macro Builder — {memberName}
              </h2>
            </div>
            <p className="text-[11px] sm:text-xs text-muted-foreground mt-0.5">
              Set calorie & macro targets, pick curated nutrition staples, and tune serving multipliers.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close diet builder"
            className="touch-target rounded-xl border border-border bg-secondary/70 text-muted-foreground hover:text-foreground focus-gold shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Builder Body */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-6 space-y-4">
          {/* Top Plan Targets & Goal Presets */}
          <div className="rounded-2xl border border-border bg-secondary/30 p-3.5 sm:p-4 space-y-3.5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              {/* Goal Quick Preset Pills */}
              <div className="space-y-1.5 min-w-0">
                <p className="font-mono-metric text-[10px] uppercase tracking-widest text-muted-foreground">
                  Goal & Quick Target Presets
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {DIET_GOALS.map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => handleApplyGoalPreset(g)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-surface border focus-gold ${
                        goal === g
                          ? "bg-[#DBA12C] text-[#0A0A0C] border-[#DBA12C] shadow-sm"
                          : "bg-secondary/70 text-muted-foreground hover:text-foreground border-border"
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </div>

              {/* Diet Preference Pills */}
              <div className="space-y-1.5 min-w-0">
                <p className="font-mono-metric text-[10px] uppercase tracking-widest text-muted-foreground">
                  Member Diet Preference
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {FOOD_DIET_TYPES.map((dt) => (
                    <button
                      key={dt}
                      type="button"
                      onClick={() => setDietPreference(dt)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-surface border focus-gold ${
                        dietPreference === dt
                          ? "bg-foreground text-background border-foreground"
                          : "bg-secondary/70 text-muted-foreground hover:text-foreground border-border"
                      }`}
                    >
                      {dt}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Plan Title & Macro Target Inputs */}
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5">
              <div className="col-span-2 sm:col-span-2 space-y-1">
                <label
                  htmlFor="diet-plan-title"
                  className="font-mono-metric text-[10px] uppercase tracking-wider text-muted-foreground block"
                >
                  Plan Title
                </label>
                <input
                  id="diet-plan-title"
                  type="text"
                  value={planTitle}
                  onChange={(e) => setPlanTitle(e.target.value)}
                  placeholder="e.g. Lean Bulking — 2800 kcal"
                  className="w-full h-10 rounded-xl bg-background/80 border border-border px-3 text-xs text-foreground focus-gold"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="diet-target-cal"
                  className="font-mono-metric text-[10px] uppercase tracking-wider text-muted-foreground block"
                >
                  Calories (kcal)
                </label>
                <input
                  id="diet-target-cal"
                  type="number"
                  min={500}
                  max={10000}
                  value={targetCalories}
                  onChange={(e) => setTargetCalories(Number(e.target.value) || 0)}
                  className="w-full h-10 rounded-xl bg-background/80 border border-border px-2.5 font-mono-metric text-xs text-foreground focus-gold"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="diet-target-protein"
                  className="font-mono-metric text-[10px] uppercase tracking-wider text-muted-foreground block"
                >
                  Protein (g)
                </label>
                <input
                  id="diet-target-protein"
                  type="number"
                  min={10}
                  max={600}
                  value={targetProteinG}
                  onChange={(e) => setTargetProteinG(Number(e.target.value) || 0)}
                  className="w-full h-10 rounded-xl bg-background/80 border border-border px-2.5 font-mono-metric text-xs text-foreground focus-gold"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="diet-target-carbs"
                  className="font-mono-metric text-[10px] uppercase tracking-wider text-muted-foreground block"
                >
                  Carbs (g)
                </label>
                <input
                  id="diet-target-carbs"
                  type="number"
                  min={0}
                  max={1200}
                  value={targetCarbsG}
                  onChange={(e) => setTargetCarbsG(Number(e.target.value) || 0)}
                  className="w-full h-10 rounded-xl bg-background/80 border border-border px-2.5 font-mono-metric text-xs text-foreground focus-gold"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="diet-target-fats"
                  className="font-mono-metric text-[10px] uppercase tracking-wider text-muted-foreground block"
                >
                  Fats (g) · Water (L)
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    id="diet-target-fats"
                    type="number"
                    min={5}
                    max={400}
                    aria-label="Target Fats (g)"
                    value={targetFatsG}
                    onChange={(e) => setTargetFatsG(Number(e.target.value) || 0)}
                    className="w-full h-10 rounded-xl bg-background/80 border border-border px-2 font-mono-metric text-xs text-foreground focus-gold"
                  />
                  <input
                    id="diet-target-water"
                    type="number"
                    step="0.5"
                    min={0.5}
                    max={15}
                    aria-label="Water Target (L)"
                    value={waterTargetLiters}
                    onChange={(e) => setWaterTargetLiters(Number(e.target.value) || 3.5)}
                    className="w-full h-10 rounded-xl bg-background/80 border border-border px-2 font-mono-metric text-xs text-foreground focus-gold"
                  />
                </div>
              </div>
            </div>

            {/* Live Instant Macro Calculation Strip */}
            <div
              data-testid="diet-builder-live-macros"
              className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-border/70"
            >
              {[
                {
                  label: "Planned Calories",
                  val: `${liveSummary.calories} / ${targetCalories} kcal`,
                  pct: targetCalories > 0 ? Math.min(100, (liveSummary.calories / targetCalories) * 100) : 0,
                },
                {
                  label: "Protein",
                  val: `${liveSummary.proteinG} / ${targetProteinG} g`,
                  pct: targetProteinG > 0 ? Math.min(100, (liveSummary.proteinG / targetProteinG) * 100) : 0,
                },
                {
                  label: "Carbs",
                  val: `${liveSummary.carbsG} / ${targetCarbsG} g`,
                  pct: targetCarbsG > 0 ? Math.min(100, (liveSummary.carbsG / targetCarbsG) * 100) : 0,
                },
                {
                  label: "Fats",
                  val: `${liveSummary.fatsG} / ${targetFatsG} g`,
                  pct: targetFatsG > 0 ? Math.min(100, (liveSummary.fatsG / targetFatsG) * 100) : 0,
                },
              ].map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-xl bg-background/60 border border-border px-3 py-2 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono-metric text-[10px] uppercase tracking-wider text-muted-foreground truncate">
                      {stat.label}
                    </span>
                    <span className="font-mono-metric text-[11px] font-bold text-[#F2C14E] shrink-0">
                      {stat.val}
                    </span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-secondary overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#DBA12C] transition-surface"
                      style={{ width: `${stat.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Two-Column Interactive Builder: Left = Meal Slots, Right = Food Picker */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Left: Meal Slots Editor */}
            <div className="lg:col-span-6 rounded-2xl border border-border bg-secondary/25 p-3.5 sm:p-4 space-y-3 min-w-0">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <p className="font-mono-metric text-[10px] uppercase tracking-widest text-muted-foreground">
                  Meal Slots ({meals.length})
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {EXTRA_MEAL_SLOT_SUGGESTIONS.filter(
                    (s) => !meals.some((m) => m.slotName.toLowerCase() === s.slotName.toLowerCase())
                  )
                    .slice(0, 2)
                    .map((sug) => (
                      <button
                        key={sug.slotName}
                        type="button"
                        onClick={() => handleAddMealSlot(sug)}
                        className="px-2.5 py-1 rounded-lg border border-border bg-secondary/70 hover:border-[#DBA12C]/50 text-[11px] font-medium text-foreground inline-flex items-center gap-1 focus-gold"
                      >
                        <Plus className="w-3 h-3 text-[#DBA12C]" aria-hidden="true" />
                        {sug.slotName}
                      </button>
                    ))}
                  <button
                    type="button"
                    onClick={() => handleAddMealSlot()}
                    className="px-2.5 py-1 rounded-lg border border-[#DBA12C]/40 bg-[#DBA12C]/15 text-[11px] font-bold text-[#F2C14E] inline-flex items-center gap-1 focus-gold"
                  >
                    <Plus className="w-3 h-3" aria-hidden="true" />
                    Slot
                  </button>
                </div>
              </div>

              {/* Meal Tabs */}
              <div className="flex flex-wrap gap-1.5">
                {meals.map((slot, idx) => (
                  <button
                    key={`${slot.slotName}-${idx}`}
                    type="button"
                    onClick={() => setActiveSlotIdx(idx)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-surface border inline-flex items-center gap-1.5 focus-gold ${
                      activeSlotIdx === idx
                        ? "bg-[#DBA12C] text-[#0A0A0C] border-[#DBA12C]"
                        : "bg-background/60 text-muted-foreground hover:text-foreground border-border"
                    }`}
                  >
                    <span>{slot.slotName}</span>
                    <span
                      className={`font-mono-metric text-[10px] px-1.5 py-0.2 rounded-full ${
                        activeSlotIdx === idx
                          ? "bg-[#0A0A0C]/20 text-[#0A0A0C]"
                          : "bg-secondary text-foreground/80"
                      }`}
                    >
                      {slot.items.length}
                    </span>
                  </button>
                ))}
              </div>

              {/* Active Slot Details */}
              {activeMeal && (
                <div className="rounded-2xl border border-border bg-background/55 p-3 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                    <div className="sm:col-span-6 space-y-1">
                      <label className="font-mono-metric text-[10px] uppercase text-muted-foreground block">
                        Slot Name
                      </label>
                      <input
                        type="text"
                        value={activeMeal.slotName}
                        onChange={(e) =>
                          setMeals((prev) =>
                            prev.map((m, i) =>
                              i === activeSlotIdx ? { ...m, slotName: e.target.value } : m
                            )
                          )
                        }
                        className="w-full h-9 rounded-lg bg-secondary/70 border border-border px-2.5 text-xs font-semibold text-foreground focus-gold"
                      />
                    </div>
                    <div className="sm:col-span-4 space-y-1">
                      <label className="font-mono-metric text-[10px] uppercase text-muted-foreground block">
                        Time
                      </label>
                      <input
                        type="text"
                        value={activeMeal.time}
                        onChange={(e) =>
                          setMeals((prev) =>
                            prev.map((m, i) =>
                              i === activeSlotIdx ? { ...m, time: e.target.value } : m
                            )
                          )
                        }
                        placeholder="08:00 AM"
                        className="w-full h-9 rounded-lg bg-secondary/70 border border-border px-2.5 font-mono-metric text-xs text-foreground focus-gold"
                      />
                    </div>
                    <div className="sm:col-span-2 flex justify-end">
                      <button
                        type="button"
                        onClick={handleRemoveActiveSlot}
                        disabled={meals.length <= 1}
                        aria-label="Remove meal slot"
                        className="h-9 px-2.5 rounded-lg border border-border text-muted-foreground hover:text-[#EF4444] hover:border-[#EF4444]/40 disabled:opacity-40 focus-gold"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Active Meal Macro Pill */}
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-secondary/60 border border-border/80 font-mono-metric text-[11px]">
                    <span className="text-muted-foreground inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-[#DBA12C]" aria-hidden="true" />
                      {activeMeal.slotName} Total
                    </span>
                    <span className="text-[#F2C14E] font-bold">
                      {activeMealTotals.calories} kcal · P {activeMealTotals.proteinG}g · C{" "}
                      {activeMealTotals.carbsG}g · F {activeMealTotals.fatsG}g
                    </span>
                  </div>

                  {/* Meal Food Items List */}
                  <div className="space-y-2 max-h-[290px] overflow-y-auto pr-0.5">
                    {activeMeal.items.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                        Select foods from the Food Picker to add to{" "}
                        <strong className="text-foreground">{activeMeal.slotName}</strong>.
                      </div>
                    ) : (
                      activeMeal.items.map((item, iIdx) => (
                        <div
                          key={`${item.foodId}-${iIdx}`}
                          className="rounded-xl border border-border bg-secondary/45 p-2.5 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-foreground truncate">
                                {item.foodName}
                              </p>
                              <p className="font-mono-metric text-[10px] text-muted-foreground">
                                Base: {item.servingSize} ·{" "}
                                <span className="text-[#F2C14E] font-semibold">
                                  {item.calories} kcal
                                </span>{" "}
                                (P:{item.proteinG}g C:{item.carbsG}g F:{item.fatsG}g)
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemoveItem(iIdx)}
                              aria-label={`Remove ${item.foodName} from ${activeMeal.slotName}`}
                              className="p-1.5 rounded-lg text-muted-foreground hover:text-[#EF4444] hover:bg-[#EF4444]/10 focus-gold shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          {/* Serving Multiplier Pills + Input */}
                          <div className="flex flex-wrap items-center gap-1.5">
                            {SERVING_PRESETS.map((mult) => (
                              <button
                                key={mult}
                                type="button"
                                onClick={() => handleUpdateItemServings(iIdx, mult)}
                                className={`px-2.5 py-1 rounded-lg font-mono-metric text-[11px] font-bold border transition-colors focus-gold ${
                                  Math.abs(item.servings - mult) < 0.01
                                    ? "bg-[#DBA12C] text-[#0A0A0C] border-[#DBA12C]"
                                    : "bg-background/80 text-muted-foreground hover:text-foreground border-border"
                                }`}
                              >
                                {mult}x
                              </button>
                            ))}
                            <div className="flex items-center gap-1 ml-auto">
                              <label className="font-mono-metric text-[10px] text-muted-foreground">
                                Servings
                              </label>
                              <input
                                type="number"
                                min="0.25"
                                max="50"
                                step="0.25"
                                aria-label={`Servings for ${item.foodName}`}
                                value={item.servings}
                                onChange={(e) =>
                                  handleUpdateItemServings(iIdx, Number(e.target.value) || 0.5)
                                }
                                className="w-16 h-7 rounded-lg bg-background border border-border px-2 font-mono-metric text-xs text-foreground focus-gold"
                              />
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  <input
                    type="text"
                    value={activeMeal.notes || ""}
                    onChange={(e) =>
                      setMeals((prev) =>
                        prev.map((m, i) =>
                          i === activeSlotIdx ? { ...m, notes: e.target.value } : m
                        )
                      )
                    }
                    placeholder={`Prep notes for ${activeMeal.slotName} (optional)...`}
                    className="w-full h-9 rounded-xl bg-secondary/70 border border-border px-3 text-xs text-foreground placeholder:text-muted-foreground/60 focus-gold"
                  />
                </div>
              )}

              {/* Supplements & Hydration Note */}
              <div className="space-y-1">
                <label
                  htmlFor="diet-supplements-note"
                  className="font-mono-metric text-[10px] uppercase tracking-wider text-muted-foreground block"
                >
                  Supplements & Coaching Guidelines
                </label>
                <input
                  id="diet-supplements-note"
                  type="text"
                  value={supplementsNote}
                  onChange={(e) => setSupplementsNote(e.target.value)}
                  placeholder="e.g. 5g Creatine post-workout, 1 Multivitamin after breakfast, Fish Oil..."
                  className="w-full h-10 rounded-xl bg-background/80 border border-border px-3 text-xs text-foreground focus-gold"
                />
              </div>
            </div>

            {/* Right: Fast Food Picker & Custom Food Creator */}
            <div className="lg:col-span-6 rounded-2xl border border-border bg-secondary/25 p-3.5 sm:p-4 space-y-3 min-w-0">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <p className="font-mono-metric text-[10px] uppercase tracking-widest text-muted-foreground">
                  Food Library Picker (Adds to {activeMeal?.slotName || "Meal"})
                </p>
                <button
                  type="button"
                  onClick={() => setShowCustomFood((prev) => !prev)}
                  className="px-2.5 py-1 rounded-lg border border-border bg-secondary/80 hover:border-[#DBA12C]/50 text-[11px] font-semibold text-foreground inline-flex items-center gap-1 focus-gold"
                >
                  <Sparkles className="w-3 h-3 text-[#DBA12C]" aria-hidden="true" />
                  {showCustomFood ? "Close Custom Food" : "+ Custom Food"}
                </button>
              </div>

              {/* Search Input */}
              <div className="relative">
                <Search
                  className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={foodSearch}
                  onChange={(e) => setFoodSearch(e.target.value)}
                  placeholder="Search 48+ staples (e.g. Paneer, Chicken, Oats, Whey)..."
                  aria-label="Search food library"
                  className="w-full h-10 pl-9 pr-3 rounded-xl bg-background/80 border border-border text-xs text-foreground placeholder:text-muted-foreground/60 focus-gold"
                />
              </div>

              {/* DietType Filter Pills */}
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter foods by diet type">
                <button
                  type="button"
                  onClick={() => setSelectedDietFilter("")}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors focus-gold ${
                    selectedDietFilter === ""
                      ? "bg-[#DBA12C] text-[#0A0A0C] border-[#DBA12C]"
                      : "bg-background/60 text-muted-foreground border-border hover:text-foreground"
                  }`}
                >
                  All Diets
                </button>
                {FOOD_DIET_TYPES.map((dt) => (
                  <button
                    key={dt}
                    type="button"
                    onClick={() => setSelectedDietFilter(dt)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors focus-gold ${
                      selectedDietFilter === dt
                        ? "bg-[#DBA12C] text-[#0A0A0C] border-[#DBA12C]"
                        : "bg-background/60 text-muted-foreground border-border hover:text-foreground"
                    }`}
                  >
                    {dt}
                  </button>
                ))}
              </div>

              {/* Category Filter Pills */}
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter foods by category">
                <button
                  type="button"
                  onClick={() => setSelectedCategory("")}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors focus-gold ${
                    selectedCategory === ""
                      ? "bg-foreground text-background border-foreground"
                      : "bg-secondary/60 text-muted-foreground border-border hover:text-foreground"
                  }`}
                >
                  All Categories
                </button>
                {FOOD_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors focus-gold ${
                      selectedCategory === cat
                        ? "bg-foreground text-background border-foreground"
                        : "bg-secondary/60 text-muted-foreground border-border hover:text-foreground"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {/* Inline Custom Food Creator */}
              {showCustomFood && (
                <div className="rounded-xl border border-[#DBA12C]/40 bg-background/80 p-3 space-y-2.5">
                  <p className="text-xs font-bold text-[#F2C14E]">
                    Add Custom Local Food Staple
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <input
                      type="text"
                      placeholder="Food Name"
                      value={customFood.name}
                      onChange={(e) => setCustomFood((p) => ({ ...p, name: e.target.value }))}
                      className="col-span-2 h-8 rounded-lg bg-secondary border border-border px-2.5 text-xs text-foreground focus-gold"
                    />
                    <input
                      type="text"
                      placeholder="Serving (e.g. 100g)"
                      value={customFood.servingSize}
                      onChange={(e) =>
                        setCustomFood((p) => ({ ...p, servingSize: e.target.value }))
                      }
                      className="h-8 rounded-lg bg-secondary border border-border px-2.5 text-xs text-foreground focus-gold"
                    />
                    <div className="relative">
                      <select
                        aria-label="Custom food diet type"
                        value={customFood.dietType}
                        onChange={(e) =>
                          setCustomFood((p) => ({
                            ...p,
                            dietType: e.target.value as FoodDietType,
                          }))
                        }
                        className="w-full h-8 rounded-lg bg-secondary border border-border pl-2 pr-7 text-xs text-foreground focus-gold appearance-none"
                      >
                        {FOOD_DIET_TYPES.map((dt) => (
                          <option key={dt} value={dt}>
                            {dt}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-3.5 h-3.5 text-muted-foreground pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" aria-hidden="true" />
                    </div>
                    <div className="relative">
                      <select
                        aria-label="Custom food category"
                        value={customFood.category}
                        onChange={(e) =>
                          setCustomFood((p) => ({
                            ...p,
                            category: e.target.value as FoodCategory,
                          }))
                        }
                        className="w-full h-8 rounded-lg bg-secondary border border-border pl-2 pr-7 text-xs text-foreground focus-gold appearance-none"
                      >
                        {FOOD_CATEGORIES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="w-3.5 h-3.5 text-muted-foreground pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" aria-hidden="true" />
                    </div>
                    <input
                      type="number"
                      placeholder="Kcal"
                      value={customFood.calories}
                      onChange={(e) => setCustomFood((p) => ({ ...p, calories: e.target.value }))}
                      className="h-8 rounded-lg bg-secondary border border-border px-2 font-mono-metric text-xs text-foreground focus-gold"
                    />
                    <input
                      type="number"
                      placeholder="Pro (g)"
                      value={customFood.proteinG}
                      onChange={(e) => setCustomFood((p) => ({ ...p, proteinG: e.target.value }))}
                      className="h-8 rounded-lg bg-secondary border border-border px-2 font-mono-metric text-xs text-foreground focus-gold"
                    />
                    <input
                      type="number"
                      placeholder="Carb (g)"
                      value={customFood.carbsG}
                      onChange={(e) => setCustomFood((p) => ({ ...p, carbsG: e.target.value }))}
                      className="h-8 rounded-lg bg-secondary border border-border px-2 font-mono-metric text-xs text-foreground focus-gold"
                    />
                    <input
                      type="number"
                      placeholder="Fat (g)"
                      value={customFood.fatsG}
                      onChange={(e) => setCustomFood((p) => ({ ...p, fatsG: e.target.value }))}
                      className="h-8 rounded-lg bg-secondary border border-border px-2 font-mono-metric text-xs text-foreground focus-gold"
                    />
                    <button
                      type="button"
                      disabled={customFoodMutation.isPending || customFood.name.trim().length < 2}
                      onClick={() => customFoodMutation.mutate()}
                      className="col-span-2 sm:col-span-3 h-8 rounded-lg bg-[#DBA12C] text-[#0A0A0C] text-xs font-bold hover:bg-[#F2C14E] disabled:opacity-50"
                    >
                      {customFoodMutation.isPending ? "Saving..." : "Save & Add Food"}
                    </button>
                  </div>
                </div>
              )}

              {/* Scrollable Food List */}
              <div className="space-y-2 max-h-[360px] overflow-y-auto pr-0.5">
                {loadingFoods ? (
                  <div className="py-10 flex items-center justify-center gap-2 text-xs text-muted-foreground">
                    <Loader2 className="w-4 h-4 animate-spin text-[#DBA12C]" aria-hidden="true" />
                    Loading food staples...
                  </div>
                ) : foodCatalog.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                    No matching foods found. Try clearing filters or add a custom food item.
                  </div>
                ) : (
                  foodCatalog.map((food) => (
                    <div
                      key={food.id}
                      className="rounded-xl border border-border bg-background/60 hover:border-[#DBA12C]/45 transition-colors p-2.5 flex items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="text-xs font-bold text-foreground truncate">{food.name}</p>
                          <span className="font-mono-metric text-[10px] px-1.5 py-0.5 rounded-full bg-[#DBA12C]/15 text-[#F2C14E] border border-[#DBA12C]/30">
                            {food.dietType}
                          </span>
                          <span className="font-mono-metric text-[10px] px-1.5 py-0.5 rounded-full bg-secondary text-muted-foreground border border-border">
                            {food.category}
                          </span>
                        </div>
                        <p className="font-mono-metric text-[11px] text-muted-foreground">
                          {food.servingSize} ·{" "}
                          <span className="text-foreground font-semibold">
                            {food.calories} kcal
                          </span>{" "}
                          · P:{food.proteinG}g · C:{food.carbsG}g · F:{food.fatsG}g
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAddFoodToActiveSlot(food)}
                        aria-label={`Add ${food.name} to ${activeMeal?.slotName || "meal"}`}
                        className="touch-target shrink-0 px-3 py-1.5 rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] text-xs font-bold inline-flex items-center gap-1 focus-gold"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        Add
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Footer Action Bar */}
        <div className="px-4 sm:px-6 py-3.5 border-t border-border bg-secondary/40 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="font-mono-metric text-xs text-muted-foreground flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <Flame className="w-3.5 h-3.5 text-[#DBA12C]" aria-hidden="true" />
              <strong className="text-[#F2C14E]">{liveSummary.calories}</strong> / {targetCalories}{" "}
              kcal
            </span>
            <span>P: {liveSummary.proteinG}g</span>
            <span>C: {liveSummary.carbsG}g</span>
            <span>F: {liveSummary.fatsG}g</span>
            <span className="inline-flex items-center gap-1">
              <Droplets className="w-3.5 h-3.5 text-[#DBA12C]" aria-hidden="true" />
              {waterTargetLiters} L
            </span>
          </div>

          <div className="flex items-center gap-2.5 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={onClose}
              className="touch-target px-4 py-2 rounded-xl border border-border bg-secondary text-foreground text-xs font-semibold hover:bg-secondary/80 focus-gold"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saveDietMutation.isPending}
              onClick={() => saveDietMutation.mutate()}
              className="touch-target inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] text-xs font-bold gold-glow-sm disabled:opacity-50 focus-gold"
            >
              {saveDietMutation.isPending ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="w-4 h-4" aria-hidden="true" />
              )}
              Save Diet Chart
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
