import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, Loader2, Repeat, Save, X } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  createExpense,
  EXPENSE_CATEGORIES,
  updateExpense,
} from "@/lib/api/expenses";

const PAYMENT_METHODS = ["CASH", "UPI", "BANK_TRANSFER", "CREDIT_CARD"] as const;

export interface ExpenseItem {
  id: string;
  title: string;
  category: string;
  amount: number;
  amountInPaise?: number | null;
  date: string;
  paymentMethod: string;
  isRecurring?: boolean;
  notes?: string;
}

interface ExpenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  expense?: ExpenseItem | null;
}

export function ExpenseModal({
  isOpen,
  onClose,
  expense = null,
}: ExpenseModalProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <ExpenseModalContent
          key={expense ? expense.id : "new"}
          onClose={onClose}
          expense={expense}
        />
      )}
    </AnimatePresence>
  );
}

function ExpenseModalContent({
  onClose,
  expense,
}: {
  onClose: () => void;
  expense: ExpenseItem | null;
}) {
  const queryClient = useQueryClient();
  const initialRupees = expense
    ? (
        (expense.amountInPaise ?? Math.round(Number(expense.amount || 0) * 100)) /
        100
      ).toString()
    : "";

  const availableCategories = Array.from(
    new Set([
      ...EXPENSE_CATEGORIES,
      ...(expense?.category ? [expense.category] : []),
    ])
  );

  const [formData, setFormData] = useState({
    title: expense?.title || "",
    category: expense?.category || "Rent",
    amount: initialRupees,
    date: expense
      ? new Date(expense.date).toISOString().split("T")[0]
      : new Date().toISOString().split("T")[0],
    paymentMethod: expense?.paymentMethod || "UPI",
    isRecurring: Boolean(expense?.isRecurring),
    notes: expense?.notes || "",
  });
  const [error, setError] = useState("");

  const mutation = useMutation({
    mutationFn: () => {
      const amountInPaise = Math.max(0, Math.round(Number(formData.amount || 0) * 100));
      const payload = {
        title: formData.title.trim(),
        category: formData.category,
        amount: amountInPaise / 100,
        amountInPaise,
        expenseDate: new Date(formData.date).toISOString(),
        date: new Date(formData.date).toISOString(),
        paymentMethod: formData.paymentMethod,
        isRecurring: formData.isRecurring,
        notes: formData.notes.trim() || undefined,
      };
      return expense ? updateExpense(expense.id, payload) : createExpense(payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["expenses"] });
      queryClient.invalidateQueries({ queryKey: ["reports-pnl"] });
      queryClient.invalidateQueries({ queryKey: ["reports"] });
      onClose();
    },
    onError: (err: Error) => setError(err.message),
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    mutation.mutate();
  };

  return (
    <>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 bg-background/80 backdrop-blur-sm z-50"
        onClick={onClose}
      />
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="expense-modal-title"
        className="fixed left-[50%] top-[50%] z-50 w-[calc(100%-1.5rem)] sm:w-full max-w-lg translate-x-[-50%] translate-y-[-50%] p-5 sm:p-6 rounded-3xl apple-glass-elevated shadow-2xl max-h-[90dvh] overflow-y-auto overscroll-contain"
      >
        <div className="flex justify-between items-center mb-6">
          <h2 id="expense-modal-title" className="text-xl font-bold font-display">
            {expense ? "Edit Expense" : "Add Expense"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center hover:bg-muted rounded-full transition-colors focus-gold"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-6 p-4 bg-[#EF4444]/[0.14] border border-[#EF4444]/30 rounded-xl text-[#EF4444] text-sm"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="expense-title" className="block text-sm font-medium mb-2">
              Title / Description
            </label>
            <input
              id="expense-title"
              required
              type="text"
              value={formData.title}
              onChange={(e) => setFormData({ ...formData, title: e.target.value })}
              className="w-full bg-background border border-border rounded-xl px-4 py-3 focus-gold transition-surface"
              placeholder="e.g., Floor Lease Rent, Electricity Bill"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="expense-amount" className="block text-sm font-medium mb-2">
                Amount (₹)
              </label>
              <input
                id="expense-amount"
                required
                type="number"
                min="0"
                step="0.01"
                value={formData.amount}
                onChange={(e) => setFormData({ ...formData, amount: e.target.value })}
                className="w-full bg-background border border-border rounded-xl px-4 py-3 font-mono-metric focus-gold transition-surface"
                placeholder="0.00"
              />
            </div>
            <div>
              <label htmlFor="expense-date" className="block text-sm font-medium mb-2">
                Expense Date
              </label>
              <input
                id="expense-date"
                required
                type="date"
                value={formData.date}
                onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                className="w-full bg-background border border-border rounded-xl px-4 py-3 font-mono-metric focus-gold transition-surface"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="expense-category" className="block text-sm font-medium mb-2">
                Category
              </label>
              <div className="relative">
                <select
                  id="expense-category"
                  value={formData.category}
                  onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                  className="w-full bg-background border border-border rounded-xl pl-4 pr-10 py-3 focus-gold transition-surface appearance-none"
                >
                  {availableCategories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-muted-foreground pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
              </div>
            </div>
            <div>
              <label htmlFor="expense-payment-method" className="block text-sm font-medium mb-2">
                Payment Method
              </label>
              <div className="relative">
                <select
                  id="expense-payment-method"
                  value={formData.paymentMethod}
                  onChange={(e) =>
                    setFormData({ ...formData, paymentMethod: e.target.value })
                  }
                  className="w-full bg-background border border-border rounded-xl pl-4 pr-10 py-3 focus-gold transition-surface appearance-none"
                >
                  {PAYMENT_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m.replace("_", " ")}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-muted-foreground pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
              </div>
            </div>
          </div>

          <label className="flex items-center justify-between rounded-xl border border-border bg-foreground/[0.03] px-4 py-3 cursor-pointer">
            <span className="flex items-center gap-2 text-sm font-medium">
              <Repeat className="w-4 h-4 text-[#DBA12C]" />
              Recurring Monthly Expense
            </span>
            <input
              id="expense-recurring"
              type="checkbox"
              checked={formData.isRecurring}
              onChange={(e) =>
                setFormData({ ...formData, isRecurring: e.target.checked })
              }
              className="h-4 w-4 accent-[#DBA12C]"
            />
          </label>

          <div>
            <label htmlFor="expense-notes" className="block text-sm font-medium mb-2">
              Notes (Optional)
            </label>
            <textarea
              id="expense-notes"
              value={formData.notes}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              className="w-full bg-background border border-border rounded-xl px-4 py-3 focus-gold transition-surface resize-none"
              rows={2}
            />
          </div>

          <button
            type="submit"
            disabled={mutation.isPending}
            className="w-full min-h-[48px] flex justify-center items-center gap-2 bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] font-bold py-3 px-4 rounded-xl active:scale-[0.98] transition-surface gold-glow-sm disabled:opacity-50 mt-2 focus-gold touch-target"
          >
            {mutation.isPending ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <Save className="w-5 h-5" />
            )}
            {expense ? "Update Expense" : "Save Expense"}
          </button>
        </form>
      </motion.div>
    </>
  );
}
