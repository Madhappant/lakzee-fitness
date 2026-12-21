"use client";

import { useMemo, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  Calendar,
  Edit2,
  IndianRupee,
  Loader2,
  Plus,
  Receipt,
  Repeat,
  Tag,
  Trash2,
} from "lucide-react";
import { ExpenseItem, ExpenseModal } from "@/components/expenses/ExpenseModal";
import {
  deleteExpense,
  EXPENSE_CATEGORIES,
  fetchExpenses,
} from "@/lib/api/expenses";
import { formatInrFromPaise, getCurrentMonthKey } from "@/lib/api/trainers";
import { useBranchScope } from "@/lib/branch-context";
import { readStoredAuthRole } from "@/lib/auth-routing";
import { SEMANTIC_STYLES } from "@/lib/semantic-colors";

export default function ExpensesPage() {
  const queryClient = useQueryClient();
  const { activeBranchId } = useBranchScope();
  const actorRole = readStoredAuthRole();
  const canDelete = actorRole === "SUPER_ADMIN" || actorRole === "BRANCH_ADMIN" || actorRole === "ADMIN";
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<ExpenseItem | null>(null);

  const [selectedMonth, setSelectedMonth] = useState(() => getCurrentMonthKey());
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");

  const { data, isLoading } = useQuery({
    queryKey: ["expenses", activeBranchId, selectedMonth, selectedCategory],
    queryFn: () => fetchExpenses(selectedMonth, selectedCategory),
    placeholderData: keepPreviousData,
  });

  const expenses: ExpenseItem[] = useMemo(() => data?.data || [], [data]);

  const deleteMut = useMutation({
    mutationFn: deleteExpense,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["expenses"] });
      queryClient.invalidateQueries({ queryKey: ["reports-pnl"] });
      queryClient.invalidateQueries({ queryKey: ["reports"] });
    },
  });

  const handleDelete = (id: string) => {
    if (window.confirm("Are you sure you want to delete this expense?")) {
      deleteMut.mutate(id);
    }
  };

  const handleEdit = (expense: ExpenseItem) => {
    setEditingExpense(expense);
    setIsModalOpen(true);
  };

  const openNewModal = () => {
    setEditingExpense(null);
    setIsModalOpen(true);
  };

  const kpiStats = useMemo(() => {
    let totalInPaise = 0;
    let recurringCount = 0;
    let recurringInPaise = 0;
    const categoryTotals = new Map<string, number>();

    for (const exp of expenses) {
      const paise =
        typeof exp.amountInPaise === "number"
          ? Math.trunc(exp.amountInPaise)
          : Math.round(Number(exp.amount || 0) * 100);
      totalInPaise += paise;
      if (exp.isRecurring) {
        recurringCount += 1;
        recurringInPaise += paise;
      }
      categoryTotals.set(
        exp.category,
        (categoryTotals.get(exp.category) ?? 0) + paise
      );
    }

    let topCategory = "None";
    let topCategoryInPaise = 0;
    for (const [cat, amt] of categoryTotals.entries()) {
      if (amt > topCategoryInPaise) {
        topCategory = cat;
        topCategoryInPaise = amt;
      }
    }

    return {
      totalInPaise,
      recurringCount,
      recurringInPaise,
      topCategory,
      topCategoryInPaise,
    };
  }, [expenses]);

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-12">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold font-display mb-1">Expenses</h1>
          <p className="text-muted-foreground text-sm">
            Track recurring overhead, utilities, maintenance, and branch operational costs.
          </p>
        </div>
        <button
          type="button"
          onClick={openNewModal}
          className="flex items-center gap-2 min-h-[44px] bg-[#DBA12C] text-[#0A0A0C] font-bold px-5 py-2.5 rounded-xl hover:bg-[#F2C14E] active:scale-[0.98] transition-surface gold-glow-sm focus-gold touch-target"
        >
          <Plus className="w-5 h-5" />
          Add Expense
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div
          className={`apple-glass rounded-2xl p-5 flex items-center gap-4 ${SEMANTIC_STYLES.danger.cardBorder}`}
        >
          <div
            className={`w-12 h-12 rounded-2xl border flex items-center justify-center shrink-0 ${SEMANTIC_STYLES.danger.iconBox}`}
          >
            <IndianRupee className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">
              Total Monthly Expenses
            </p>
            <h3 className={`text-2xl font-bold font-mono-metric ${SEMANTIC_STYLES.danger.text}`}>
              {formatInrFromPaise(kpiStats.totalInPaise)}
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              {expenses.length} item{expenses.length === 1 ? "" : "s"} in {selectedMonth}
            </p>
          </div>
        </div>

        <div className="apple-glass rounded-2xl p-5 flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-[#DBA12C]/15 border border-[#DBA12C]/30 flex items-center justify-center shrink-0">
            <Tag className="w-6 h-6 text-[#DBA12C]" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">
              Top Expense Category
            </p>
            <h3 className="text-xl font-bold truncate">{kpiStats.topCategory}</h3>
            <p className="text-xs font-mono-metric text-muted-foreground mt-0.5">
              {kpiStats.topCategoryInPaise > 0
                ? formatInrFromPaise(kpiStats.topCategoryInPaise)
                : "No spend logged"}
            </p>
          </div>
        </div>

        <div className="apple-glass rounded-2xl p-5 flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-foreground/[0.06] border border-border flex items-center justify-center shrink-0">
            <Repeat className="w-6 h-6 text-[#F2C14E]" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1">
              Recurring Expenses
            </p>
            <h3 className="text-2xl font-bold font-mono-metric">
              {kpiStats.recurringCount}
            </h3>
            <p className="text-xs font-mono-metric text-muted-foreground mt-0.5">
              {formatInrFromPaise(kpiStats.recurringInPaise)} monthly base
            </p>
          </div>
        </div>
      </div>

      {/* Filters Row: Month Selector + Category Pills */}
      <div className="apple-glass rounded-2xl p-4 sm:p-5 flex flex-col lg:flex-row gap-4 lg:items-center justify-between">
        <div className="flex items-center gap-3 shrink-0">
          <Calendar className="w-5 h-5 text-[#DBA12C]" aria-hidden="true" />
          <label htmlFor="expenses-month-input" className="text-sm font-medium text-muted-foreground">
            Month:
          </label>
          <input
            id="expenses-month-input"
            type="month"
            aria-label="Filter expenses by month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="bg-background border border-border rounded-xl px-3.5 py-2 text-sm font-mono-metric focus-gold"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(["ALL", ...EXPENSE_CATEGORIES] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold border transition-surface focus-gold ${
                selectedCategory === cat
                  ? "bg-[#DBA12C]/20 border-[#DBA12C]/60 text-[color:var(--brand-accent-text)]"
                  : "border-border bg-foreground/[0.03] text-muted-foreground hover:text-foreground"
              }`}
            >
              {cat === "ALL" ? "All Categories" : cat}
            </button>
          ))}
        </div>
      </div>

      {/* Records Table */}
      <div className="bg-card border border-border rounded-2xl overflow-hidden shadow-lg">
        <div className="p-5 sm:p-6 border-b border-border flex items-center justify-between">
          <h2 className="text-lg font-bold font-display flex items-center gap-2">
            <Receipt className="w-5 h-5 text-[#DBA12C]" />
            Expense Records
          </h2>
        </div>

        {deleteMut.isError && (
          <div
            role="alert"
            className="m-4 p-3 rounded-xl bg-[#EF4444]/[0.14] border border-[#EF4444]/30 text-sm text-[#EF4444]"
          >
            {(deleteMut.error as Error)?.message || "Failed to delete expense"}
          </div>
        )}

        {isLoading ? (
          <div className="px-6 py-10 text-center text-muted-foreground">
            <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2" />
            Loading expenses...
          </div>
        ) : expenses.length === 0 ? (
          <div className="px-6 py-12 text-center text-muted-foreground">
            <Receipt className="w-12 h-12 mx-auto mb-4 opacity-20" aria-hidden="true" />
            <p className="text-base sm:text-lg font-medium">
              No expenses recorded for {selectedMonth}
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Stacked Cards (< md) */}
            <div className="md:hidden divide-y divide-border">
              {expenses.map((exp) => {
                const paise =
                  typeof exp.amountInPaise === "number"
                    ? Math.trunc(exp.amountInPaise)
                    : Math.round(Number(exp.amount || 0) * 100);

                return (
                  <div key={exp.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-sm text-foreground break-words">
                            {exp.title}
                          </span>
                          {exp.isRecurring && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#DBA12C]/15 border border-[#DBA12C]/35 text-[color:var(--brand-accent-text)]">
                              <Repeat className="w-3 h-3" aria-hidden="true" />
                              Recurring
                            </span>
                          )}
                        </div>
                        <p className="font-mono-metric text-xs text-muted-foreground mt-1">
                          {new Date(exp.date).toLocaleDateString()} · {exp.paymentMethod.replace("_", " ")}
                        </p>
                      </div>
                      <span className={`font-bold font-mono-metric text-base shrink-0 ${SEMANTIC_STYLES.danger.text}`}>
                        {formatInrFromPaise(paise)}
                      </span>
                    </div>

                    {exp.notes && (
                      <p className="text-xs text-muted-foreground">{exp.notes}</p>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-secondary text-secondary-foreground border border-border">
                        {exp.category}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleEdit(exp)}
                          className="touch-target text-muted-foreground hover:text-[#DBA12C] hover:bg-[#DBA12C]/10 rounded-lg transition-colors focus-gold"
                          title="Edit"
                          aria-label={`Edit expense ${exp.title}`}
                        >
                          <Edit2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => handleDelete(exp.id)}
                            disabled={deleteMut.isPending}
                            className="touch-target text-muted-foreground hover:text-[color:var(--sem-danger-text)] hover:bg-[#EF4444]/10 rounded-lg transition-colors focus-gold disabled:opacity-50"
                            title="Delete"
                            aria-label={`Delete expense ${exp.title}`}
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table (>= md) */}
            <div className="hidden md:block overflow-x-auto custom-scrollbar">
              <table className="w-full text-left text-sm">
                <thead className="bg-muted/50 border-b border-border text-muted-foreground text-xs uppercase">
                  <tr>
                    <th className="px-6 py-4 font-semibold">Date</th>
                    <th className="px-6 py-4 font-semibold">Title</th>
                    <th className="px-6 py-4 font-semibold">Category</th>
                    <th className="px-6 py-4 font-semibold">Amount</th>
                    <th className="px-6 py-4 font-semibold">Payment Method</th>
                    <th className="px-6 py-4 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {expenses.map((exp) => {
                    const paise =
                      typeof exp.amountInPaise === "number"
                        ? Math.trunc(exp.amountInPaise)
                        : Math.round(Number(exp.amount || 0) * 100);

                    return (
                      <motion.tr
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        key={exp.id}
                        className="hover:bg-muted/30 transition-colors"
                      >
                        <td className="px-6 py-4 whitespace-nowrap text-muted-foreground font-mono-metric text-xs">
                          {new Date(exp.date).toLocaleDateString()}
                        </td>
                        <td className="px-6 py-4 font-medium text-foreground">
                          <div className="flex flex-wrap items-center gap-2">
                            <span>{exp.title}</span>
                            {exp.isRecurring && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#DBA12C]/15 border border-[#DBA12C]/35 text-[color:var(--brand-accent-text)]">
                                <Repeat className="w-3 h-3" />
                                Recurring
                              </span>
                            )}
                          </div>
                          {exp.notes && (
                            <p className="text-xs text-muted-foreground font-normal mt-1">
                              {exp.notes}
                            </p>
                          )}
                        </td>
                        <td className="px-6 py-4">
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-secondary text-secondary-foreground border border-border">
                            {exp.category}
                          </span>
                        </td>
                        <td
                          className={`px-6 py-4 font-bold font-mono-metric ${SEMANTIC_STYLES.danger.text}`}
                        >
                          {formatInrFromPaise(paise)}
                        </td>
                        <td className="px-6 py-4 text-muted-foreground text-xs">
                          {exp.paymentMethod.replace("_", " ")}
                        </td>
                        <td className="px-6 py-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => handleEdit(exp)}
                              className="touch-target text-muted-foreground hover:text-[#DBA12C] hover:bg-[#DBA12C]/10 rounded-lg transition-colors focus-gold"
                              title="Edit"
                              aria-label={`Edit expense ${exp.title}`}
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            {canDelete && (
                              <button
                                type="button"
                                onClick={() => handleDelete(exp.id)}
                                disabled={deleteMut.isPending}
                                className="touch-target text-muted-foreground hover:text-[color:var(--sem-danger-text)] hover:bg-[#EF4444]/10 rounded-lg transition-colors focus-gold disabled:opacity-50"
                                title="Delete"
                                aria-label={`Delete expense ${exp.title}`}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </motion.tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      <ExpenseModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        expense={editingExpense}
      />
    </div>
  );
}
