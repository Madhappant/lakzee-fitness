"use client";

import { useMemo, useState } from "react";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowDownRight,
  ArrowUpRight,
  Calendar,
  Loader2,
  PieChart as PieChartIcon,
  TrendingDown,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { fetchProfitLossReport } from "@/lib/api/reports";
import { formatInrFromPaise, getCurrentMonthKey } from "@/lib/api/trainers";
import type { ProfitLossReport } from "@/lib/api/types";
import { useBranchScope } from "@/lib/branch-context";
import { SEMANTIC_STYLES } from "@/lib/semantic-colors";

const DONUT_COLORS = [
  "#EF4444",
  "#DBA12C",
  "#F2C14E",
  "#FACC15",
  "#22C55E",
  "#64748B",
  "#94A3B8",
];

const GLASS_TOOLTIP_STYLE = {
  backgroundColor: "var(--popover)",
  backdropFilter: "blur(16px)",
  borderColor: "var(--border)",
  borderRadius: "14px",
  color: "var(--popover-foreground)",
};

function formatSignedInrFromPaise(paise: number): string {
  const safe = Math.trunc(Number(paise || 0));
  if (safe < 0) {
    return `-${formatInrFromPaise(Math.abs(safe))}`;
  }
  if (safe > 0) {
    return `+${formatInrFromPaise(safe)}`;
  }
  return formatInrFromPaise(0);
}

function buildFallbackPnl(month: string): ProfitLossReport {
  return {
    month,
    previousMonth: month,
    incoming: {
      membershipRevenueInPaise: 0,
      ptRevenueInPaise: 0,
      posSalesInPaise: 0,
      totalIncomingInPaise: 0,
    },
    outgoing: {
      operatingExpensesInPaise: 0,
      trainerPayoutsInPaise: 0,
      posCogsInPaise: 0,
      totalOutgoingInPaise: 0,
    },
    netProfitInPaise: 0,
    profitMarginPercent: 0,
    comparison: {
      previousTotalIncomingInPaise: 0,
      previousTotalOutgoingInPaise: 0,
      previousNetProfitInPaise: 0,
      netProfitDeltaInPaise: 0,
      netProfitDeltaPercent: null,
    },
    expenseBreakdown: [],
    trend: [],
  };
}

export function ProfitLossSection() {
  const { activeBranchId } = useBranchScope();
  const [selectedMonth, setSelectedMonth] = useState(() => getCurrentMonthKey());

  const pnlQuery = useQuery({
    queryKey: ["reports-pnl", activeBranchId, selectedMonth],
    queryFn: () => fetchProfitLossReport(selectedMonth),
    placeholderData: keepPreviousData,
  });

  const pnl = useMemo<ProfitLossReport>(() => {
    const raw = pnlQuery.data?.data as Partial<ProfitLossReport> | undefined;
    if (raw && raw.incoming && raw.outgoing) {
      return {
        ...buildFallbackPnl(selectedMonth),
        ...raw,
        expenseBreakdown: Array.isArray(raw.expenseBreakdown) ? raw.expenseBreakdown : [],
        trend: Array.isArray(raw.trend) ? raw.trend : [],
      };
    }
    return buildFallbackPnl(selectedMonth);
  }, [pnlQuery.data, selectedMonth]);

  const trendChartData = useMemo(
    () =>
      pnl.trend.map((b) => ({
        label: b.label,
        revenue: Math.round(b.incoming.totalIncomingInPaise / 100),
        costs: Math.round(b.outgoing.totalOutgoingInPaise / 100),
        netProfit: Math.round(b.netProfitInPaise / 100),
      })),
    [pnl.trend]
  );

  const donutData = useMemo(
    () =>
      pnl.expenseBreakdown.map((item) => ({
        name: item.category,
        value: Math.round(item.amountInPaise / 100),
        amountInPaise: item.amountInPaise,
        percentOfTotal: item.percentOfTotal,
      })),
    [pnl.expenseBreakdown]
  );

  const isProfitable = pnl.netProfitInPaise >= 0;
  const netTone = isProfitable ? SEMANTIC_STYLES.success : SEMANTIC_STYLES.danger;
  const isMomUp = pnl.comparison.netProfitDeltaInPaise >= 0;

  return (
    <section aria-labelledby="pnl-heading" className="space-y-6">
      {/* P&L Header & Month Picker */}
      <div className="apple-glass rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="text-[11px] font-bold uppercase tracking-widest text-[#DBA12C]">
            Financial Statement
          </span>
          <h2 id="pnl-heading" className="text-xl sm:text-2xl font-bold font-display mt-0.5">
            Monthly Profit &amp; Loss (P&amp;L)
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Real-time aggregation across Memberships, PT Packages, Store POS, Operating Expenses, and Trainer Payroll.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <Calendar className="w-4 h-4 text-[#DBA12C]" aria-hidden="true" />
          <label htmlFor="pnl-month-picker" className="text-xs font-medium text-muted-foreground">
            Month
          </label>
          <input
            id="pnl-month-picker"
            type="month"
            aria-label="Select Profit and Loss month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="rounded-xl border border-border bg-background px-3 py-2 text-sm font-mono-metric outline-none focus-gold"
          />
        </div>
      </div>

      {pnlQuery.isLoading ? (
        <div className="apple-glass rounded-2xl p-10 flex items-center justify-center">
          <Loader2 className="w-7 h-7 animate-spin text-[#DBA12C]" />
        </div>
      ) : (
        <>
          {/* 3-Card P&L Summary Bento */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {/* 1. Total Incoming Revenue */}
            <div
              data-testid="pnl-incoming-card"
              className={`apple-glass rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-4 ${SEMANTIC_STYLES.success.cardBorder}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Total Incoming Revenue
                  </h3>
                  <p className={`text-3xl font-bold font-mono-metric mt-2 ${SEMANTIC_STYLES.success.text}`}>
                    {formatInrFromPaise(pnl.incoming.totalIncomingInPaise)}
                  </p>
                </div>
                <div className={`p-2.5 rounded-xl border ${SEMANTIC_STYLES.success.iconBox}`}>
                  <TrendingUp className="w-5 h-5" aria-hidden="true" />
                </div>
              </div>

              <div className="space-y-1.5 border-t border-border/60 pt-3 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Memberships</span>
                  <span className="font-mono-metric font-semibold text-foreground">
                    {formatInrFromPaise(pnl.incoming.membershipRevenueInPaise)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Personal Training (PT)</span>
                  <span className="font-mono-metric font-semibold text-foreground">
                    {formatInrFromPaise(pnl.incoming.ptRevenueInPaise)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Store / POS Sales</span>
                  <span className="font-mono-metric font-semibold text-foreground">
                    {formatInrFromPaise(pnl.incoming.posSalesInPaise)}
                  </span>
                </div>
              </div>
            </div>

            {/* 2. Total Outgoing Costs */}
            <div
              data-testid="pnl-outgoing-card"
              className={`apple-glass rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-4 ${SEMANTIC_STYLES.danger.cardBorder}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Total Expenses &amp; Payouts
                  </h3>
                  <p className={`text-3xl font-bold font-mono-metric mt-2 ${SEMANTIC_STYLES.danger.text}`}>
                    {formatInrFromPaise(pnl.outgoing.totalOutgoingInPaise)}
                  </p>
                </div>
                <div className={`p-2.5 rounded-xl border ${SEMANTIC_STYLES.danger.iconBox}`}>
                  <TrendingDown className="w-5 h-5" aria-hidden="true" />
                </div>
              </div>

              <div className="space-y-1.5 border-t border-border/60 pt-3 text-xs">
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Operating Expenses</span>
                  <span className="font-mono-metric font-semibold text-foreground">
                    {formatInrFromPaise(pnl.outgoing.operatingExpensesInPaise)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">Trainer Payouts</span>
                  <span className="font-mono-metric font-semibold text-foreground">
                    {formatInrFromPaise(pnl.outgoing.trainerPayoutsInPaise)}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-muted-foreground">POS Cost of Goods (COGS)</span>
                  <span className="font-mono-metric font-semibold text-foreground">
                    {formatInrFromPaise(pnl.outgoing.posCogsInPaise)}
                  </span>
                </div>
              </div>
            </div>

            {/* 3. Net Monthly Profit */}
            <div
              data-testid="pnl-net-profit-card"
              className={`apple-glass-elevated rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-4 ${netTone.cardBorder}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Net Monthly Profit
                  </h3>
                  <p className={`text-3xl font-bold font-mono-metric mt-2 ${netTone.text}`}>
                    {formatSignedInrFromPaise(pnl.netProfitInPaise)}
                  </p>
                </div>
                <div className={`p-2.5 rounded-xl border ${netTone.iconBox}`}>
                  <Wallet className="w-5 h-5" aria-hidden="true" />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
                <span
                  className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-mono-metric font-bold border ${netTone.badge}`}
                >
                  {pnl.profitMarginPercent}% Margin
                </span>

                <span
                  className={`inline-flex items-center gap-1 text-xs font-mono-metric font-semibold ${
                    isMomUp ? "text-[#22C55E]" : "text-[#EF4444]"
                  }`}
                >
                  {isMomUp ? (
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <ArrowDownRight className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  vs {pnl.previousMonth}: {formatSignedInrFromPaise(pnl.comparison.netProfitDeltaInPaise)}
                </span>
              </div>
            </div>
          </div>

          {/* Charts Row: 6-Month P&L Trajectory + Expense Category Breakdown Donut */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* 6-Month Revenue vs Expense vs Net Profit Chart */}
            <div className="apple-glass rounded-2xl p-5 sm:p-6 min-h-[340px] flex flex-col">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div>
                  <h3 className="text-lg font-bold font-display">
                    6-Month Revenue vs. Expense vs. Net Profit
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Rolling cash-flow &amp; profit trajectory ending {pnl.month}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#22C55E]" />
                    Revenue
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#EF4444]" />
                    Costs
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#DBA12C]" />
                    Net Profit
                  </span>
                </div>
              </div>

              <div className="flex-1 w-full min-h-[240px]">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={trendChartData}
                    margin={{ top: 10, right: 8, left: 0, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                    <XAxis
                      dataKey="label"
                      stroke="var(--muted-foreground)"
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      width={54}
                      stroke="var(--muted-foreground)"
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={(val: number) =>
                        Math.abs(val) >= 1000 ? `₹${Math.round(val / 1000)}k` : `₹${val}`
                      }
                    />
                    <Tooltip
                      contentStyle={GLASS_TOOLTIP_STYLE}
                      formatter={(val, name) => [
                        `₹${Number(val ?? 0).toLocaleString("en-IN")}`,
                        name === "revenue"
                          ? "Incoming Revenue"
                          : name === "costs"
                          ? "Outgoing Costs"
                          : "Net Profit",
                      ]}
                    />
                    <Bar dataKey="revenue" fill="#22C55E" radius={[4, 4, 0, 0]} maxBarSize={24} />
                    <Bar dataKey="costs" fill="#EF4444" radius={[4, 4, 0, 0]} maxBarSize={24} />
                    <Line
                      type="monotone"
                      dataKey="netProfit"
                      stroke="#DBA12C"
                      strokeWidth={2.5}
                      dot={{ r: 3.5, fill: "#DBA12C" }}
                    />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Expense Category Breakdown Donut Chart (Strictly External HTML Legend) */}
            <div className="apple-glass rounded-2xl p-5 sm:p-6 min-h-[340px] flex flex-col">
              <div className="mb-4">
                <h3 className="text-lg font-bold font-display">
                  Expense Category Breakdown
                </h3>
                <p className="text-xs text-muted-foreground">
                  Operating expense distribution for {pnl.month}
                </p>
              </div>

              {donutData.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center text-muted-foreground py-8">
                  <PieChartIcon className="w-10 h-10 mb-2 opacity-25" aria-hidden="true" />
                  <p className="text-sm font-medium text-foreground">
                    No operating expenses recorded in {pnl.month}
                  </p>
                  <p className="text-xs mt-1">
                    Log expenses under Operations → Expenses to inspect category split.
                  </p>
                </div>
              ) : (
                <div className="flex-1 flex flex-col sm:flex-row items-center gap-4 min-h-0">
                  <div className="w-full sm:w-1/2 h-[215px] shrink-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={donutData}
                          cx="50%"
                          cy="50%"
                          innerRadius={56}
                          outerRadius={82}
                          paddingAngle={4}
                          dataKey="value"
                          stroke="none"
                        >
                          {donutData.map((_, idx) => (
                            <Cell
                              key={`exp-cell-${idx}`}
                              fill={DONUT_COLORS[idx % DONUT_COLORS.length]}
                            />
                          ))}
                        </Pie>
                        <Tooltip
                          contentStyle={GLASS_TOOLTIP_STYLE}
                          itemStyle={{ color: "#F5F5F7", fontWeight: 600 }}
                          formatter={(val) => [`₹${Number(val ?? 0).toLocaleString("en-IN")}`, "Spend"]}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>

                  {/* External Collision-Free HTML Legend */}
                  <div className="w-full sm:w-1/2 flex flex-col gap-2 max-h-[230px] overflow-y-auto custom-scrollbar pr-1">
                    {donutData.map((item, idx) => (
                      <div
                        key={item.name}
                        className="flex items-center justify-between gap-3 rounded-xl bg-foreground/[0.04] border border-border/60 px-3.5 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-3 h-3 rounded-full shrink-0"
                            style={{
                              backgroundColor: DONUT_COLORS[idx % DONUT_COLORS.length],
                            }}
                          />
                          <span className="text-muted-foreground truncate">{item.name}</span>
                        </div>
                        <span className="font-mono-metric font-bold text-foreground tabular-nums shrink-0">
                          {formatInrFromPaise(item.amountInPaise)} ({item.percentOfTotal}%)
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
