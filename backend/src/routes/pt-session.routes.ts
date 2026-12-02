import { Router } from 'express';
import { logPtSession } from '../controllers/trainer.controller';
import { requireAuth, requireRole } from '../middlewares/auth.middleware';
import { validateRequest } from '../middlewares/validate.middleware';
import { logPtSessionBodySchema } from '../validators/domain.schemas';

const router = Router();

router.use(requireAuth);

router.post(
  '/',
  requireRole(['ADMIN', 'TRAINER', 'STAFF']),
  validateRequest({ body: logPtSessionBodySchema }),
  logPtSession
);

export default router;
