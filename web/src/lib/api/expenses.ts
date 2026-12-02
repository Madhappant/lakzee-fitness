import { apiRequest } from "./config";
import type { ApiResponse, ExpenseRecord } from "./types";

export const EXPENSE_CATEGORIES = [
  "Rent",
  "Electricity & Water",
  "Equipment Maintenance",
  "Marketing",
  "Cleaning & Supplies",
  "Software & Internet",
  "Other",
] as const;

export interface ExpenseData {
  title: string;
  category: string;
  amount?: number;
  amountInPaise?: number;
  date?: string;
  expenseDate?: string;
  paymentMethod?: string;
  isRecurring?: boolean;
  notes?: string;
}

export const fetchExpenses = (
  monthOrLegacy?: number | string,
  yearOrCategory?: number | string,
  category?: string
) => {
  const params = new URLSearchParams();
  if (typeof monthOrLegacy === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(monthOrLegacy)) {
    params.set("month", monthOrLegacy);
    if (typeof yearOrCategory === "string" && yearOrCategory && yearOrCategory !== "ALL") {
      params.set("category", yearOrCategory);
    } else if (category && category !== "ALL") {
      params.set("category", category);
    }
  } else {
    if (monthOrLegacy && yearOrCategory) {
      params.set("month", String(monthOrLegacy));
      params.set("year", String(yearOrCategory));
    }
    if (category && category !== "ALL") {
      params.set("category", category);
    }
  }
  const qs = params.toString();
  return apiRequest<ApiResponse<ExpenseRecord[]>>(
    `/expenses${qs ? `?${qs}` : ""}`,
    {},
    "Failed to fetch expenses"
  );
};

export const createExpense = (data: ExpenseData) =>
  apiRequest<ApiResponse<ExpenseRecord>>(
    "/expenses",
    { method: "POST", body: data },
    "Failed to create expense"
  );

export const updateExpense = (id: string, data: Partial<ExpenseData>) =>
  apiRequest<ApiResponse<ExpenseRecord>>(
    `/expenses/${id}`,
    { method: "PUT", body: data },
    "Failed to update expense"
  );

export const deleteExpense = (id: string) =>
  apiRequest<ApiResponse<null>>(
    `/expenses/${id}`,
    { method: "DELETE" },
    "Failed to delete expense"
  );

export const expenseService = {
  list: fetchExpenses,
  create: createExpense,
  update: updateExpense,
  delete: deleteExpense,
};
