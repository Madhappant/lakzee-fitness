import { Router } from 'express';
import {
  assignPtMember,
  createTrainer,
  getTrainerCommissions,
  getTrainerMembers,
  getTrainers,
  getTrainerSessions,
  markTrainerPayoutPaid,
  patchTrainerStatus,
  updateTrainer,
} from '../controllers/trainer.controller';
import { requireAuth, requireRole } from '../middlewares/auth.middleware';
import { validateRequest } from '../middlewares/validate.middleware';
import {
  assignPtMemberBodySchema,
  createTrainerBodySchema,
  markTrainerPayoutPaidBodySchema,
  trainerCommissionQuerySchema,
  updateTrainerBodySchema,
  updateTrainerStatusBodySchema,
} from '../validators/domain.schemas';

const router = Router();

router.use(requireAuth);

// Keep static /commissions before /:id parameterized routes
router.get(
  '/commissions',
  requireRole(['ADMIN', 'RECEPTIONIST', 'TRAINER', 'STAFF']),
  validateRequest({ query: trainerCommissionQuerySchema }),
  getTrainerCommissions
);

router.get(
  '/',
  requireRole(['ADMIN', 'RECEPTIONIST', 'TRAINER', 'STAFF']),
  getTrainers
);

router.post(
  '/',
  requireRole(['SUPER_ADMIN', 'BRANCH_ADMIN']),
  validateRequest({ body: createTrainerBodySchema }),
  createTrainer
);

router.put(
  '/:id',
  requireRole(['SUPER_ADMIN', 'BRANCH_ADMIN']),
  validateRequest({ body: updateTrainerBodySchema }),
  updateTrainer
);

router.patch(
  '/:id/status',
  requireRole(['SUPER_ADMIN', 'BRANCH_ADMIN']),
  validateRequest({ body: updateTrainerStatusBodySchema }),
  patchTrainerStatus
);

router.post(
  '/:id/assign',
  requireRole(['ADMIN', 'RECEPTIONIST', 'TRAINER', 'STAFF']),
  validateRequest({ body: assignPtMemberBodySchema }),
  assignPtMember
);

router.get(
  '/:id/members',
  requireRole(['ADMIN', 'RECEPTIONIST', 'TRAINER', 'STAFF']),
  getTrainerMembers
);

router.get(
  '/:id/sessions',
  requireRole(['ADMIN', 'RECEPTIONIST', 'TRAINER', 'STAFF']),
  getTrainerSessions
);

router.post(
  '/:id/payouts/mark-paid',
  requireRole(['SUPER_ADMIN', 'BRANCH_ADMIN']),
  validateRequest({ body: markTrainerPayoutPaidBodySchema }),
  markTrainerPayoutPaid
);

export default router;
