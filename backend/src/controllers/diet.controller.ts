import { Response } from 'express';
import { AuthRequest } from '../middlewares/auth.middleware';
import { asyncHandler } from '../middlewares/error.middleware';
import { auditService } from '../services/audit.service';
import { dietService } from '../services/diet.service';
import { sendSuccess } from '../utils/response';

export const getFoods = asyncHandler(async (req: AuthRequest, res: Response) => {
  const filters = (req.validated?.query ?? req.query) as {
    category?: string;
    dietType?: string;
    search?: string;
  };
  const foods = await dietService.listFoods(filters, req.tenant);
  return sendSuccess(res, { data: foods });
});

export const createFood = asyncHandler(async (req: AuthRequest, res: Response) => {
  const created = await dietService.createCustomFood(req.body, req.user, req.tenant);

  auditService.record({
    branchId: created.branchId ?? req.tenant?.branchId,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: 'FOOD_ITEM_CREATED',
    targetId: created.id,
    ipAddress: req.ip,
    description: `Added food staple "${created.name}" (${created.category} · ${created.dietType})`,
    metadata: {
      calories: created.calories,
      proteinG: created.proteinG,
      isGlobal: created.isGlobal,
    },
  });

  return sendSuccess(res, { statusCode: 201, data: created });
});

export const getMemberDiet = asyncHandler(async (req: AuthRequest, res: Response) => {
  const targetId = String(req.params.id);
  const result = await dietService.getMemberDiet(targetId, req.user, req.tenant);
  return sendSuccess(res, { data: result });
});

export const putMemberDiet = asyncHandler(async (req: AuthRequest, res: Response) => {
  const targetId = String(req.params.id);
  const saved = await dietService.upsertMemberDiet(targetId, req.body, req.user, req.tenant);

  auditService.record({
    branchId: saved.branchId,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: 'MEMBER_DIET_UPDATED',
    targetId: saved.memberId,
    ipAddress: req.ip,
    description: `Saved diet chart "${saved.plan?.planTitle ?? req.body.planTitle}" (${saved.plan?.totals.calories ?? 0} kcal planned) for member ${saved.memberId}`,
    metadata: {
      goal: saved.plan?.goal,
      dietPreference: saved.plan?.dietPreference,
      mealCount: saved.plan?.meals.length ?? 0,
      plannedCalories: saved.plan?.totals.calories ?? 0,
      plannedProteinG: saved.plan?.totals.proteinG ?? 0,
    },
  });

  return sendSuccess(res, { data: saved.plan });
});

export const downloadMemberDietPdf = asyncHandler(async (req: AuthRequest, res: Response) => {
  const targetId = String(req.params.id);
  const { buffer, filename } = await dietService.generateMemberDietPdf(targetId, req.user, req.tenant);

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Content-Length', String(buffer.length));
  res.setHeader('Cache-Control', 'no-store');
  return res.status(200).send(buffer);
});
