import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { CURATED_EXERCISES } from './exercises-catalog';

/**
 * Idempotently seeds all curated Classic-to-Modern exercises into the database.
 * Safe to invoke repeatedly during deployments or standalone scripts without creating duplicates.
 */
export async function seedExercises(prisma: PrismaClient): Promise<{ seeded: number; updated: number }> {
  let seeded = 0;
  let updated = 0;

  for (const item of CURATED_EXERCISES) {
    const existingById = await prisma.exercise.findUnique({ where: { id: item.id } });
    const existingByName = existingById
      ? existingById
      : await prisma.exercise.findFirst({ where: { name: item.name, isGlobal: true } });

    const payload = {
      name: item.name,
      muscleGroup: item.muscleGroup,
      equipment: item.equipment,
      era: item.era,
      difficulty: item.difficulty,
      defaultSets: item.defaultSets,
      defaultReps: item.defaultReps,
      formCue: item.formCue,
      isGlobal: true,
      branchId: null,
    };

    if (existingByName) {
      await prisma.exercise.update({
        where: { id: existingByName.id },
        data: payload,
      });
      updated += 1;
    } else {
      await prisma.exercise.upsert({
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
  seedExercises(prisma)
    .then(({ seeded, updated }) => {
      console.log(`✅ Exercise library sync complete: ${seeded} inserted, ${updated} updated (${CURATED_EXERCISES.length} curated).`);
    })
    .catch((err) => {
      console.error('❌ Exercise seed failed:', err);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
