/* eslint-disable @typescript-eslint/no-explicit-any */
import { AnalyticsRepository, analyticsRepository } from '../repositories/analytics.repository';
import { roleHasPermission } from '../middlewares/auth.middleware';
import { CACHE_KEYS, memoryCache } from '../utils/cache';
import { scopedCacheKey } from '../utils/tenant';
import { computeCollectedAmount, computePendingBalance, roundCurrency } from './subscription-ledger.service';
import { computeTrainerMonthlyCommission, normalizeMonthKey } from './trainer.service';
import { getStudioDayBounds } from './attendance.service';

const PNL_MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

export function toUtcMonthKey(dateInput: Date | string): string {
  const d = new Date(dateInput);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function normalizeExpenseCategoryLabel(category: string | null | undefined): string {
  const raw = (category || 'Other').trim();
  switch (raw) {
    case 'RENT':
    case 'Rent':
      return 'Rent';
    case 'ELECTRICITY':
    case 'WATER':
    case 'Electricity & Water':
      return 'Electricity & Water';
    case 'MAINTENANCE':
    case 'Equipment Maintenance':
      return 'Equipment Maintenance';
    case 'CLEANING':
    case 'Cleaning & Supplies':
      return 'Cleaning & Supplies';
    case 'SALARY':
      return 'Staff & Operations';
    case 'Marketing':
      return 'Marketing';
    case 'Software & Internet':
      return 'Software & Internet';
    case 'OTHER':
    case 'Other':
      return 'Other';
    default:
      return raw;
  }
}

export function buildSixMonthWindow(
  monthInput?: string | null,
  referenceNow: Date = new Date()
): {
  selectedMonth: string;
  previousMonth: string;
  windowStart: Date;
  windowEnd: Date;
  buckets: Array<{ month: string; label: string; monthStart: Date; monthEnd: Date }>;
} {
  const { month: selectedMonth } = normalizeMonthKey(monthInput, referenceNow);
  const [yStr, mStr] = selectedMonth.split('-');
  const selYear = Number(yStr);
  const selMonthIndex = Number(mStr) - 1;

  const buckets: Array<{ month: string; label: string; monthStart: Date; monthEnd: Date }> = [];
  for (let offset = -5; offset <= 0; offset += 1) {
    const start = new Date(Date.UTC(selYear, selMonthIndex + offset, 1, 0, 0, 0, 0));
    const end = new Date(Date.UTC(selYear, selMonthIndex + offset + 1, 1, 0, 0, 0, 0));
    const y = start.getUTCFullYear();
    const mIdx = start.getUTCMonth();
    const mKey = `${y}-${String(mIdx + 1).padStart(2, '0')}`;
    buckets.push({
      month: mKey,
      label: `${PNL_MONTH_NAMES[mIdx]} '${String(y).slice(-2)}`,
      monthStart: start,
      monthEnd: end,
    });
  }

  return {
    selectedMonth,
    previousMonth: buckets[buckets.length - 2].month,
    windowStart: buckets[0].monthStart,
    windowEnd: buckets[buckets.length - 1].monthEnd,
    buckets,
  };
}

export interface ProfitLossMonthlyBucket {
  month: string;
  label: string;
  incoming: {
    membershipRevenueInPaise: number;
    ptRevenueInPaise: number;
    posSalesInPaise: number;
    totalIncomingInPaise: number;
  };
  outgoing: {
    operatingExpensesInPaise: number;
    trainerPayoutsInPaise: number;
    posCogsInPaise: number;
    totalOutgoingInPaise: number;
  };
  netProfitInPaise: number;
  profitMarginPercent: number;
}

export function computeMonthlyProfitLossReport(params: {
  selectedMonth: string;
  previousMonth: string;
  buckets: Array<{ month: string; label: string; monthStart: Date; monthEnd: Date }>;
  payments: Array<{
    amount: number;
    amountInPaise?: number | null;
    paymentDate: Date | string;
    invoice?: { subscriptionId?: string | null } | null;
  }>;
  subscriptions: Array<{
    id: string;
    startDate: Date | string;
    paymentStatus: string;
    balanceAmount: number;
    plan?: { price: number; priceInPaise?: number | null } | null;
  }>;
  ptAssignments: Array<{
    trainerId: string;
    packageFeeInPaise: number;
    startDate: Date | string;
  }>;
  posSales: Array<{
    totalInPaise: number;
    totalCogsInPaise: number;
    soldAt: Date | string;
  }>;
  expenses: Array<{
    category: string;
    amount: number;
    amountInPaise?: number | null;
    date: Date | string;
  }>;
  trainers: Array<{
    id: string;
    branchId?: string | null;
    name: string;
    commissionModel: string;
    commissionRate: number;
    sessionRateInPaise?: number;
    baseSalaryInPaise: number;
    status: string;
    joinedAt: Date | string;
  }>;
  completedPtSessions: Array<{
    trainerId: string;
    sessionDate: Date | string;
  }>;
  trainerPayouts: Array<{
    id: string;
    trainerId: string;
    month: string;
    baseSalaryInPaise: number;
    sessionsCompleted: number;
    commissionEarnedInPaise: number;
    totalPayableInPaise: number;
    status: string;
    paidAt?: Date | null;
    paymentMethod?: string | null;
    notes?: string | null;
  }>;
}) {
  const bucketMap = new Map<
    string,
    {
      month: string;
      label: string;
      membershipRevenueInPaise: number;
      ptRevenueInPaise: number;
      posSalesInPaise: number;
      operatingExpensesInPaise: number;
      trainerPayoutsInPaise: number;
      posCogsInPaise: number;
    }
  >();

  for (const b of params.buckets) {
    bucketMap.set(b.month, {
      month: b.month,
      label: b.label,
      membershipRevenueInPaise: 0,
      ptRevenueInPaise: 0,
      posSalesInPaise: 0,
      operatingExpensesInPaise: 0,
      trainerPayoutsInPaise: 0,
      posCogsInPaise: 0,
    });
  }

  // 1. Membership Revenue: sum captured/completed Payment rows + non-duplicated Subscriptions
  const paidSubIds = new Set<string>();
  for (const p of params.payments) {
    if (p.invoice?.subscriptionId) {
      paidSubIds.add(p.invoice.subscriptionId);
    }
    const mKey = toUtcMonthKey(p.paymentDate);
    const bucket = bucketMap.get(mKey);
    if (!bucket) continue;
    const paise =
      typeof p.amountInPaise === 'number'
        ? Math.trunc(p.amountInPaise)
        : Math.round(Number(p.amount || 0) * 100);
    bucket.membershipRevenueInPaise += Math.max(0, paise);
  }

  for (const sub of params.subscriptions) {
    if (paidSubIds.has(sub.id)) continue;
    const mKey = toUtcMonthKey(sub.startDate);
    const bucket = bucketMap.get(mKey);
    if (!bucket) continue;
    const collectedRupees = computeCollectedAmount(sub);
    bucket.membershipRevenueInPaise += Math.max(0, Math.round(collectedRupees * 100));
  }

  // 2. PT Package Revenue + aggregate per-trainer PT revenue in each month
  const ptAssignByMonthTrainer = new Map<string, { revenue: number; count: number }>();
  for (const assign of params.ptAssignments) {
    const mKey = toUtcMonthKey(assign.startDate);
    const bucket = bucketMap.get(mKey);
    const fee = Math.max(0, Math.trunc(assign.packageFeeInPaise || 0));
    if (bucket) {
      bucket.ptRevenueInPaise += fee;
    }
    const key = `${mKey}:${assign.trainerId}`;
    const curr = ptAssignByMonthTrainer.get(key) ?? { revenue: 0, count: 0 };
    curr.revenue += fee;
    curr.count += 1;
    ptAssignByMonthTrainer.set(key, curr);
  }

  // 3. POS Sales Revenue & COGS
  for (const sale of params.posSales) {
    const mKey = toUtcMonthKey(sale.soldAt);
    const bucket = bucketMap.get(mKey);
    if (!bucket) continue;
    bucket.posSalesInPaise += Math.max(0, Math.trunc(sale.totalInPaise || 0));
    bucket.posCogsInPaise += Math.max(0, Math.trunc(sale.totalCogsInPaise || 0));
  }

  // 4. Operating Expenses + Selected Month Category Breakdown
  const expenseCategoryTotals = new Map<string, number>();
  for (const exp of params.expenses) {
    const mKey = toUtcMonthKey(exp.date);
    const bucket = bucketMap.get(mKey);
    const paise =
      typeof exp.amountInPaise === 'number'
        ? Math.max(0, Math.trunc(exp.amountInPaise))
        : Math.max(0, Math.round(Number(exp.amount || 0) * 100));
    if (bucket) {
      bucket.operatingExpensesInPaise += paise;
    }
    if (mKey === params.selectedMonth && paise > 0) {
      const catLabel = normalizeExpenseCategoryLabel(exp.category);
      expenseCategoryTotals.set(catLabel, (expenseCategoryTotals.get(catLabel) ?? 0) + paise);
    }
  }

  // 5. Trainer Salaries & Commissions per month via unified FinOps commission engine
  const ptSessionsByMonthTrainer = new Map<string, number>();
  for (const sess of params.completedPtSessions) {
    const key = `${toUtcMonthKey(sess.sessionDate)}:${sess.trainerId}`;
    ptSessionsByMonthTrainer.set(key, (ptSessionsByMonthTrainer.get(key) ?? 0) + 1);
  }

  const payoutByMonthTrainer = new Map<string, (typeof params.trainerPayouts)[number]>();
  for (const payout of params.trainerPayouts) {
    payoutByMonthTrainer.set(`${payout.month}:${payout.trainerId}`, payout);
  }

  for (const b of params.buckets) {
    const bucket = bucketMap.get(b.month)!;
    for (const trainer of params.trainers) {
      const key = `${b.month}:${trainer.id}`;
      const existingPayout = payoutByMonthTrainer.get(key) ?? null;
      const assignAgg = ptAssignByMonthTrainer.get(key) ?? { revenue: 0, count: 0 };
      const sessionsCompleted = ptSessionsByMonthTrainer.get(key) ?? 0;

      if (!existingPayout) {
        const joinedMonth = toUtcMonthKey(trainer.joinedAt);
        const hasActivity = assignAgg.count > 0 || sessionsCompleted > 0;
        if (trainer.status !== 'ACTIVE' && !hasActivity) continue;
        if (joinedMonth > b.month && !hasActivity) continue;
      }

      const commissionEntry = computeTrainerMonthlyCommission({
        trainer,
        month: b.month,
        ptRevenueInPaise: assignAgg.revenue,
        ptPackagesCount: assignAgg.count,
        sessionsCompleted,
        existingPayout,
      });

      bucket.trainerPayoutsInPaise += Math.max(0, Math.trunc(commissionEntry.totalPayableInPaise || 0));
    }
  }

  const trend: ProfitLossMonthlyBucket[] = params.buckets.map((b) => {
    const raw = bucketMap.get(b.month)!;
    const totalIncomingInPaise =
      raw.membershipRevenueInPaise + raw.ptRevenueInPaise + raw.posSalesInPaise;
    const totalOutgoingInPaise =
      raw.operatingExpensesInPaise + raw.trainerPayoutsInPaise + raw.posCogsInPaise;
    const netProfitInPaise = totalIncomingInPaise - totalOutgoingInPaise;
    const profitMarginPercent =
      totalIncomingInPaise > 0
        ? Math.round((netProfitInPaise / totalIncomingInPaise) * 1000) / 10
        : 0;

    return {
      month: raw.month,
      label: raw.label,
      incoming: {
        membershipRevenueInPaise: raw.membershipRevenueInPaise,
        ptRevenueInPaise: raw.ptRevenueInPaise,
        posSalesInPaise: raw.posSalesInPaise,
        totalIncomingInPaise,
      },
      outgoing: {
        operatingExpensesInPaise: raw.operatingExpensesInPaise,
        trainerPayoutsInPaise: raw.trainerPayoutsInPaise,
        posCogsInPaise: raw.posCogsInPaise,
        totalOutgoingInPaise,
      },
      netProfitInPaise,
      profitMarginPercent,
    };
  });

  const current = trend[trend.length - 1];
  const prev = trend[trend.length - 2];

  const netProfitDeltaInPaise = current.netProfitInPaise - prev.netProfitInPaise;
  const netProfitDeltaPercent =
    prev.netProfitInPaise !== 0
      ? Math.round((netProfitDeltaInPaise / Math.abs(prev.netProfitInPaise)) * 1000) / 10
      : null;

  const totalOpEx = current.outgoing.operatingExpensesInPaise;
  const expenseBreakdown = Array.from(expenseCategoryTotals.entries())
    .map(([category, amountInPaise]) => ({
      category,
      amountInPaise,
      percentOfTotal: totalOpEx > 0 ? Math.round((amountInPaise / totalOpEx) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.amountInPaise - a.amountInPaise);

  return {
    month: params.selectedMonth,
    previousMonth: params.previousMonth,
    incoming: current.incoming,
    outgoing: current.outgoing,
    netProfitInPaise: current.netProfitInPaise,
    profitMarginPercent: current.profitMarginPercent,
    comparison: {
      previousTotalIncomingInPaise: prev.incoming.totalIncomingInPaise,
      previousTotalOutgoingInPaise: prev.outgoing.totalOutgoingInPaise,
      previousNetProfitInPaise: prev.netProfitInPaise,
      netProfitDeltaInPaise,
      netProfitDeltaPercent,
    },
    expenseBreakdown,
    trend,
  };
}

const IST_TIME_ZONE = 'Asia/Kolkata';

const getIstDateParts = (d: Date) => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: IST_TIME_ZONE,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(d);
  const year = Number(parts.find((p) => p.type === 'year')?.value ?? d.getUTCFullYear());
  const month = Number(parts.find((p) => p.type === 'month')?.value ?? d.getUTCMonth() + 1);
  const day = Number(parts.find((p) => p.type === 'day')?.value ?? d.getUTCDate());
  return { year, month, day };
};

const formatIstShortLabel = (d: Date) =>
  new Intl.DateTimeFormat('en-US', {
    timeZone: IST_TIME_ZONE,
    month: 'short',
    day: 'numeric',
  }).format(d);

const formatIstFullLabel = (d: Date) =>
  new Intl.DateTimeFormat('en-US', {
    timeZone: IST_TIME_ZONE,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(d);

const formatIstDateKey = (d: Date) => {
  const { year, month, day } = getIstDateParts(d);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
};

export class AnalyticsService {
  constructor(private readonly repo: AnalyticsRepository = analyticsRepository) {}

  async getDashboardStats(branchId?: string | null) {
    const cacheKey = scopedCacheKey(CACHE_KEYS.DASHBOARD_STATS, branchId);
    const cached = await memoryCache.getDistributed<any>(cacheKey, 60);
    if (cached) {
      return { data: cached, cached: true };
    }

    const now = new Date();
    const { startOfDay: today } = getStudioDayBounds(now);
    const istToday = getIstDateParts(now);

    const firstDayOfMonth = new Date(
      Date.UTC(istToday.year, istToday.month - 1, 1, 0, 0, 0, 0) - 5.5 * 3600_000
    );
    const sevenDaysFromNow = new Date(today.getTime() + 7 * 86_400_000);
    const fourteenDaysAgo = new Date(today.getTime() - 14 * 86_400_000);
    const revenueWindowStart = firstDayOfMonth < fourteenDaysAgo ? firstDayOfMonth : fourteenDaysAgo;

    const [
      [
        activeMembersData,
        checkInsCount,
        newMembersData,
        windowSubscriptions,
        recentCheckIns,
        expiringSubs,
        expiredSubs,
        allMembersWithDob,
        recentSubsList,
        pendingSubs,
      ],
      operationalAnalytics,
    ] = await Promise.all([
      this.repo.fetchDashboardInputs({
        branchId,
        today,
        firstDayOfMonth,
        sevenDaysFromNow,
        revenueWindowStart,
      }),
      this.getOperationalAnalytics(branchId).catch(() => null),
    ]);

    const revenueMap: Record<string, number> = {};
    for (let i = 13; i >= 0; i--) {
      const d = new Date(today.getTime() - i * 86_400_000);
      revenueMap[formatIstShortLabel(d)] = 0;
    }

    let monthlyRevenue = 0;
    let todaysCollection = 0;
    for (const sub of windowSubscriptions) {
      const collected = computeCollectedAmount(sub);
      if (sub.createdAt >= firstDayOfMonth) monthlyRevenue += collected;
      if (sub.createdAt >= today) todaysCollection += collected;
      if (sub.createdAt >= fourteenDaysAgo) {
        const bucketName = formatIstShortLabel(sub.createdAt);
        if (revenueMap[bucketName] !== undefined) {
          revenueMap[bucketName] += collected;
        }
      }
    }

    const revenueLast14Days = Object.keys(revenueMap).map((name) => ({
      name,
      revenue: roundCurrency(revenueMap[name]),
    }));

    const recentActivity = recentCheckIns.map((log) => ({
      id: log.id,
      title: 'Member checked in',
      description: `Lakzee ID: ${log.member.memberId} - ${log.member.user.firstName} ${log.member.user.lastName}`,
      time: log.checkIn.toISOString(),
    }));

    const expiringMembersList = expiringSubs.map((sub) => ({
      id: sub.id,
      memberId: sub.member.memberId,
      name: `${sub.member.user.firstName} ${sub.member.user.lastName}`,
      phone: sub.member.user.phone,
      planName: sub.plan?.name || 'Unknown Plan',
      date: sub.endDate.toISOString(),
    }));

    const expiredMembersList = expiredSubs.map((sub) => ({
      id: sub.id,
      memberId: sub.member.memberId,
      name: `${sub.member.user.firstName} ${sub.member.user.lastName}`,
      phone: sub.member.user.phone,
      planName: sub.plan?.name || 'Unknown Plan',
      date: sub.endDate.toISOString(),
    }));

    const currentMonth = istToday.month - 1;
    const currentDate = istToday.day;
    let birthdaysThisMonth = 0;
    const todaysBirthdays: { id: string; name: string; memberId: string }[] = [];

    for (const m of allMembersWithDob) {
      if (!m.dob) continue;
      if (m.dob.getUTCMonth() === currentMonth) {
        birthdaysThisMonth++;
        if (m.dob.getUTCDate() === currentDate) {
          todaysBirthdays.push({
            id: m.id,
            name: `${m.user.firstName} ${m.user.lastName}`,
            memberId: m.memberId,
          });
        }
      }
    }

    const recentPaymentsList = recentSubsList
      .map((sub) => ({
        id: sub.id,
        amount: computeCollectedAmount(sub),
        planName: sub.plan?.name || 'Unknown Plan',
        memberName: `${sub.member.user.firstName} ${sub.member.user.lastName}`,
        date: sub.createdAt.toISOString(),
      }))
      .filter((p) => p.amount > 0)
      .slice(0, 5);

    let totalPendingAmount = 0;
    const pendingMembersList = pendingSubs.map((sub) => {
      const owes = computePendingBalance(sub);
      totalPendingAmount += owes;
      return {
        id: sub.id,
        memberId: sub.member.memberId,
        name: `${sub.member.user.firstName} ${sub.member.user.lastName}`,
        phone: sub.member.user.phone,
        planName: sub.plan?.name || 'Unknown Plan',
        balanceAmount: owes,
        date: sub.createdAt.toISOString(),
      };
    });

    const activeMembersList = activeMembersData.map((m) => ({
      id: m.id,
      userId: m.user.id,
      memberId: m.memberId,
      name: `${m.user.firstName} ${m.user.lastName}`.trim(),
      phone: m.user.phone,
      email: m.user.email,
      planName: m.subscriptions[0]?.plan?.name || 'Active Plan',
      date: m.subscriptions[0]?.endDate ? m.subscriptions[0].endDate.toISOString() : undefined,
    }));

    const newMembersList = newMembersData.map((m) => ({
      id: m.id,
      userId: m.user.id,
      memberId: m.memberId,
      name: `${m.user.firstName} ${m.user.lastName}`.trim(),
      phone: m.user.phone,
      email: m.user.email,
      planName: m.subscriptions[0]?.plan?.name || 'No Plan Assigned',
      date: (m.joiningDate || m.user.createdAt).toISOString(),
    }));

    const dashboardData = {
      activeMembers: activeMembersData.length,
      activeMembersList,
      todaysCheckIns: checkInsCount,
      newSignups: newMembersData.length,
      newMembersList,
      monthlyRevenue: roundCurrency(monthlyRevenue),
      recentActivity,
      todaysCollection: roundCurrency(todaysCollection),
      expiringIn7Days: expiringSubs.length,
      expiredMembers: expiredSubs.length,
      birthdaysThisMonth,
      todaysBirthdays,
      revenueLast14Days,
      recentPaymentsList,
      totalPendingAmount: roundCurrency(totalPendingAmount),
      pendingMembersList,
      expiringMembersList,
      expiredMembersList,
      branchId: branchId ?? 'all',
      operationalAnalytics,
    };

    memoryCache.set(cacheKey, dashboardData, 60);
    return { data: dashboardData, cached: false };
  }

  async getReportsOverview(branchId?: string | null) {
    const cacheKey = scopedCacheKey(CACHE_KEYS.REPORTS_OVERVIEW, branchId);
    const cached = await memoryCache.getDistributed<any>(cacheKey, 60);
    if (cached) {
      return { data: cached, cached: true };
    }

    const now = new Date();
    const { startOfDay: today } = getStudioDayBounds(now);

    const thirtyDaysAgo = new Date(today.getTime() - 29 * 86_400_000);
    const sixDaysAgo = new Date(today.getTime() - 6 * 86_400_000);
    const istNow = getIstDateParts(now);
    const firstDayOfMonth = new Date(
      Date.UTC(istNow.year, istNow.month - 1, 1, 0, 0, 0, 0) - 5.5 * 3600_000
    );

    const [allSubs, activeMembersProfiles, visits30d, last7DaysVisits, thisMonthSubs] =
      await this.repo.fetchReportsInputs({
        branchId,
        now,
        firstDayOfMonth,
        thirtyDaysAgo,
        sixDaysAgo,
      });

    const dailyRevenueMap: Record<string, number> = {};
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today.getTime() - i * 86_400_000);
      dailyRevenueMap[formatIstShortLabel(d)] = 0;
    }

    const dailyVisitsMap: Record<string, number> = {};
    for (let i = 6; i >= 0; i--) {
      const d = new Date(today.getTime() - i * 86_400_000);
      dailyVisitsMap[formatIstShortLabel(d)] = 0;
    }

    for (const att of last7DaysVisits) {
      const name = formatIstShortLabel(att.checkIn);
      if (dailyVisitsMap[name] !== undefined) {
        dailyVisitsMap[name] += 1;
      }
    }

    const dailyRevenue30dMap: Record<
      string,
      { date: string; name: string; fullDate: string; revenue: number; count: number }
    > = {};
    for (let i = 29; i >= 0; i--) {
      const d = new Date(today.getTime() - i * 86_400_000);
      const key = formatIstDateKey(d);
      dailyRevenue30dMap[key] = {
        date: key,
        name: formatIstShortLabel(d),
        fullDate: formatIstFullLabel(d),
        revenue: 0,
        count: 0,
      };
    }

    const entireDailyMap: Record<
      string,
      { date: string; name: string; fullDate: string; revenue: number; count: number }
    > = {};

    if (allSubs.length > 0) {
      const maxSpanStart = new Date(today.getTime() - 365 * 86_400_000);
      const earliestRaw = getStudioDayBounds(new Date(allSubs[0].createdAt)).startOfDay;
      const start = earliestRaw < maxSpanStart ? maxSpanStart : earliestRaw > today ? today : earliestRaw;
      const curr = new Date(start);
      while (curr <= today) {
        const key = formatIstDateKey(curr);
        entireDailyMap[key] = {
          date: key,
          name: formatIstShortLabel(curr),
          fullDate: formatIstFullLabel(curr),
          revenue: 0,
          count: 0,
        };
        curr.setTime(curr.getTime() + 86_400_000);
      }
    }

    let revenue30d = 0;
    let revenueThisMonth = 0;
    const paymentMap: Record<string, number> = {};

    for (let i = 0; i < allSubs.length; i++) {
      const sub = allSubs[i];
      const paid = computeCollectedAmount(sub);
      const key = formatIstDateKey(sub.createdAt);

      if (paid > 0 && entireDailyMap[key]) {
        entireDailyMap[key].revenue = roundCurrency(entireDailyMap[key].revenue + paid);
        entireDailyMap[key].count += 1;
      }

      if (sub.createdAt >= thirtyDaysAgo) {
        revenue30d += paid;
        if (paid > 0) {
          paymentMap[sub.paymentMethod] = (paymentMap[sub.paymentMethod] || 0) + paid;
          if (dailyRevenue30dMap[key]) {
            dailyRevenue30dMap[key].revenue = roundCurrency(dailyRevenue30dMap[key].revenue + paid);
            dailyRevenue30dMap[key].count += 1;
          }
        }
      }

      if (sub.createdAt >= sixDaysAgo) {
        const name = formatIstShortLabel(sub.createdAt);
        if (dailyRevenueMap[name] !== undefined) {
          dailyRevenueMap[name] += paid;
        }
      }

      if (sub.createdAt >= firstDayOfMonth) {
        revenueThisMonth += paid;
      }
    }

    const thisMonthPaymentsDesc: any[] = (thisMonthSubs ?? []).map((sub: any) => {
      const paid = computeCollectedAmount(sub);
      const price = sub.plan?.price || 0;
      return {
        id: sub.id,
        memberId: sub.member?.memberId || '',
        memberName:
          `${sub.member?.user?.firstName || ''} ${sub.member?.user?.lastName || ''}`.trim() ||
          'Unknown Member',
        email: sub.member?.user?.email || '',
        phone: sub.member?.user?.phone || '',
        planName: sub.plan?.name || 'Membership Plan',
        planPrice: price,
        amountPaid: paid,
        balanceAmount: computePendingBalance(sub),
        paymentStatus: sub.paymentStatus,
        paymentMethod: sub.paymentMethod || 'CASH',
        status: sub.status,
        startDate: sub.startDate,
        endDate: sub.endDate,
        createdAt: sub.createdAt,
      };
    });

    let male = 0;
    let female = 0;
    let other = 0;
    const activeMembersList = activeMembersProfiles.map((m) => {
      const g = m.gender?.toUpperCase();
      if (g === 'MALE') male++;
      else if (g === 'FEMALE') female++;
      else other++;

      const currentSub = m.subscriptions[0];
      return {
        id: m.id,
        userId: m.user?.id,
        memberId: m.memberId,
        name: `${m.user?.firstName || ''} ${m.user?.lastName || ''}`.trim() || 'Unknown Member',
        email: m.user?.email || '',
        phone: m.user?.phone || '',
        planName: currentSub?.plan?.name || 'Active Plan',
        planPrice: currentSub?.plan?.price || 0,
        startDate: currentSub?.startDate,
        endDate: currentSub?.endDate,
        status: 'ACTIVE',
      };
    });

    const genderMix = [];
    if (male > 0) genderMix.push({ name: 'Male', value: male });
    if (female > 0) genderMix.push({ name: 'Female', value: female });
    if (other > 0) genderMix.push({ name: 'Other', value: other });
    if (genderMix.length === 0) genderMix.push({ name: 'None', value: 1 });

    const paymentMix = Object.keys(paymentMap).map((method) => ({
      name: method,
      value: roundCurrency(paymentMap[method]),
    }));
    if (paymentMix.length === 0) paymentMix.push({ name: 'No Data', value: 1 });

    const dailyRevenue = Object.keys(dailyRevenueMap).map((name) => ({
      name,
      revenue: roundCurrency(dailyRevenueMap[name]),
    }));

    const dailyVisits = Object.keys(dailyVisitsMap).map((name) => ({
      name,
      visits: dailyVisitsMap[name],
    }));

    const reportsData = {
      revenue30d: roundCurrency(revenue30d),
      revenueThisMonth: roundCurrency(revenueThisMonth),
      activeMembers: activeMembersProfiles.length,
      visits30d,
      dailyRevenue,
      dailyVisits,
      genderMix,
      paymentMix,
      dailyRevenue30d: Object.values(dailyRevenue30dMap),
      thisMonthPayments: thisMonthPaymentsDesc,
      activeMembersList,
      entireDailyRevenue: Object.values(entireDailyMap),
    };

    memoryCache.set(cacheKey, reportsData, 60);
    return { data: reportsData, cached: false };
  }

  async getNotificationsFeed(
    userId: string,
    userRole: string,
    tzOffsetRaw?: unknown,
    branchId?: string | null
  ) {
    const notifications: any[] = [];
    let now = new Date();

    if (tzOffsetRaw) {
      const offset = parseInt(String(tzOffsetRaw), 10);
      if (!isNaN(offset)) {
        now = new Date(Date.now() - offset * 60000);
      }
    }

    const threeDaysFromNow = new Date(now);
    threeDaysFromNow.setDate(threeDaysFromNow.getDate() + 3);

    const todayStart = new Date(now);
    todayStart.setHours(0, 0, 0, 0);

    if (roleHasPermission(userRole, ['ADMIN', 'RECEPTIONIST'])) {
      const [
        pendingInvoices,
        pendingSubs,
        expiringSubscriptions,
        membersWithBirthdays,
        recentAnnouncements,
        pendingUpiVerifications,
      ] = await this.repo.fetchStaffNotificationsData({
        branchId,
        todayStart,
        threeDaysFromNow,
        includeBirthdays: roleHasPermission(userRole, ['ADMIN']),
      });

      const seenMemberPaymentIds = new Set<string>();

      for (const upiPay of pendingUpiVerifications ?? []) {
        const memberName = upiPay.member?.user
          ? `${upiPay.member.user.firstName} ${upiPay.member.user.lastName}`.trim()
          : 'Member';
        notifications.push({
          id: `upi-verify-${upiPay.id}`,
          type: 'PAYMENT',
          title: 'Verify UPI Payment UTR',
          message: `${memberName} submitted ₹${upiPay.amount} (${upiPay.upiAccountUsed || 'PRIMARY'} · UTR: ${upiPay.utrNumber || 'Pending'}).`,
          date: upiPay.submittedAt || upiPay.paymentDate,
          link: '/admin/payments?tab=ONLINE',
          read: false,
        });
      }

      for (const invoice of pendingInvoices) {
        if ((invoice as any).subscription && (invoice as any).subscription.paymentStatus !== 'PENDING') {
          continue;
        }
        seenMemberPaymentIds.add(invoice.memberId);
        const memberName = invoice.member?.user
          ? `${invoice.member.user.firstName} ${invoice.member.user.lastName}`.trim()
          : 'Member';
        notifications.push({
          id: `inv-${invoice.id}`,
          type: 'PAYMENT',
          title: 'Pending Payment',
          message: `${memberName} has a pending invoice of ₹${invoice.totalAmount}.`,
          date: invoice.createdAt,
          link: '/admin/payments',
          read: false,
        });
      }

      for (const sub of pendingSubs) {
        if (!seenMemberPaymentIds.has(sub.memberId)) {
          seenMemberPaymentIds.add(sub.memberId);
          const amount = sub.balanceAmount > 0 ? sub.balanceAmount : sub.plan?.price || 0;
          const memberName = sub.member?.user
            ? `${sub.member.user.firstName} ${sub.member.user.lastName}`.trim()
            : 'Member';
          notifications.push({
            id: `sub-pay-${sub.id}`,
            type: 'PAYMENT',
            title: 'Pending Subscription Payment',
            message: `${memberName} has a pending payment of ₹${amount} for ${sub.plan?.name || 'plan'}.`,
            date: sub.createdAt,
            link: '/admin/payments',
            read: false,
          });
        }
      }

      for (const sub of expiringSubscriptions) {
        const isExpired = sub.endDate < now;
        const memberName = sub.member?.user
          ? `${sub.member.user.firstName} ${sub.member.user.lastName}`.trim()
          : 'Member';
        const planName = sub.plan?.name || 'Membership';
        const memberUserId = sub.member?.userId;
        notifications.push({
          id: `sub-${sub.id}`,
          type: 'EXPIRY',
          title: isExpired ? 'Membership Expired' : 'Membership Expiring Soon',
          message: `${memberName}'s ${planName} plan ${isExpired ? 'expired on' : 'will expire on'} ${sub.endDate.toLocaleDateString()}.`,
          date: sub.endDate,
          link: memberUserId ? `/admin/members/${memberUserId}/plan` : '/admin/members',
          read: false,
        });
      }

      if (roleHasPermission(userRole, ['ADMIN'])) {
        const currentMonth = now.getUTCMonth();
        const currentDay = now.getUTCDate();

        for (const member of membersWithBirthdays) {
          if (!member.dob) continue;
          if (member.dob.getUTCMonth() === currentMonth && member.dob.getUTCDate() === currentDay) {
            const memberName = member.user
              ? `${member.user.firstName} ${member.user.lastName}`.trim()
              : 'Member';
            notifications.push({
              id: `bday-${member.id}`,
              type: 'SYSTEM',
              title: 'Member Birthday Today',
              message: `It's ${memberName}'s birthday today.`,
              date: now,
              link: `/admin/members?viewMember=${member.userId}`,
              read: false,
            });
          }
        }
      }

      for (const announcement of recentAnnouncements) {
        notifications.push({
          id: `ann-${announcement.id}`,
          type: 'ANNOUNCEMENT',
          title: announcement.title,
          message: announcement.message,
          date: announcement.createdAt,
          link: '/admin/announcements',
          read: false,
        });
      }
    } else if (userRole === 'MEMBER') {
      const [memberProfile, recentAnnouncements] = await this.repo.fetchMemberNotificationsContext(
        userId,
        todayStart,
        branchId
      );

      if (memberProfile) {
        const [myPendingInvoices, myPendingSubs, myExpiringSubscriptions] =
          await this.repo.fetchMemberNotificationsAlerts(memberProfile.id, threeDaysFromNow);

        const seenMySubIds = new Set<string>();

        for (const invoice of myPendingInvoices) {
          if ((invoice as any).subscription && (invoice as any).subscription.paymentStatus !== 'PENDING') {
            continue;
          }
          if (invoice.subscriptionId) seenMySubIds.add(invoice.subscriptionId);
          notifications.push({
            id: `inv-${invoice.id}`,
            type: 'PAYMENT',
            title: 'Pending Payment',
            message: `You have a pending invoice of ₹${invoice.totalAmount}. Please complete your payment.`,
            date: invoice.createdAt,
            link: '/member/subscriptions',
            read: false,
          });
        }

        for (const sub of myPendingSubs) {
          if (seenMySubIds.has(sub.id)) continue;
          const amount = sub.balanceAmount > 0 ? sub.balanceAmount : sub.plan?.price || 0;
          notifications.push({
            id: `sub-pay-${sub.id}`,
            type: 'PAYMENT',
            title: 'Pending Plan Payment',
            message: `You have a pending payment of ₹${amount} for your ${sub.plan?.name || 'membership'} plan.`,
            date: sub.createdAt,
            link: '/member/subscriptions',
            read: false,
          });
        }

        for (const sub of myExpiringSubscriptions) {
          const isExpired = sub.endDate < now;
          notifications.push({
            id: `sub-${sub.id}`,
            type: 'EXPIRY',
            title: isExpired ? 'Membership Expired' : 'Membership Expiring Soon',
            message: `Your ${sub.plan?.name || 'membership'} plan ${isExpired ? 'expired on' : 'will expire on'} ${sub.endDate.toLocaleDateString()}. Please renew it to continue accessing the gym.`,
            date: sub.endDate,
            link: '/member/subscriptions',
            read: false,
          });
        }
      }

      for (const announcement of recentAnnouncements) {
        notifications.push({
          id: `ann-${announcement.id}`,
          type: 'ANNOUNCEMENT',
          title: announcement.title,
          message: announcement.message,
          date: announcement.createdAt,
          link: '/member/dashboard',
          read: false,
        });
      }
    } else {
      const recentAnnouncements = await this.repo.fetchTodayAnnouncements(todayStart, branchId);
      for (const announcement of recentAnnouncements) {
        notifications.push({
          id: `ann-${announcement.id}`,
          type: 'ANNOUNCEMENT',
          title: announcement.title,
          message: announcement.message,
          date: announcement.createdAt,
          link: '/admin/announcements',
          read: false,
        });
      }
    }

    notifications.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
    return notifications;
  }

  async getOperationalAnalytics(branchId?: string | null) {
    const cacheKey = scopedCacheKey(CACHE_KEYS.OPERATIONAL_ANALYTICS, branchId);
    const cached = await memoryCache.getDistributed<any>(cacheKey, 60);
    if (cached) return cached;

    if (typeof this.repo.fetchOperationalAnalyticsInputs !== 'function') {
      return null;
    }

    const now = new Date();
    const last24h = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const last30Days = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const prev30DaysStart = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000);

    const [activeAdminSessions, membersLast30Days, membersPrev30Days, allSubs, recentAttendances] =
      await this.repo.fetchOperationalAnalyticsInputs({
        branchId,
        now,
        last24h,
        last30Days,
        prev30DaysStart,
      });

    const dailyActiveAdminSessions = new Set(activeAdminSessions.map((s) => s.userId)).size;

    const growthPercent =
      membersPrev30Days > 0
        ? Math.round(((membersLast30Days - membersPrev30Days) / membersPrev30Days) * 1000) / 10
        : membersLast30Days > 0
        ? 100
        : 0;

    // Derive renewal & expiration rates across closed/active subscriptions per member
    const subsByMember = new Map<string, number>();
    let activeCount = 0;
    let expiredCount = 0;
    for (const sub of allSubs) {
      subsByMember.set(sub.memberId, (subsByMember.get(sub.memberId) ?? 0) + 1);
      if (sub.status === 'ACTIVE' && sub.endDate >= now) {
        activeCount += 1;
      } else if (sub.status === 'EXPIRED' || sub.endDate < now) {
        expiredCount += 1;
      }
    }
    const membersWithSubs = subsByMember.size;
    let renewedMembers = 0;
    for (const count of subsByMember.values()) {
      if (count > 1) renewedMembers += 1;
    }
    const renewalRatePercent =
      membersWithSubs > 0 ? Math.round((renewedMembers / membersWithSubs) * 1000) / 10 : 0;
    const totalOutcomeSubs = activeCount + expiredCount;
    const expirationRatePercent =
      totalOutcomeSubs > 0 ? Math.round((expiredCount / totalOutcomeSubs) * 1000) / 10 : 0;

    // Hourly attendance histogram (last 30d) for peak studio hours
    const hourCounts = new Array<number>(24).fill(0);
    for (const entry of recentAttendances) {
      const hr = new Date(entry.checkIn).getHours();
      if (hr >= 0 && hr < 24) hourCounts[hr] += 1;
    }
    const peakUsageHours = hourCounts
      .map((checkIns, hour) => ({
        hour: `${String(hour).padStart(2, '0')}:00`,
        checkIns,
      }))
      .filter((bucket) => bucket.checkIns > 0)
      .sort((a, b) => b.checkIns - a.checkIns)
      .slice(0, 4);

    const analyticsPayload = {
      dailyActiveAdminSessions,
      memberGrowthVelocity: {
        last30Days: membersLast30Days,
        prev30Days: membersPrev30Days,
        growthPercent,
        avgPerWeek: Math.round((membersLast30Days / 4.28) * 10) / 10,
      },
      renewalExpirationTrends: {
        activeSubscriptions: activeCount,
        expiredSubscriptions: expiredCount,
        renewalRatePercent,
        expirationRatePercent,
      },
      peakUsageHours,
    };

    memoryCache.set(cacheKey, analyticsPayload, 60);
    return analyticsPayload;
  }

  async getMonthlyProfitLoss(monthParam?: string | null, branchId?: string | null) {
    const window = buildSixMonthWindow(monthParam);
    const cacheKey = `${scopedCacheKey(CACHE_KEYS.REPORTS_OVERVIEW, branchId)}:pnl:${window.selectedMonth}`;
    const canUseCache = this.repo === analyticsRepository;
    if (canUseCache) {
      const cached = await memoryCache.getDistributed<any>(cacheKey, 60);
      if (cached) return cached;
    }

    const [
      payments,
      subscriptions,
      ptAssignments,
      posSales,
      expenses,
      trainers,
      completedPtSessions,
      trainerPayouts,
    ] = await this.repo.fetchProfitLossInputs({
      branchId,
      windowStart: window.windowStart,
      windowEnd: window.windowEnd,
    });

    const report = computeMonthlyProfitLossReport({
      selectedMonth: window.selectedMonth,
      previousMonth: window.previousMonth,
      buckets: window.buckets,
      payments,
      subscriptions,
      ptAssignments,
      posSales,
      expenses,
      trainers,
      completedPtSessions,
      trainerPayouts,
    });
    if (canUseCache) {
      memoryCache.set(cacheKey, report, 60);
    }
    return report;
  }
}

export const analyticsService = new AnalyticsService();
