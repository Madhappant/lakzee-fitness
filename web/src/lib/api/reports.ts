/* eslint-disable @typescript-eslint/no-explicit-any */
import { apiRequest } from "./config";
import type { ApiResponse, ProfitLossReport } from "./types";

export const fetchReports = () =>
  apiRequest<ApiResponse<any>>("/reports", {}, "Failed to fetch reports");

export const fetchProfitLossReport = (month?: string) => {
  const qs = month ? `?month=${encodeURIComponent(month)}` : "";
  return apiRequest<ApiResponse<ProfitLossReport>>(
    `/reports/profit-loss${qs}`,
    {},
    "Failed to fetch profit & loss analytics"
  );
};

export const reportService = {
  getOverview: fetchReports,
  getProfitLoss: fetchProfitLossReport,
};
