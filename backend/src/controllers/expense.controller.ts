import { Response } from 'express';
import { AuthRequest } from '../middlewares/auth.middleware';
import { asyncHandler } from '../middlewares/error.middleware';
import { auditService } from '../services/audit.service';
import { billingService } from '../services/billing.service';
import { sendSuccess } from '../utils/response';
import { resolveWriteBranchId } from '../utils/tenant';

export const createExpense = asyncHandler(async (req: AuthRequest, res: Response) => {
  const branchId = resolveWriteBranchId({
    userRole: req.user?.role,
    userBranchId: req.user?.branchId,
    requestedBranchId: req.body.branchId ?? req.tenant?.branchId,
  });
  const recordedBy = req.user?.id;

  const expense = await billingService.createExpense({
    ...req.body,
    branchId,
    recordedBy,
  });

  auditService.record({
    branchId: expense.branchId ?? branchId,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: 'EXPENSE_CREATED',
    targetId: expense.id,
    ipAddress: req.ip,
    description: `Recorded expense "${expense.title}" (${expense.category})`,
    metadata: {
      amountInPaise: expense.amountInPaise,
      category: expense.category,
      isRecurring: expense.isRecurring,
      paymentMethod: expense.paymentMethod,
    },
  });

  return sendSuccess(res, { statusCode: 201, data: expense });
});

export const getExpenses = asyncHandler(async (req: AuthRequest, res: Response) => {
  const { month, year, category } = req.validated?.query ?? req.query;
  const expenses = await billingService.listExpenses(month, year, req.tenant?.branchId, category);
  res.setHeader('Cache-Control', 'private, no-cache');
  return sendSuccess(res, {
    data: expenses,
    meta: { total: expenses.length, branchId: req.tenant?.branchId ?? 'all' },
  });
});

export const updateExpense = asyncHandler(async (req: AuthRequest, res: Response) => {
  const expense = await billingService.updateExpense(req.params.id as string, req.body, req.tenant);

  auditService.record({
    branchId: expense.branchId ?? req.tenant?.branchId,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: 'EXPENSE_UPDATED',
    targetId: expense.id,
    ipAddress: req.ip,
    description: `Updated expense "${expense.title}"`,
    metadata: {
      amountInPaise: expense.amountInPaise,
      category: expense.category,
      isRecurring: expense.isRecurring,
    },
  });

  return sendSuccess(res, { data: expense });
});

export const deleteExpense = asyncHandler(async (req: AuthRequest, res: Response) => {
  const deleted = await billingService.deleteExpense(req.params.id as string, req.tenant);

  auditService.record({
    branchId: (deleted as { branchId?: string | null })?.branchId ?? req.tenant?.branchId,
    actorId: req.user?.id,
    actorRole: req.user?.role,
    action: 'EXPENSE_DELETED',
    targetId: req.params.id as string,
    ipAddress: req.ip,
    description: `Deleted expense "${(deleted as { title?: string })?.title ?? req.params.id}"`,
  });

  return sendSuccess(res, { message: 'Expense deleted successfully' });
});
