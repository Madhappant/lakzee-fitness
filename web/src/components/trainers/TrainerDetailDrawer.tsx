"use client";

import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import { motion } from "framer-motion";
import {
  Calendar,
  CheckCircle2,
  ChevronDown,
  Clock,
  IndianRupee,
  Loader2,
  Plus,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  fetchTrainerCommissions,
  fetchTrainerMembers,
  fetchTrainerSessions,
  formatCommissionRuleSummary,
  formatInrFromPaise,
  logPtSession,
  markTrainerPayoutPaid,
  PAYOUT_METHODS,
} from "@/lib/api/trainers";
import type { PayoutMethod, TrainerRecord } from "@/lib/api/types";
import { SEMANTIC_STYLES } from "@/lib/semantic-colors";

const AssignPtMemberModal = dynamic(
  () => import("./AssignPtMemberModal").then((m) => m.AssignPtMemberModal),
  { ssr: false }
);

interface TrainerDetailDrawerProps {
  trainer: TrainerRecord;
  selectedMonth: string;
  onMonthChange: (month: string) => void;
  onClose: () => void;
}

export function TrainerDetailDrawer({
  trainer,
  selectedMonth,
  onMonthChange,
  onClose,
}: TrainerDetailDrawerProps) {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<"MEMBERS" | "SESSIONS" | "COMMISSIONS">("MEMBERS");
  const [isAssignModalOpen, setIsAssignModalOpen] = useState(false);
  const [loggingAssignmentId, setLoggingAssignmentId] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PayoutMethod>("UPI");
  const [payoutNotes, setPayoutNotes] = useState("");

  const { data: membersRes, isLoading: loadingMembers } = useQuery({
    queryKey: ["trainerMembers", trainer.id],
    queryFn: () => fetchTrainerMembers(trainer.id),
  });

  const { data: sessionsRes, isLoading: loadingSessions } = useQuery({
    queryKey: ["trainerSessions", trainer.id],
    queryFn: () => fetchTrainerSessions(trainer.id),
  });

  const { data: commissionsRes, isLoading: loadingCommissions } = useQuery({
    queryKey: ["trainerCommissions", selectedMonth],
    queryFn: () => fetchTrainerCommissions(selectedMonth),
  });

  const assignments = membersRes?.data?.assignments ?? [];
  const sessions = sessionsRes?.data ?? [];

  const trainerCommission = useMemo(() => {
    const entries = commissionsRes?.data?.entries ?? [];
    return entries.find((e) => e.trainerId === trainer.id) ?? null;
  }, [commissionsRes, trainer.id]);

  const logSessionMutation = useMutation({
    mutationFn: (assignmentId: string) => {
      setLoggingAssignmentId(assignmentId);
      return logPtSession({
        assignmentId,
        durationMinutes: 60,
        status: "COMPLETED",
      });
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["trainers"] });
      queryClient.invalidateQueries({ queryKey: ["trainerMembers", trainer.id] });
      queryClient.invalidateQueries({ queryKey: ["trainerSessions", trainer.id] });
      queryClient.invalidateQueries({ queryKey: ["trainerCommissions"] });
      queryClient.invalidateQueries({ queryKey: ["members"] });
      const rem = res?.data?.assignment?.remainingSessions ?? 0;
      toast.success(
        rem === 0
          ? "Final PT session logged! Package marked COMPLETED."
          : `PT session logged (${rem} remaining)`
      );
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to log session");
    },
    onSettled: () => setLoggingAssignmentId(null),
  });

  const markPaidMutation = useMutation({
    mutationFn: () =>
      markTrainerPayoutPaid(trainer.id, {
        month: selectedMonth,
        paymentMethod,
        notes: payoutNotes.trim() || undefined,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["trainerCommissions"] });
      queryClient.invalidateQueries({ queryKey: ["trainers"] });
      queryClient.invalidateQueries({ queryKey: ["reports-pnl"] });
      queryClient.invalidateQueries({ queryKey: ["reports"] });
      toast.success(`Payout for ${selectedMonth} locked & marked PAID`);
      setPayoutNotes("");
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to mark payout paid");
    },
  });

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label={`Trainer details for ${trainer.name}`}
    >
      <motion.div
        initial={{ x: "100%" }}
        animate={{ x: 0 }}
        exit={{ x: "100%" }}
        transition={{ type: "spring", damping: 28, stiffness: 260 }}
        className="w-full max-w-xl apple-glass-elevated h-full border-l border-border p-4 sm:p-6 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] flex flex-col justify-between overflow-y-auto overscroll-contain"
      >
        <div>
          {/* Drawer Top Bar */}
          <div className="flex items-start justify-between gap-3 pb-4 border-b border-border">
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-xl sm:text-2xl font-extrabold text-foreground truncate">
                  {trainer.name}
                </h2>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                    trainer.status === "ACTIVE"
                      ? SEMANTIC_STYLES.success.badge
                      : SEMANTIC_STYLES.neutral.badge
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`w-1.5 h-1.5 rounded-full ${
                      trainer.status === "ACTIVE"
                        ? SEMANTIC_STYLES.success.dot
                        : SEMANTIC_STYLES.neutral.dot
                    }`}
                  />
                  {trainer.status}
                </span>
              </div>
              <p className="font-mono-metric text-xs text-[#F2C14E]">
                {formatCommissionRuleSummary(trainer)}
                {trainer.certification ? ` · ${trainer.certification}` : ""}
              </p>
              {trainer.specializations?.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {trainer.specializations.map((spec) => (
                    <span
                      key={spec}
                      className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-secondary border border-border text-muted-foreground"
                    >
                      {spec}
                    </span>
                  ))}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close trainer details drawer"
              className="touch-target rounded-xl border border-border bg-secondary/70 text-muted-foreground hover:text-foreground focus-gold shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* 3 Clean Drawer Tabs */}
          <div
            role="tablist"
            aria-label="Trainer management sections"
            className="grid grid-cols-3 gap-1.5 mt-4 p-1 rounded-2xl bg-secondary/50 border border-border"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "MEMBERS"}
              onClick={() => setActiveTab("MEMBERS")}
              className={`touch-target px-2 py-2 rounded-xl text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1 transition-surface focus-gold ${
                activeTab === "MEMBERS"
                  ? "bg-[#DBA12C] text-[#0A0A0C] shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Users className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">Assigned Members</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "SESSIONS"}
              onClick={() => setActiveTab("SESSIONS")}
              className={`touch-target px-2 py-2 rounded-xl text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1 transition-surface focus-gold ${
                activeTab === "SESSIONS"
                  ? "bg-[#DBA12C] text-[#0A0A0C] shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">Session History</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "COMMISSIONS"}
              onClick={() => setActiveTab("COMMISSIONS")}
              className={`touch-target px-2 py-2 rounded-xl text-[11px] sm:text-xs font-bold inline-flex items-center justify-center gap-1 transition-surface focus-gold ${
                activeTab === "COMMISSIONS"
                  ? "bg-[#DBA12C] text-[#0A0A0C] shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Wallet className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">Commissions</span>
            </button>
          </div>

          {/* TAB 1: ASSIGNED MEMBERS & LOG SESSION */}
          {activeTab === "MEMBERS" && (
            <div className="mt-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="font-mono-metric text-[10px] uppercase tracking-widest text-muted-foreground">
                    Personal Training Roster
                  </p>
                  <p className="text-sm font-bold text-foreground">
                    {assignments.length} Assigned {assignments.length === 1 ? "Package" : "Packages"}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={trainer.status !== "ACTIVE"}
                  onClick={() => setIsAssignModalOpen(true)}
                  className="touch-target px-3.5 py-2 rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] text-xs font-bold inline-flex items-center gap-1.5 gold-glow-sm disabled:opacity-45 focus-gold"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  Assign Member
                </button>
              </div>

              {loadingMembers ? (
                <div className="py-10 flex items-center justify-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="w-4 h-4 animate-spin text-[#DBA12C]" />
                  Loading PT clients...
                </div>
              ) : assignments.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border bg-secondary/25 p-6 text-center space-y-2">
                  <Users className="w-8 h-8 mx-auto text-[#DBA12C]/70" aria-hidden="true" />
                  <p className="text-sm font-semibold text-foreground">
                    No members assigned yet
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Assign a member to track sessions completed, package expiry, and trainer commissions.
                  </p>
                </div>
              ) : (
                <div className="space-y-3" data-testid="trainer-assigned-members-list">
                  {assignments.map((assign) => {
                    const pct =
                      assign.totalSessions > 0
                        ? Math.min(100, (assign.completedSessions / assign.totalSessions) * 100)
                        : 0;
                    const isExpiredOrDepleted =
                      assign.status === "EXPIRED" ||
                      assign.status === "COMPLETED" ||
                      assign.remainingSessions <= 0;
                    const tone = isExpiredOrDepleted
                      ? SEMANTIC_STYLES.danger
                      : assign.isLowSessions
                      ? SEMANTIC_STYLES.warning
                      : SEMANTIC_STYLES.success;

                    return (
                      <div
                        key={assign.id}
                        className="apple-glass rounded-2xl p-3.5 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="text-sm font-bold text-foreground truncate">
                                {assign.memberName}
                              </p>
                              {assign.memberCode && (
                                <span className="font-mono-metric text-[10px] px-2 py-0.5 rounded bg-secondary border border-border text-muted-foreground">
                                  #{assign.memberCode}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-muted-foreground truncate mt-0.5">
                              {assign.packageTitle} ·{" "}
                              <span className="font-mono-metric text-foreground/85">
                                {formatInrFromPaise(assign.packageFeeInPaise)}
                              </span>
                            </p>
                          </div>

                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border shrink-0 ${tone.badge}`}
                          >
                            <span
                              aria-hidden="true"
                              className={`w-1.5 h-1.5 rounded-full ${tone.dot}`}
                            />
                            {assign.status === "EXPIRED"
                              ? "Expired"
                              : assign.status === "COMPLETED"
                              ? "Depleted (0 left)"
                              : `${assign.remainingSessions} left`}
                          </span>
                        </div>

                        {/* Session Progress Bar */}
                        <div className="space-y-1">
                          <div className="flex items-center justify-between font-mono-metric text-[11px]">
                            <span className="text-muted-foreground">
                              {assign.completedSessions} / {assign.totalSessions} sessions
                            </span>
                            <span className="text-muted-foreground">
                              Exp: {new Date(assign.expiryDate).toLocaleDateString("en-IN")}
                            </span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-secondary overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-surface ${tone.dot}`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>

                        <div className="flex items-center justify-end pt-1">
                          <button
                            type="button"
                            disabled={
                              isExpiredOrDepleted || loggingAssignmentId === assign.id
                            }
                            onClick={() => logSessionMutation.mutate(assign.id)}
                            aria-label={`Log session for ${assign.memberName}`}
                            className="touch-target px-3.5 py-1.5 rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-40 focus-gold"
                          >
                            {loggingAssignmentId === assign.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                            Log Session
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: SESSION HISTORY */}
          {activeTab === "SESSIONS" && (
            <div className="mt-5 space-y-3" data-testid="trainer-session-history-list">
              <p className="font-mono-metric text-[10px] uppercase tracking-widest text-muted-foreground">
                Chronological PT Session Logs ({sessions.length})
              </p>

              {loadingSessions ? (
                <div className="py-10 flex items-center justify-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="w-4 h-4 animate-spin text-[#DBA12C]" />
                  Loading session history...
                </div>
              ) : sessions.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border bg-secondary/25 p-6 text-center space-y-2">
                  <Calendar className="w-8 h-8 mx-auto text-[#DBA12C]/70" aria-hidden="true" />
                  <p className="text-sm font-semibold text-foreground">No PT sessions logged yet</p>
                </div>
              ) : (
                sessions.map((sess) => (
                  <div
                    key={sess.id}
                    className="apple-glass rounded-2xl p-3.5 flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-xs font-bold text-foreground">{sess.memberName}</p>
                        {sess.memberCode && (
                          <span className="font-mono-metric text-[10px] text-muted-foreground">
                            #{sess.memberCode}
                          </span>
                        )}
                        <span
                          className={`font-mono-metric text-[10px] px-2 py-0.5 rounded-full border ${
                            sess.status === "COMPLETED"
                              ? SEMANTIC_STYLES.success.badge
                              : SEMANTIC_STYLES.danger.badge
                          }`}
                        >
                          {sess.status}
                        </span>
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        {sess.packageTitle} · {sess.durationMinutes} min
                      </p>
                      {sess.notes && (
                        <p className="text-[11px] text-muted-foreground italic">{sess.notes}</p>
                      )}
                    </div>
                    <span className="font-mono-metric text-[11px] text-[#F2C14E] shrink-0">
                      {new Date(sess.sessionDate).toLocaleDateString("en-IN", {
                        day: "2-digit",
                        month: "short",
                      })}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 3: COMMISSIONS & PAYOUTS */}
          {activeTab === "COMMISSIONS" && (
            <div className="mt-5 space-y-4" data-testid="trainer-commissions-tab">
              <div className="flex items-center justify-between gap-3">
                <label
                  htmlFor="trainer-commission-month"
                  className="font-mono-metric text-[10px] uppercase tracking-widest text-muted-foreground"
                >
                  Payroll Month
                </label>
                <input
                  id="trainer-commission-month"
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => e.target.value && onMonthChange(e.target.value)}
                  className="h-9 rounded-xl bg-background/80 border border-border px-3 font-mono-metric text-xs text-foreground focus:border-[#DBA12C] focus:outline-none"
                />
              </div>

              {loadingCommissions ? (
                <div className="py-10 flex items-center justify-center gap-2 text-xs text-muted-foreground">
                  <Loader2 className="w-4 h-4 animate-spin text-[#DBA12C]" />
                  Calculating monthly ledger…
                </div>
              ) : !trainerCommission ? (
                <div className="apple-glass rounded-2xl p-6 text-center text-xs text-muted-foreground">
                  No payroll ledger entry available for this month.
                </div>
              ) : (
                <div className="apple-glass rounded-2xl p-4 space-y-4">
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-border/70">
                    <div>
                      <p className="font-mono-metric text-[10px] uppercase tracking-widest text-muted-foreground">
                        Payout Status ({trainerCommission.month})
                      </p>
                      <p className="font-mono-metric text-xs text-foreground mt-0.5">
                        {formatCommissionRuleSummary(trainer)}
                      </p>
                    </div>
                    <span
                      data-testid="trainer-payout-status-badge"
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${
                        trainerCommission.status === "PAID"
                          ? SEMANTIC_STYLES.success.badge
                          : SEMANTIC_STYLES.danger.badge
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`w-1.5 h-1.5 rounded-full ${
                          trainerCommission.status === "PAID"
                            ? SEMANTIC_STYLES.success.dot
                            : SEMANTIC_STYLES.danger.dot
                        }`}
                      />
                      {trainerCommission.status}
                    </span>
                  </div>

                  {/* Itemized Breakdown */}
                  <div className="space-y-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Base Monthly Salary</span>
                      <span className="font-mono-metric font-bold text-foreground">
                        {formatInrFromPaise(trainerCommission.baseSalaryInPaise)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">
                        PT Packages Sold ({trainerCommission.ptPackagesCount})
                      </span>
                      <span className="font-mono-metric font-semibold text-foreground">
                        {formatInrFromPaise(trainerCommission.ptRevenueInPaise)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Completed PT Sessions</span>
                      <span className="font-mono-metric font-bold text-[#F2C14E]">
                        {trainerCommission.sessionsCompleted} sessions
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Commission Earned</span>
                      <span className="font-mono-metric font-bold text-[#F2C14E]">
                        + {formatInrFromPaise(trainerCommission.commissionEarnedInPaise)}
                      </span>
                    </div>
                    <div className="pt-2.5 border-t border-border flex items-center justify-between">
                      <span className="font-bold text-foreground flex items-center gap-1">
                        <IndianRupee className="w-3.5 h-3.5 text-[#DBA12C]" aria-hidden="true" />
                        Total Payable
                      </span>
                      <span
                        data-testid="trainer-total-payable"
                        className="font-mono-metric text-lg font-extrabold text-foreground"
                      >
                        {formatInrFromPaise(trainerCommission.totalPayableInPaise)}
                      </span>
                    </div>
                  </div>

                  {trainerCommission.status === "PAID" ? (
                    <div className="rounded-xl border border-[#22C55E]/30 bg-[#22C55E]/[0.12] p-3 text-xs text-[#22C55E] space-y-0.5">
                      <p className="font-bold">
                        Settled via {trainerCommission.paymentMethod || "UPI"}
                      </p>
                      {trainerCommission.paidAt && (
                        <p className="font-mono-metric text-[11px] opacity-90">
                          Paid on{" "}
                          {new Date(trainerCommission.paidAt).toLocaleDateString("en-IN", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })}
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="pt-2 border-t border-border/70 space-y-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div className="relative">
                          <select
                            aria-label="Payout payment method"
                            value={paymentMethod}
                            onChange={(e) => setPaymentMethod(e.target.value as PayoutMethod)}
                            className="w-full h-10 rounded-xl bg-background/80 border border-border pl-3 pr-9 font-mono-metric text-xs text-foreground focus-gold appearance-none"
                          >
                            {PAYOUT_METHODS.map((pm) => (
                              <option key={pm} value={pm}>
                                {pm.replace("_", " ")}
                              </option>
                            ))}
                          </select>
                          <ChevronDown className="w-4 h-4 text-muted-foreground pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                        </div>
                        <input
                          type="text"
                          value={payoutNotes}
                          onChange={(e) => setPayoutNotes(e.target.value)}
                          placeholder="UTR / payout note (optional)"
                          className="h-10 rounded-xl bg-background/80 border border-border px-3 text-xs text-foreground focus-gold"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={markPaidMutation.isPending}
                        onClick={() => markPaidMutation.mutate()}
                        className="w-full touch-target bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] text-xs font-bold rounded-xl inline-flex items-center justify-center gap-2 gold-glow-sm disabled:opacity-50 focus-gold"
                      >
                        {markPaidMutation.isPending ? (
                          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                        )}
                        Mark as Paid
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </motion.div>

      {isAssignModalOpen && (
        <AssignPtMemberModal
          isOpen={isAssignModalOpen}
          onClose={() => setIsAssignModalOpen(false)}
          trainerId={trainer.id}
          trainerName={trainer.name}
        />
      )}
    </div>
  );
}
