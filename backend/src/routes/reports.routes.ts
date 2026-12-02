import { Router } from 'express';
import { getProfitLossReport, getReports } from '../controllers/reports.controller';
import { requireAuth, requireRole } from '../middlewares/auth.middleware';
import { validateRequest } from '../middlewares/validate.middleware';
import { profitLossQuerySchema } from '../validators/domain.schemas';

const router = Router();

router.use(requireAuth);
router.get('/', requireRole(['SUPER_ADMIN', 'ADMIN']), getReports);
router.get(
  '/profit-loss',
  requireRole(['SUPER_ADMIN', 'BRANCH_ADMIN']),
  validateRequest({ query: profitLossQuerySchema }),
  getProfitLossReport
);

export default router;
