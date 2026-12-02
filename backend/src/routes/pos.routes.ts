import { Router } from 'express';
import { createPosSale, getPosSales } from '../controllers/pos.controller';
import { requireAuth, requireRole } from '../middlewares/auth.middleware';
import { validateRequest } from '../middlewares/validate.middleware';
import {
  createPosSaleBodySchema,
  posSalesListQuerySchema,
} from '../validators/domain.schemas';

const router = Router();

router.use(requireAuth);

router.post(
  '/sales',
  requireRole(['ADMIN', 'RECEPTIONIST', 'STAFF']),
  validateRequest({ body: createPosSaleBodySchema }),
  createPosSale
);

router.get(
  '/sales',
  requireRole(['ADMIN', 'RECEPTIONIST', 'STAFF']),
  validateRequest({ query: posSalesListQuerySchema }),
  getPosSales
);

export default router;
