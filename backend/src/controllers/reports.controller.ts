import { Response } from 'express';
import { AuthRequest } from '../middlewares/auth.middleware';
import { asyncHandler } from '../middlewares/error.middleware';
import { analyticsService } from '../services/analytics.service';
import { sendSuccess } from '../utils/response';

export const getReports = asyncHandler(async (req: AuthRequest, res: Response) => {
  const branchId = req.tenant?.branchId ?? null;
  const { data, cached } = await analyticsService.getReportsOverview(branchId);
  res.setHeader('Cache-Control', 'private, no-cache');
  return sendSuccess(res, {
    data,
    meta: { cached, branchId: branchId ?? 'all' },
  });
});

export const getProfitLossReport = asyncHandler(async (req: AuthRequest, res: Response) => {
  const branchId = req.tenant?.branchId ?? null;
  const { month } = (req.validated?.query ?? req.query) as { month?: string };
  const data = await analyticsService.getMonthlyProfitLoss(month, branchId);
  res.setHeader('Cache-Control', 'private, no-cache');
  return sendSuccess(res, {
    data,
    meta: { branchId: branchId ?? 'all' },
  });
});
