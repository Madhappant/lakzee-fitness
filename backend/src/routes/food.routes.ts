import { Router } from 'express';
import { createFood, getFoods } from '../controllers/diet.controller';
import { requireAuth, requireRole } from '../middlewares/auth.middleware';
import { validateRequest } from '../middlewares/validate.middleware';
import { createFoodBodySchema, foodQuerySchema } from '../validators/domain.schemas';

const router = Router();

router.use(requireAuth);

router.get(
  '/',
  requireRole(['ADMIN', 'RECEPTIONIST', 'TRAINER', 'STAFF', 'MEMBER']),
  validateRequest({ query: foodQuerySchema }),
  getFoods
);

router.post(
  '/',
  requireRole(['ADMIN', 'TRAINER', 'STAFF']),
  validateRequest({ body: createFoodBodySchema }),
  createFood
);

export default router;
