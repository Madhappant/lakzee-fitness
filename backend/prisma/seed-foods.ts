import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { CURATED_FOODS } from './foods-catalog';

/**
 * Idempotently seeds all curated gym nutrition staples into the database.
 * Safe to invoke repeatedly during deployments or standalone scripts without creating duplicates.
 */
export async function seedFoods(prisma: PrismaClient): Promise<{ seeded: number; updated: number }> {
  let seeded = 0;
  let updated = 0;

  for (const item of CURATED_FOODS) {
    const existingById = await prisma.foodItem.findUnique({ where: { id: item.id } });
    const existingByName = existingById
      ? existingById
      : await prisma.foodItem.findFirst({ where: { name: item.name, isGlobal: true } });

    const payload = {
      name: item.name,
      category: item.category,
      servingSize: item.servingSize,
      calories: item.calories,
      proteinG: item.proteinG,
      carbsG: item.carbsG,
      fatsG: item.fatsG,
      dietType: item.dietType,
      isGlobal: true,
      branchId: null,
    };

    if (existingByName) {
      await prisma.foodItem.update({
        where: { id: existingByName.id },
        data: payload,
      });
      updated += 1;
    } else {
      await prisma.foodItem.upsert({
        where: { id: item.id },
        update: payload,
        create: {
          id: item.id,
          ...payload,
        },
      });
      seeded += 1;
    }
  }

  return { seeded, updated };
}

if (require.main === module) {
  const prisma = new PrismaClient();
  seedFoods(prisma)
    .then(({ seeded, updated }) => {
      console.log(`✅ Food library sync complete: ${seeded} inserted, ${updated} updated (${CURATED_FOODS.length} curated staples).`);
    })
    .catch((err) => {
      console.error('❌ Failed to seed curated food library:', err);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
