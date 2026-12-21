/* eslint-disable @typescript-eslint/no-explicit-any */
import { BillingRepository, billingRepository } from '../repositories/billing.repository';
import { CACHE_KEYS, invalidateTenantCacheScopes, memoryCache } from '../utils/cache';
import { BadRequestError, ForbiddenError, NotFoundError } from '../utils/errors';
import { getStudioDayBounds } from './attendance.service';
import {
  assertBranchOwnership,
  buildBranchWhere,
  PRIMARY_BRANCH_ID,
  scopedCacheKey,
  type TenantScope,
} from '../utils/tenant';
import {
  computeCollectedAmount,
  computeInvoiceBreakdown,
  computePendingBalance,
  createSubscriptionWithRepository,
  normalizeSubscriptionBalanceRead,
  roundCurrency,
  syncExpiredWithRepository,
  type CreateSubscriptionInput,
} from './subscription-ledger.service';

const PLANS_CACHE_TTL_SECONDS = 300;

export class BillingService {
  constructor(private readonly repo: BillingRepository = billingRepository) {}

  // --- Plans ---
  async listActivePlans(branchId?: string | null) {
    const cacheKey = scopedCacheKey(CACHE_KEYS.MEMBERSHIP_PLANS, branchId);
    const cached = await memoryCache.getDistributed<any[]>(cacheKey, PLANS_CACHE_TTL_SECONDS);
    if (cached) {
      return { plans: cached, cached: true };
    }

    const plans = await this.repo.listActivePlans(branchId);
    memoryCache.set(cacheKey, plans, PLANS_CACHE_TTL_SECONDS);
    return { plans, cached: false };
  }

  async listAllPlans(branchId?: string | null) {
    const canUseCache = this.repo === billingRepository;
    const cacheKey = scopedCacheKey(CACHE_KEYS.MEMBERSHIP_PLANS_ALL, branchId);
    if (canUseCache) {
      const cached = await memoryCache.getDistributed<any[]>(cacheKey, PLANS_CACHE_TTL_SECONDS);
      if (cached) {
        return { plans: cached, cached: true };
      }
    }

    const plans = await this.repo.listAllPlans(branchId);
    if (canUseCache) {
      memoryCache.set(cacheKey, plans, PLANS_CACHE_TTL_SECONDS);
    }
    return { plans, cached: false };
  }

  async createPlan(data: any) {
    const branchId = data.branchId ?? PRIMARY_BRANCH_ID;
    const price = Number(data.price);
    const gstPercentage = Number(data.gstPercentage ?? 18.0);
    const plan = await this.repo.createPlan({
      ...data,
      branchId,
      price,
      priceInPaise: Math.round(price * 100),
      gstPercentage,
      taxPercent: gstPercentage,
      isActive: data.isActive ?? true,
    });
    invalidateTenantCacheScopes(branchId, 'plans', 'dashboard', 'reports', 'members');
    return plan;
  }

  async updatePlan(id: string, data: any, tenant?: TenantScope) {
    const existing = await this.repo.findPlanById(id);
    if (!existing) throw new NotFoundError('Plan not found');
    const branchId = (existing as { branchId?: string | null }).branchId ?? PRIMARY_BRANCH_ID;
    assertBranchOwnership(branchId, tenant);

    const payload = { ...data };
    if (typeof data.price === 'number') {
      payload.priceInPaise = Math.round(data.price * 100);
    }
    if (typeof data.gstPercentage === 'number') {
      payload.taxPercent = data.gstPercentage;
    }

    const plan = await this.repo.updatePlan(id, payload);
    invalidateTenantCacheScopes(branchId, 'plans', 'dashboard', 'reports', 'members');
    return plan;
  }

  async deletePlan(id: string, tenant?: TenantScope) {
    const existing = await this.repo.findPlanById(id);
    if (!existing) throw new NotFoundError('Plan not found');
    const branchId = (existing as { branchId?: string | null }).branchId ?? PRIMARY_BRANCH_ID;
    assertBranchOwnership(branchId, tenant);

    await this.repo.deactivatePlan(id);
    invalidateTenantCacheScopes(branchId, 'plans', 'dashboard', 'reports', 'members');
  }

  // --- Subscriptions & Payments ---
  async createSubscription(input: CreateSubscriptionInput, tenant?: TenantScope) {
    const { subscription } = await createSubscriptionWithRepository(this.repo, input, tenant);
    return subscription;
  }

  async listSubscriptions(
    filters: { search?: unknown; status?: unknown; paymentStatus?: unknown },
    branchId?: string | null
  ) {
    const canUseCache = this.repo === billingRepository;
    const statusKey =
      filters.status && filters.status !== 'All Status' && filters.status !== 'ALL'
        ? String(filters.status).toUpperCase()
        : 'ALL';
    const paymentStatusKey =
      filters.paymentStatus && filters.paymentStatus !== 'All Payments' && filters.paymentStatus !== 'ALL'
        ? String(filters.paymentStatus).toUpperCase()
        : 'ALL';
    const searchStr = filters.search ? String(filters.search).trim() : '';
    const cacheKey = `${scopedCacheKey(CACHE_KEYS.SUBSCRIPTIONS_LIST, branchId)}:${statusKey}:${paymentStatusKey}`;

    if (canUseCache && !searchStr) {
      const cached = await memoryCache.getDistributed<any[]>(cacheKey, 30);
      if (cached) {
        return cached;
      }
    }

    await syncExpiredWithRepository(this.repo, 300, branchId);

    const andFilters: Record<string, any>[] = [];
    const branchFilter = buildBranchWhere(branchId);
    if (Object.keys(branchFilter).length > 0) {
      andFilters.push(branchFilter);
    }

    const where: Record<string, any> = {};
    if (statusKey !== 'ALL') {
      where.status = statusKey;
    }
    if (paymentStatusKey !== 'ALL') {
      where.paymentStatus = paymentStatusKey;
    }
    if (searchStr) {
      andFilters.push({
        OR: [
          { member: { memberId: { contains: searchStr, mode: 'insensitive' } } },
          { member: { user: { firstName: { contains: searchStr, mode: 'insensitive' } } } },
          { member: { user: { lastName: { contains: searchStr, mode: 'insensitive' } } } },
          { member: { user: { email: { contains: searchStr, mode: 'insensitive' } } } },
          { member: { user: { phone: { contains: searchStr, mode: 'insensitive' } } } },
          { plan: { name: { contains: searchStr, mode: 'insensitive' } } },
        ],
      });
    }
    if (andFilters.length > 0) {
      where.AND = andFilters;
    }

    const subs = await this.repo.listSubscriptions(where);
    const normalized = subs.map((sub: any) => normalizeSubscriptionBalanceRead(sub));
    if (canUseCache && !searchStr) {
      memoryCache.set(cacheKey, normalized, 30);
    }
    return normalized;
  }

  async getPaymentStats(branchId?: string | null) {
    const canUseCache = this.repo === billingRepository;
    const cacheKey = scopedCacheKey(CACHE_KEYS.PAYMENT_STATS, branchId);
    if (canUseCache) {
      const cached = await memoryCache.getDistributed<any>(cacheKey, 45);
      if (cached) {
        return cached;
      }
    }

    const { startOfDay: today } = getStudioDayBounds(new Date());
    const firstDayOfMonth = new Date(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1, 0, 0, 0, 0) - 5.5 * 3600_000
    );

    const [monthSubs, totalRecords, pendingSubs] = await this.repo.findPaymentStatsInputs(
      firstDayOfMonth,
      branchId
    );

    let todaysCollection = 0;
    let thisMonth = 0;
    for (const sub of monthSubs) {
      const collected = computeCollectedAmount(sub);
      thisMonth += collected;
      if (sub.createdAt >= today) {
        todaysCollection += collected;
      }
    }

    const totalPending = roundCurrency(
      pendingSubs.reduce((sum, sub) => sum + computePendingBalance(sub), 0)
    );

    const stats = {
      todaysCollection: roundCurrency(todaysCollection),
      thisMonth: roundCurrency(thisMonth),
      totalRecords,
      totalPending,
    };
    if (canUseCache) {
      memoryCache.set(cacheKey, stats, 45);
    }
    return stats;
  }

  async updateSubscription(
    id: string,
    input: {
      status?: string;
      paymentStatus?: 'PAID' | 'PENDING';
      paymentMethod?: string;
      startDate?: string;
      planId?: string;
      balanceAmount?: number;
    },
    tenant?: TenantScope
  ) {
    const currentSub = await this.repo.findSubscriptionWithLedger(id);
    if (!currentSub) {
      throw new NotFoundError('Subscription not found');
    }

    const subBranchId =
      (currentSub as { branchId?: string | null }).branchId ??
      (currentSub as { member?: { branchId?: string | null } }).member?.branchId ??
      PRIMARY_BRANCH_ID;
    assertBranchOwnership(subBranchId, tenant);

    const effectivePlanId = input.planId || currentSub.planId;
    const effectivePlan = input.planId ? await this.repo.findPlanById(input.planId) : currentSub.plan;
    if (!effectivePlan) {
      throw new NotFoundError('Plan not found');
    }
    if (input.planId) {
      if ((effectivePlan as { isActive?: boolean }).isActive === false) {
        throw new BadRequestError('Cannot switch subscription to an inactive membership plan');
      }
      const planBranchId = (effectivePlan as { branchId?: string | null }).branchId ?? PRIMARY_BRANCH_ID;
      if (planBranchId !== subBranchId && planBranchId !== PRIMARY_BRANCH_ID) {
        throw new ForbiddenError('Selected plan does not belong to the member branch');
      }
    }

    const effectivePaymentStatus = input.paymentStatus ?? (currentSub.paymentStatus as 'PAID' | 'PENDING');
    const effectiveMethod = input.paymentMethod ?? currentSub.paymentMethod;
    const effectiveBalance =
      effectivePaymentStatus === 'PAID'
        ? 0
        : roundCurrency(input.balanceAmount !== undefined ? input.balanceAmount : currentSub.balanceAmount);
    if (effectivePaymentStatus === 'PENDING' && effectiveBalance > effectivePlan.price) {
      throw new BadRequestError('Balance amount cannot exceed the plan price');
    }

    const dataToUpdate: Record<string, any> = {
      ...(input.status !== undefined && { status: input.status }),
      paymentStatus: effectivePaymentStatus,
      paymentMethod: effectiveMethod,
      balanceAmount: effectiveBalance,
    };

    if (input.startDate || input.planId) {
      const start = input.startDate ? new Date(input.startDate) : new Date(currentSub.startDate);
      const end = new Date(start);
      end.setDate(end.getDate() + effectivePlan.durationDays);
      dataToUpdate.startDate = start;
      dataToUpdate.endDate = end;
      dataToUpdate.planId = effectivePlanId;
      if (input.status === undefined && (currentSub.status === 'ACTIVE' || currentSub.status === 'EXPIRED')) {
        const todayMidnight = new Date();
        todayMidnight.setHours(0, 0, 0, 0);
        dataToUpdate.status = end < todayMidnight ? 'EXPIRED' : 'ACTIVE';
      }
    }

    let invoiceUpdate:
      | { subtotal: number; gstAmount: number; totalAmount: number; status: string }
      | undefined;
    let incrementalPayment:
      | { amount: number; method: string; invoiceNumber?: string }
      | undefined;

    if (currentSub.invoice) {
      const breakdown = computeInvoiceBreakdown(
        effectivePlan.price,
        effectivePlan.gstPercentage,
        effectivePaymentStatus,
        effectiveBalance
      );
      invoiceUpdate = {
        subtotal: breakdown.subtotal,
        gstAmount: breakdown.gstAmount,
        totalAmount: breakdown.totalAmount,
        status: breakdown.invoiceStatus,
      };
      const existingPayments = currentSub.invoice.payments ?? [];
      const settledPayments = existingPayments.filter(
        (p: { status?: string | null }) => !p.status || p.status === 'CAPTURED' || p.status === 'COMPLETED'
      );
      const totalPaidSoFar = settledPayments.reduce((acc, p) => acc + p.amount, 0);
      if (breakdown.paidAmount > totalPaidSoFar) {
        const baseInvoiceNumber = currentSub.invoice.invoiceNumber;
        const usedNumbers = new Set(
          existingPayments
            .map((p: { invoiceNumber?: string | null }) => p.invoiceNumber)
            .filter((num): num is string => Boolean(num))
        );
        let paymentInvoiceNumber: string | undefined = baseInvoiceNumber;
        if (
          baseInvoiceNumber &&
          (usedNumbers.has(baseInvoiceNumber) || existingPayments.length > 0)
        ) {
          let seq = existingPayments.length + 1;
          while (usedNumbers.has(`${baseInvoiceNumber}-P${seq}`)) {
            seq += 1;
          }
          paymentInvoiceNumber = `${baseInvoiceNumber}-P${seq}`;
        }
        incrementalPayment = {
          amount: roundCurrency(breakdown.paidAmount - totalPaidSoFar),
          method: effectiveMethod,
          invoiceNumber: paymentInvoiceNumber,
        };
      }
    }

    const updated = await this.repo.updateSubscriptionLedgerTransaction({
      id,
      branchId: subBranchId,
      memberId: currentSub.memberId,
      planId: effectivePlanId,
      dataToUpdate,
      invoiceId: currentSub.invoice?.id,
      invoiceNumber: currentSub.invoice?.invoiceNumber,
      newExpiryDate: (dataToUpdate.endDate as Date | undefined) ?? currentSub.endDate,
      invoiceUpdate,
      incrementalPayment,
    });

    invalidateTenantCacheScopes(subBranchId, 'dashboard', 'reports', 'members', 'subscriptions');
    return updated;
  }

  async deleteSubscription(id: string, tenant?: TenantScope) {
    const sub = await this.repo.findSubscriptionWithLedger(id);
    if (!sub) {
      throw new NotFoundError('Subscription not found');
    }

    const subBranchId =
      (sub as { branchId?: string | null }).branchId ??
      (sub as { member?: { branchId?: string | null } }).member?.branchId ??
      PRIMARY_BRANCH_ID;
    assertBranchOwnership(subBranchId, tenant);

    await this.repo.deleteSubscriptionCascade(id, sub.invoice?.id);
    invalidateTenantCacheScopes(subBranchId, 'dashboard', 'reports', 'members', 'subscriptions');
  }

  // --- Studio Expenses ---
  private resolveExpenseAmounts(amount?: number, amountInPaise?: number) {
    if (amountInPaise !== undefined && Number.isFinite(amountInPaise)) {
      const paise = Math.max(0, Math.trunc(amountInPaise));
      return { amountInPaise: paise, amount: roundCurrency(paise / 100) };
    }
    const paise = Math.max(0, Math.round(Number(amount ?? 0) * 100));
    return { amountInPaise: paise, amount: roundCurrency(paise / 100) };
  }

  private enrichExpenseRecord(exp: any) {
    const amountInPaise =
      typeof exp.amountInPaise === 'number'
        ? Math.trunc(exp.amountInPaise)
        : Math.round(Number(exp.amount || 0) * 100);
    return {
      ...exp,
      amountInPaise,
      amount: roundCurrency(amountInPaise / 100),
      isRecurring: Boolean(exp.isRecurring),
    };
  }

  private resolveCategoryFilterValues(categoryInput: string): string[] {
    const trimmed = categoryInput.trim();
    const aliasGroups: string[][] = [
      ['Rent', 'RENT'],
      ['Electricity & Water', 'ELECTRICITY', 'WATER'],
      ['Equipment Maintenance', 'MAINTENANCE'],
      ['Cleaning & Supplies', 'CLEANING'],
      ['Marketing'],
      ['Software & Internet'],
      ['Other', 'OTHER'],
      ['SALARY'],
    ];
    for (const group of aliasGroups) {
      if (group.includes(trimmed)) {
        return group;
      }
    }
    return [trimmed];
  }

  async createExpense(input: {
    branchId?: string;
    title: string;
    category: string;
    amount?: number;
    amountInPaise?: number;
    date?: string;
    expenseDate?: string;
    paymentMethod: string;
    isRecurring?: boolean;
    recordedBy?: string;
    notes?: string;
  }) {
    const { amountInPaise, amount } = this.resolveExpenseAmounts(input.amount, input.amountInPaise);
    const effectiveDateRaw = input.expenseDate ?? input.date;
    const branchId = input.branchId ?? PRIMARY_BRANCH_ID;
    const created = await this.repo.createExpense({
      branchId,
      title: input.title,
      category: input.category,
      amount,
      amountInPaise,
      date: effectiveDateRaw ? new Date(effectiveDateRaw) : new Date(),
      paymentMethod: input.paymentMethod,
      isRecurring: Boolean(input.isRecurring),
      recordedBy: input.recordedBy,
      notes: input.notes,
    });
    invalidateTenantCacheScopes(branchId, 'reports', 'dashboard', 'expenses');
    return this.enrichExpenseRecord(created);
  }

  async listExpenses(
    monthParam?: unknown,
    yearParam?: unknown,
    branchId?: string | null,
    categoryParam?: unknown
  ) {
    const whereClause: Record<string, any> = {
      ...buildBranchWhere(branchId),
    };

    if (typeof monthParam === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(monthParam.trim())) {
      const [yStr, mStr] = monthParam.trim().split('-');
      const y = Number(yStr);
      const m = Number(mStr);
      whereClause.date = {
        gte: new Date(Date.UTC(y, m - 1, 1, 0, 0, 0, 0)),
        lt: new Date(Date.UTC(y, m, 1, 0, 0, 0, 0)),
      };
    } else if (monthParam) {
      const m = Number(monthParam);
      const y = yearParam ? Number(yearParam) : new Date().getUTCFullYear();
      if (isNaN(m) || isNaN(y) || m < 1 || m > 12 || y < 2000 || y > 2100) {
        throw new BadRequestError('Invalid month or year parameter');
      }
      whereClause.date = {
        gte: new Date(Date.UTC(y, m - 1, 1, 0, 0, 0, 0)),
        lt: new Date(Date.UTC(y, m, 1, 0, 0, 0, 0)),
      };
    }

    if (typeof categoryParam === 'string' && categoryParam.trim() && categoryParam.trim() !== 'ALL') {
      const values = this.resolveCategoryFilterValues(categoryParam);
      whereClause.category = values.length === 1 ? values[0] : { in: values };
    }

    const monthKey = monthParam ? String(monthParam).trim() : 'ALL';
    const yearKey = yearParam ? String(yearParam).trim() : 'ALL';
    const categoryKey =
      typeof categoryParam === 'string' && categoryParam.trim() ? categoryParam.trim() : 'ALL';
    const canUseCache = this.repo === billingRepository;
    const cacheKey = `${scopedCacheKey(CACHE_KEYS.EXPENSES_LIST, branchId)}:${monthKey}:${yearKey}:${categoryKey}`;
    if (canUseCache) {
      const cached = await memoryCache.getDistributed<any[]>(cacheKey, 45);
      if (cached) {
        return cached;
      }
    }

    const expenses = await this.repo.listExpenses(whereClause);
    const enriched = expenses.map((e: any) => this.enrichExpenseRecord(e));
    if (canUseCache) {
      memoryCache.set(cacheKey, enriched, 45);
    }
    return enriched;
  }

  async updateExpense(
    id: string,
    input: {
      title?: string;
      category?: string;
      amount?: number;
      amountInPaise?: number;
      date?: string;
      expenseDate?: string;
      paymentMethod?: string;
      isRecurring?: boolean;
      notes?: string;
    },
    tenant?: TenantScope
  ) {
    const existing = await this.repo.findExpenseById(id);
    if (!existing) throw new NotFoundError('Expense not found');
    assertBranchOwnership((existing as { branchId?: string | null }).branchId, tenant);

    const hasAmountUpdate = input.amount !== undefined || input.amountInPaise !== undefined;
    const resolvedAmounts = hasAmountUpdate
      ? this.resolveExpenseAmounts(input.amount, input.amountInPaise)
      : null;
    const effectiveDateRaw = input.expenseDate ?? input.date;

    const updated = await this.repo.updateExpense(id, {
      ...(input.title !== undefined && { title: input.title }),
      ...(input.category !== undefined && { category: input.category }),
      ...(resolvedAmounts && {
        amount: resolvedAmounts.amount,
        amountInPaise: resolvedAmounts.amountInPaise,
      }),
      ...(effectiveDateRaw !== undefined &&
        effectiveDateRaw.trim() !== '' && {
          date: new Date(effectiveDateRaw),
        }),
      ...(input.paymentMethod !== undefined && { paymentMethod: input.paymentMethod }),
      ...(input.isRecurring !== undefined && { isRecurring: Boolean(input.isRecurring) }),
      ...(input.notes !== undefined && { notes: input.notes }),
    });
    invalidateTenantCacheScopes((existing as { branchId?: string | null }).branchId, 'reports', 'dashboard', 'expenses');
    return this.enrichExpenseRecord(updated);
  }

  async deleteExpense(id: string, tenant?: TenantScope) {
    const existing = await this.repo.findExpenseById(id);
    if (!existing) throw new NotFoundError('Expense not found');
    assertBranchOwnership((existing as { branchId?: string | null }).branchId, tenant);

    const deleted = await this.repo.deleteExpense(id);
    invalidateTenantCacheScopes((existing as { branchId?: string | null }).branchId, 'reports', 'dashboard', 'expenses');
    return deleted;
  }
}

export const billingService = new BillingService();
