import { apiRequest } from "./config";
import type { ApiResponse, PlanRecord } from "./types";

export interface SavePlanPayload {
  name: string;
  description?: string | null;
  price: number | string;
  durationDays: number | string;
  gstPercentage?: number | string;
  isActive?: boolean;
}

export const fetchPlans = () =>
  apiRequest<ApiResponse<PlanRecord[]>>(
    "/plans",
    { requireAuth: false, includeAuth: false },
    "Failed to fetch plans"
  );

export const fetchAdminPlans = () =>
  apiRequest<ApiResponse<PlanRecord[]>>(
    "/plans/manage",
    {},
    "Failed to fetch all membership plans"
  );

export const createPlan = (planData: SavePlanPayload) =>
  apiRequest<ApiResponse<PlanRecord>>(
    "/plans",
    { method: "POST", body: planData },
    "Failed to create plan"
  );

export const updatePlan = (id: string, data: Partial<SavePlanPayload>) =>
  apiRequest<ApiResponse<PlanRecord>>(
    `/plans/${id}`,
    { method: "PUT", body: data },
    "Failed to update plan"
  );

export const deletePlan = (id: string) =>
  apiRequest<ApiResponse<null>>(
    `/plans/${id}`,
    { method: "DELETE" },
    "Failed to delete plan"
  );

export const planService = {
  list: fetchPlans,
  listAll: fetchAdminPlans,
  create: createPlan,
  update: updatePlan,
  delete: deletePlan,
};
