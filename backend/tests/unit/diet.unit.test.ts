import { describe, expect, it } from 'vitest';
import { CURATED_FOODS } from '../../prisma/foods-catalog';
import { DietPdfService } from '../../src/services/nutrition/diet-pdf.service';
import {
  computeDietPlanAnalytics,
  computeScaledFoodItemMacros,
  roundMacro,
} from '../../src/services/diet.service';

describe('Diet Chart & Macro Calculation Analytics (Unit)', () => {
  it('ships 40+ curated nutrition staples spanning all categories and diet types', () => {
    expect(CURATED_FOODS.length).toBeGreaterThanOrEqual(45);
    const categories = new Set(CURATED_FOODS.map((f) => f.category));
    const dietTypes = new Set(CURATED_FOODS.map((f) => f.dietType));
    expect(Array.from(categories).sort()).toEqual([
      'Beverages',
      'Carbs',
      'Healthy Fats',
      'Protein',
      'Supplements',
      'Vegetables',
    ]);
    expect(Array.from(dietTypes).sort()).toEqual(['Eggetarian', 'Non-Veg', 'Veg', 'Vegan']);
  });

  it('scales item macros accurately by fractional serving multipliers (0.5x, 1.5x, 2x)', () => {
    const chicken = CURATED_FOODS.find((f) => f.id === 'food-chicken-breast')!;
    const oats = CURATED_FOODS.find((f) => f.id === 'food-rolled-oats')!;

    const halfOats = computeScaledFoodItemMacros(oats, 0.5);
    expect(halfOats).toMatchObject({
      foodId: 'food-rolled-oats',
      foodName: 'Rolled Oats',
      servings: 0.5,
      calories: 95,
      proteinG: 3.3,
      carbsG: 17,
      fatsG: 1.7,
    });

    const doubleChicken = computeScaledFoodItemMacros(chicken, 1.5);
    expect(doubleChicken).toMatchObject({
      foodId: 'food-chicken-breast',
      servings: 1.5,
      calories: 247.5,
      proteinG: 46.5,
      carbsG: 0,
      fatsG: 5.4,
    });
  });

  it('computes per-meal subtotals, daily totals, and target comparison deltas across 5 meals', () => {
    const eggs = CURATED_FOODS.find((f) => f.id === 'food-whole-eggs')!;
    const oats = CURATED_FOODS.find((f) => f.id === 'food-rolled-oats')!;
    const banana = CURATED_FOODS.find((f) => f.id === 'food-banana')!;
    const chicken = CURATED_FOODS.find((f) => f.id === 'food-chicken-breast')!;
    const rice = CURATED_FOODS.find((f) => f.id === 'food-white-rice')!;
    const whey = CURATED_FOODS.find((f) => f.id === 'food-whey-isolate')!;
    const paneer = CURATED_FOODS.find((f) => f.id === 'food-paneer-low-fat')!;
    const chapati = CURATED_FOODS.find((f) => f.id === 'food-chapati-roti')!;
    const pb = CURATED_FOODS.find((f) => f.id === 'food-peanut-butter')!;

    const meals = [
      {
        slotName: 'Breakfast',
        time: '08:00 AM',
        items: [
          computeScaledFoodItemMacros(eggs, 1.5),
          computeScaledFoodItemMacros(oats, 1),
        ],
      },
      {
        slotName: 'Pre-Workout',
        time: '11:30 AM',
        items: [computeScaledFoodItemMacros(banana, 1)],
      },
      {
        slotName: 'Lunch',
        time: '01:30 PM',
        items: [
          computeScaledFoodItemMacros(chicken, 1.5),
          computeScaledFoodItemMacros(rice, 1),
        ],
      },
      {
        slotName: 'Post-Workout',
        time: '05:30 PM',
        items: [computeScaledFoodItemMacros(whey, 1)],
      },
      {
        slotName: 'Dinner',
        time: '08:30 PM',
        items: [
          computeScaledFoodItemMacros(paneer, 1),
          computeScaledFoodItemMacros(chapati, 1),
          computeScaledFoodItemMacros(pb, 0.5),
        ],
      },
    ];

    const expectedTotalCal = roundMacro(
      meals.reduce(
        (sum, m) => sum + m.items.reduce((s, i) => s + i.calories, 0),
        0
      ),
      1
    );
    const expectedTotalProtein = roundMacro(
      meals.reduce(
        (sum, m) => sum + m.items.reduce((s, i) => s + i.proteinG, 0),
        0
      ),
      1
    );

    const analytics = computeDietPlanAnalytics(meals, {
      targetCalories: 1600,
      targetProteinG: 130,
      targetCarbsG: 180,
      targetFatsG: 45,
    });

    expect(analytics.mealsWithTotals).toHaveLength(5);
    expect(analytics.mealsWithTotals[0].mealTotals.calories).toBe(406);
    expect(analytics.mealsWithTotals[2].mealTotals.proteinG).toBe(50.5);
    expect(analytics.totals.calories).toBe(expectedTotalCal);
    expect(analytics.totals.proteinG).toBe(expectedTotalProtein);
    expect(analytics.targetComparison.calorieDiff).toBe(roundMacro(expectedTotalCal - 1600, 1));
    expect(analytics.targetComparison.proteinPct).toBeGreaterThan(100);
  });

  it('generates a valid in-memory PDF buffer for a multi-meal diet chart', async () => {
    const pdfService = new DietPdfService();
    const buffer = await pdfService.generateDietChartPdf({
      gymName: 'Lakzee Fitness Studio',
      branchName: 'Lakzee Primary Studio',
      branchLocation: 'Chennai',
      memberName: 'Aarav One',
      memberCode: '001',
      planTitle: 'Lean Recomp — 2200 kcal',
      goal: 'Body Recomp',
      dietPreference: 'Veg',
      waterTargetLiters: 4,
      targets: { calories: 2200, proteinG: 140, carbsG: 240, fatsG: 65 },
      totals: { calories: 210, proteinG: 20, carbsG: 4.5, fatsG: 12 },
      meals: [
        {
          slotName: 'Dinner',
          time: '08:30 PM',
          notes: 'Finish meal 2 hours before sleep',
          items: [
            {
              foodName: 'Paneer (Low-Fat Cottage Cheese)',
              servingSize: '100g',
              servings: 1,
              calories: 210,
              proteinG: 20,
              carbsG: 4.5,
              fatsG: 12,
            },
          ],
          mealTotals: { calories: 210, proteinG: 20, carbsG: 4.5, fatsG: 12 },
        },
      ],
      supplementsNote: '5g Creatine Monohydrate + Multivitamin after dinner',
      updatedAt: new Date('2026-12-01T10:00:00Z'),
    });

    expect(buffer.length).toBeGreaterThan(1500);
    expect(buffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');
  });
});
