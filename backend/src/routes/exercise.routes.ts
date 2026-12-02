import { Router } from 'express';
import { createExercise, getExercises } from '../controllers/exercise.controller';
import { requireAuth, requireRole } from '../middlewares/auth.middleware';
import { validateRequest } from '../middlewares/validate.middleware';
import { createExerciseBodySchema, exerciseQuerySchema } from '../validators/domain.schemas';

const router = Router();

router.use(requireAuth);

router.get(
  '/',
  requireRole(['ADMIN', 'RECEPTIONIST', 'TRAINER', 'STAFF', 'MEMBER']),
  validateRequest({ query: exerciseQuerySchema }),
  getExercises
);

router.post(
  '/',
  requireRole(['ADMIN', 'TRAINER', 'STAFF']),
  validateRequest({ body: createExerciseBodySchema }),
  createExercise
);

export default router;
