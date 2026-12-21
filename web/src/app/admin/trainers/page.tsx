"use client";

import React, { useMemo, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import { AnimatePresence } from "framer-motion";
import {
  Award,
  CheckCircle2,
  Clock,
  Dumbbell,
  Edit2,
  Loader2,
  Plus,
  Search,
  Users,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import {
  fetchTrainerCommissions,
  fetchTrainers,
  formatCommissionRuleSummary,
  formatInrFromPaise,
  getCurrentMonthKey,
  updateTrainerStatus,
} from "@/lib/api/trainers";
import type { TrainerCommissionEntry, TrainerRecord } from "@/lib/api/types";
import { useBranchScope } from "@/lib/branch-context";
import { SEMANTIC_STYLES } from "@/lib/semantic-colors";

const TrainerFormModal = dynamic(
  () => import("@/components/trainers/TrainerFormModal").then((m) => m.TrainerFormModal),
  { ssr: false }
);
const TrainerDetailDrawer = dynamic(
  () => import("@/components/trainers/TrainerDetailDrawer").then((m) => m.TrainerDetailDrawer),
  { ssr: false }
);

export default function TrainersPage() {
  const queryClient = useQueryClient();
  const { activeBranchId } = useBranchScope();

  const [selectedMonth, setSelectedMonth] = useState(() => getCurrentMonthKey());
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL");
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingTrainer, setEditingTrainer] = useState<TrainerRecord | null>(null);
  const [selectedTrainerId, setSelectedTrainerId] = useState<string | null>(null);

  const { data: trainersRes, isLoading: loadingTrainers } = useQuery({
    queryKey: ["trainers", activeBranchId],
    queryFn: fetchTrainers,
    placeholderData: keepPreviousData,
  });

  const { data: commissionsRes } = useQuery({
    queryKey: ["trainerCommissions", activeBranchId, selectedMonth],
    queryFn: () => fetchTrainerCommissions(selectedMonth),
    placeholderData: keepPreviousData,
  });

  const trainers = useMemo(() => trainersRes?.data?.trainers ?? [], [trainersRes]);
  const trainerSummary = trainersRes?.data?.summary;
  const commissionSummary = commissionsRes?.data?.summary;

  const commissionMap = useMemo(() => {
    const map = new Map<string, TrainerCommissionEntry>();
    for (const entry of commissionsRes?.data?.entries ?? []) {
      map.set(entry.trainerId, entry);
    }
    return map;
  }, [commissionsRes]);

  const activeSelectedTrainer = useMemo(
    () => trainers.find((t) => t.id === selectedTrainerId) ?? null,
    [trainers, selectedTrainerId]
  );

  const filteredTrainers = useMemo(() => {
    const term = searchQuery.trim().toLowerCase();
    return trainers.filter((t) => {
      if (statusFilter !== "ALL" && t.status !== statusFilter) return false;
      if (!term) return true;
      const haystack = `${t.name} ${t.certification || ""} ${(t.specializations || []).join(" ")}`.toLowerCase();
      return haystack.includes(term);
    });
  }, [trainers, searchQuery, statusFilter]);

  const toggleStatusMutation = useMutation({
    mutationFn: ({ id, nextStatus }: { id: string; nextStatus: "ACTIVE" | "INACTIVE" }) =>
      updateTrainerStatus(id, nextStatus),
    onSuccess: (_res, vars) => {
      queryClient.invalidateQueries({ queryKey: ["trainers"] });
      queryClient.invalidateQueries({ queryKey: ["trainerCommissions"] });
      toast.success(`Trainer marked ${vars.nextStatus}`);
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to update trainer status");
    },
  });

  return (
    <div className="space-y-6 pb-8">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="font-mono-metric text-[10px] uppercase tracking-[0.22em] text-[#DBA12C]">
            COACHING OPERATIONS & FINOPS PAYROLL
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-foreground tracking-tight mt-0.5">
            Trainers & Personal Training
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Manage coaches, PT package credits, atomic session logs, and monthly commissions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 apple-glass rounded-xl px-3 py-1.5 border border-border">
            <span className="font-mono-metric text-[10px] uppercase text-muted-foreground">
              Payroll Month
            </span>
            <input
              type="month"
              aria-label="Commission Month Filter"
              value={selectedMonth}
              onChange={(e) => e.target.value && setSelectedMonth(e.target.value)}
              className="bg-transparent font-mono-metric text-xs font-bold text-[#F2C14E] focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => {
              setEditingTrainer(null);
              setIsFormOpen(true);
            }}
            className="touch-target px-4 py-2.5 rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] text-xs sm:text-sm font-bold inline-flex items-center gap-2 gold-glow-sm focus-gold"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Add Trainer
          </button>
        </div>
      </div>

      {/* Top Bento KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5" data-testid="trainers-kpi-strip">
        {/* KPI 1: Active Trainers (Green) */}
        <div className={`apple-glass rounded-2xl p-4 border ${SEMANTIC_STYLES.success.cardBorder}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono-metric text-[10px] uppercase tracking-widest text-muted-foreground">
              Active Trainers
            </span>
            <div className={`w-8 h-8 rounded-xl border flex items-center justify-center ${SEMANTIC_STYLES.success.iconBox}`}>
              <Award className="w-4 h-4" aria-hidden="true" />
            </div>
          </div>
          <p
            data-testid="kpi-active-trainers"
            className={`font-mono-metric text-2xl sm:text-3xl font-extrabold mt-2 ${SEMANTIC_STYLES.success.text}`}
          >
            {trainerSummary?.activeTrainers ?? 0}
          </p>
          <p className="text-[11px] text-muted-foreground mt-1">
            Of {trainerSummary?.totalTrainers ?? 0} registered coaches
          </p>
        </div>

        {/* KPI 2: Active PT Members (Green) */}
        <div className={`apple-glass rounded-2xl p-4 border ${SEMANTIC_STYLES.success.cardBorder}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono-metric text-[10px] uppercase tracking-widest text-muted-foreground">
              Active PT Members
            </span>
            <div className={`w-8 h-8 rounded-xl border flex items-center justify-center ${SEMANTIC_STYLES.success.iconBox}`}>
              <Users className="w-4 h-4" aria-hidden="true" />
            </div>
          </div>
          <p
            data-testid="kpi-active-pt-members"
            className={`font-mono-metric text-2xl sm:text-3xl font-extrabold mt-2 ${SEMANTIC_STYLES.success.text}`}
          >
            {trainerSummary?.activePtMembers ?? 0}
          </p>
          <p className="text-[11px] text-muted-foreground mt-1">
            Active client packages running
          </p>
        </div>

        {/* KPI 3: Sessions Completed This Month (Golden Yellow) */}
        <div className="apple-glass rounded-2xl p-4 border border-[#DBA12C]/35 hover:border-[#DBA12C]/60">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono-metric text-[10px] uppercase tracking-widest text-muted-foreground">
              Sessions ({selectedMonth})
            </span>
            <div className="w-8 h-8 rounded-xl border border-[#DBA12C]/35 bg-[#DBA12C]/15 text-[#F2C14E] flex items-center justify-center">
              <Clock className="w-4 h-4" aria-hidden="true" />
            </div>
          </div>
          <p
            data-testid="kpi-sessions-completed"
            className="font-mono-metric text-2xl sm:text-3xl font-extrabold text-[#F2C14E] mt-2"
          >
            {commissionSummary?.sessionsCompleted ??
              trainerSummary?.sessionsCompletedThisMonth ??
              0}
          </p>
          <p className="text-[11px] text-muted-foreground mt-1">
            Completed 1-on-1 training sessions
          </p>
        </div>

        {/* KPI 4: Pending Commissions (Red) */}
        <div className={`apple-glass rounded-2xl p-4 border ${SEMANTIC_STYLES.danger.cardBorder}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono-metric text-[10px] uppercase tracking-widest text-muted-foreground">
              Pending Commissions
            </span>
            <div className={`w-8 h-8 rounded-xl border flex items-center justify-center ${SEMANTIC_STYLES.danger.iconBox}`}>
              <Wallet className="w-4 h-4" aria-hidden="true" />
            </div>
          </div>
          <p
            data-testid="kpi-pending-commissions"
            className={`font-mono-metric text-2xl sm:text-3xl font-extrabold mt-2 ${SEMANTIC_STYLES.danger.text}`}
          >
            {formatInrFromPaise(commissionSummary?.pendingCommissionInPaise ?? 0)}
          </p>
          <p className="font-mono-metric text-[11px] text-muted-foreground mt-1">
            Due Payroll: {formatInrFromPaise(commissionSummary?.pendingPayableInPaise ?? 0)} ({commissionSummary?.pendingCount ?? 0} pending)
          </p>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search
            className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search trainer name, certification, or specialty..."
            aria-label="Search trainers"
            className="w-full h-11 pl-10 pr-4 rounded-xl apple-glass border border-border text-sm text-foreground placeholder:text-muted-foreground/60 focus-gold"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(["ALL", "ACTIVE", "INACTIVE"] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold border transition-colors focus-gold ${
                statusFilter === st
                  ? "bg-[#DBA12C] text-[#0A0A0C] border-[#DBA12C]"
                  : "apple-glass border-border text-muted-foreground hover:text-foreground"
              }`}
            >
              {st === "ALL" ? "All Trainers" : st}
            </button>
          ))}
        </div>
      </div>

      {/* Trainers Grid */}
      {loadingTrainers ? (
        <div className="py-16 flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="w-5 h-5 animate-spin text-[#DBA12C]" />
          <span>Loading trainers roster...</span>
        </div>
      ) : filteredTrainers.length === 0 ? (
        <div className="apple-glass rounded-3xl p-10 text-center space-y-3 border border-dashed border-border">
          <Dumbbell className="w-10 h-10 mx-auto text-[#DBA12C]/75" aria-hidden="true" />
          <div className="space-y-1">
            <h2 className="font-display text-lg font-bold text-foreground">
              {trainers.length === 0 ? "No Trainers Registered Yet" : "No Matching Trainers"}
            </h2>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              {trainers.length === 0
                ? "Add coaches with base salary and commission formulas to track PT sessions and monthly payouts."
                : "Adjust your search query or status filter to locate a trainer."}
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4" data-testid="trainers-grid">
          {filteredTrainers.map((trainer) => {
            const comm = commissionMap.get(trainer.id);
            return (
              <div
                key={trainer.id}
                className="apple-glass rounded-2xl p-4 sm:p-5 border border-border hover:border-[#DBA12C]/45 transition-surface flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  {/* Card Top */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-display text-lg font-extrabold text-foreground truncate">
                        {trainer.name}
                      </h3>
                      <p className="text-xs text-muted-foreground truncate">
                        {trainer.certification || "Certified Coach"}
                        {trainer.phone ? ` · ${trainer.phone}` : ""}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        toggleStatusMutation.mutate({
                          id: trainer.id,
                          nextStatus: trainer.status === "ACTIVE" ? "INACTIVE" : "ACTIVE",
                        })
                      }
                      title="Toggle trainer active status"
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border shrink-0 transition-opacity hover:opacity-85 ${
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
                    </button>
                  </div>

                  {/* Specializations */}
                  {trainer.specializations?.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {trainer.specializations.map((spec) => (
                        <span
                          key={spec}
                          className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-secondary border border-border text-foreground/85"
                        >
                          {spec}
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Stats Row */}
                  <div className="grid grid-cols-3 gap-2 rounded-xl bg-secondary/45 border border-border p-2.5">
                    <div>
                      <p className="font-mono-metric text-[9px] uppercase text-muted-foreground">
                        PT Clients
                      </p>
                      <p className="font-mono-metric text-sm font-extrabold text-foreground">
                        {trainer.activeClientsCount ?? 0}
                      </p>
                    </div>
                    <div>
                      <p className="font-mono-metric text-[9px] uppercase text-muted-foreground">
                        Sessions ({selectedMonth.slice(5)})
                      </p>
                      <p className="font-mono-metric text-sm font-extrabold text-[#F2C14E]">
                        {comm?.sessionsCompleted ?? trainer.sessionsThisMonth ?? 0}
                      </p>
                    </div>
                    <div>
                      <p className="font-mono-metric text-[9px] uppercase text-muted-foreground">
                        Payable
                      </p>
                      <p className="font-mono-metric text-sm font-extrabold text-foreground">
                        {formatInrFromPaise(comm?.totalPayableInPaise ?? trainer.baseSalaryInPaise)}
                      </p>
                    </div>
                  </div>

                  {/* Commission Model & Month Status */}
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono-metric text-[11px] text-muted-foreground truncate">
                      {formatCommissionRuleSummary(trainer)}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border shrink-0 ${
                        comm?.status === "PAID"
                          ? SEMANTIC_STYLES.success.badge
                          : SEMANTIC_STYLES.danger.badge
                      }`}
                    >
                      {comm?.status === "PAID" ? (
                        <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                      ) : null}
                      {comm?.status ?? "PENDING"}
                    </span>
                  </div>
                </div>

                {/* Card Actions */}
                <div className="flex items-center gap-2 pt-2 border-t border-border/70">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTrainer(trainer);
                      setIsFormOpen(true);
                    }}
                    aria-label={`Edit ${trainer.name}`}
                    className="touch-target px-3 py-2 rounded-xl border border-border bg-secondary/70 hover:border-[#DBA12C]/50 text-xs font-semibold text-foreground inline-flex items-center gap-1.5 focus-gold"
                  >
                    <Edit2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedTrainerId(trainer.id)}
                    aria-label={`Manage / View ${trainer.name}`}
                    className="flex-1 touch-target px-4 py-2 rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] text-xs font-bold inline-flex items-center justify-center gap-1.5 focus-gold"
                  >
                    Manage / View
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <TrainerFormModal
        isOpen={isFormOpen}
        onClose={() => {
          setIsFormOpen(false);
          setEditingTrainer(null);
        }}
        existingTrainer={editingTrainer}
      />

      <AnimatePresence>
        {activeSelectedTrainer && (
          <TrainerDetailDrawer
            trainer={activeSelectedTrainer}
            selectedMonth={selectedMonth}
            onMonthChange={setSelectedMonth}
            onClose={() => setSelectedTrainerId(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
