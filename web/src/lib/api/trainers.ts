import { apiRequest } from "./config";
import type {
  ApiResponse,
  AssignPtMemberPayload,
  LogPtSessionPayload,
  MarkTrainerPayoutPaidPayload,
  SaveTrainerPayload,
  TrainerAssignedMemberRecord,
  TrainerCommissionModel,
  TrainerCommissionsResponse,
  TrainerListResponse,
  TrainerRecord,
  TrainerSessionLogRecord,
  TrainerStatus,
} from "./types";

export const TRAINER_COMMISSION_MODELS: ReadonlyArray<{
  value: TrainerCommissionModel;
  label: string;
  shortLabel: string;
}> = [
  {
    value: "PERCENTAGE_OF_PT",
    label: "Percentage of PT Sales (%)",
    shortLabel: "% of PT",
  },
  {
    value: "FLAT_PER_SESSION",
    label: "Flat Rate per Session (₹)",
    shortLabel: "₹ / Session",
  },
  {
    value: "HYBRID",
    label: "Hybrid (% PT + Per-Session ₹)",
    shortLabel: "Hybrid",
  },
];

export const PAYOUT_METHODS = ["UPI", "BANK_TRANSFER", "CASH"] as const;

export function getCurrentMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

export function formatInrFromPaise(paise: number | null | undefined): string {
  const safePaise = Math.trunc(Number(paise || 0));
  const rupees = safePaise / 100;
  const hasDecimals = safePaise % 100 !== 0;
  return `₹${rupees.toLocaleString("en-IN", {
    minimumFractionDigits: hasDecimals ? 2 : 0,
    maximumFractionDigits: hasDecimals ? 2 : 0,
  })}`;
}

export function formatCommissionRuleSummary(trainer: {
  commissionModel: TrainerCommissionModel | string;
  commissionRate: number;
  sessionRateInPaise?: number;
}): string {
  if (trainer.commissionModel === "PERCENTAGE_OF_PT") {
    return `${trainer.commissionRate}% of PT Sales`;
  }
  if (trainer.commissionModel === "FLAT_PER_SESSION") {
    return `${formatInrFromPaise(trainer.commissionRate)} / session`;
  }
  const bonus = trainer.sessionRateInPaise ? ` + ${formatInrFromPaise(trainer.sessionRateInPaise)} / session` : "";
  return `${trainer.commissionRate}% PT${bonus}`;
}

export const fetchTrainers = () =>
  apiRequest<ApiResponse<TrainerListResponse>>(
    "/trainers",
    {},
    "Failed to fetch trainers"
  );

export const createTrainer = (payload: SaveTrainerPayload) =>
  apiRequest<ApiResponse<TrainerRecord>>(
    "/trainers",
    { method: "POST", body: payload },
    "Failed to create trainer"
  );

export const updateTrainer = (trainerId: string, payload: Partial<SaveTrainerPayload>) =>
  apiRequest<ApiResponse<TrainerRecord>>(
    `/trainers/${encodeURIComponent(trainerId)}`,
    { method: "PUT", body: payload },
    "Failed to update trainer"
  );

export const updateTrainerStatus = (trainerId: string, status: TrainerStatus) =>
  apiRequest<ApiResponse<TrainerRecord>>(
    `/trainers/${encodeURIComponent(trainerId)}/status`,
    { method: "PATCH", body: { status } },
    "Failed to update trainer status"
  );

export const assignMemberToTrainer = (trainerId: string, payload: AssignPtMemberPayload) =>
  apiRequest<ApiResponse<TrainerAssignedMemberRecord>>(
    `/trainers/${encodeURIComponent(trainerId)}/assign`,
    { method: "POST", body: payload },
    "Failed to assign member to trainer"
  );

export const fetchTrainerMembers = (trainerId: string) =>
  apiRequest<
    ApiResponse<{
      trainer: { id: string; name: string; status: TrainerStatus };
      assignments: TrainerAssignedMemberRecord[];
    }>
  >(
    `/trainers/${encodeURIComponent(trainerId)}/members`,
    {},
    "Failed to fetch assigned PT members"
  );

export const fetchTrainerSessions = (trainerId: string) =>
  apiRequest<ApiResponse<TrainerSessionLogRecord[]>>(
    `/trainers/${encodeURIComponent(trainerId)}/sessions`,
    {},
    "Failed to fetch trainer PT session history"
  );

export const logPtSession = (payload: LogPtSessionPayload) =>
  apiRequest<
    ApiResponse<{
      session: TrainerSessionLogRecord;
      assignment: TrainerAssignedMemberRecord;
    }>
  >(
    "/pt-sessions",
    { method: "POST", body: payload },
    "Failed to log PT session"
  );

export const fetchTrainerCommissions = (month: string) =>
  apiRequest<ApiResponse<TrainerCommissionsResponse>>(
    `/trainers/commissions?month=${encodeURIComponent(month)}`,
    {},
    "Failed to fetch monthly trainer commissions"
  );

export const markTrainerPayoutPaid = (
  trainerId: string,
  payload: MarkTrainerPayoutPaidPayload
) =>
  apiRequest<ApiResponse<unknown>>(
    `/trainers/${encodeURIComponent(trainerId)}/payouts/mark-paid`,
    { method: "POST", body: payload },
    "Failed to mark trainer payout as paid"
  );
