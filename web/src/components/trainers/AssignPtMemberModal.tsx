"use client";

import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, Loader2, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import { fetchMembers } from "@/lib/api/members";
import { assignMemberToTrainer } from "@/lib/api/trainers";
import type { MemberRecord } from "@/lib/api/types";
import { useBranchScope } from "@/lib/branch-context";

const PACKAGE_PRESETS = [
  { title: "8-Session Starter PT", sessions: 8, feeInr: 8000, days: 30 },
  { title: "12-Session Personal Training", sessions: 12, feeInr: 12000, days: 45 },
  { title: "24-Session Transformation PT", sessions: 24, feeInr: 22000, days: 90 },
] as const;

function futureIsoDate(daysAhead: number): string {
  const d = new Date(Date.now() + daysAhead * 86_400_000);
  return d.toISOString().slice(0, 10);
}

interface AssignPtMemberModalProps {
  isOpen: boolean;
  onClose: () => void;
  trainerId: string;
  trainerName: string;
}

export function AssignPtMemberModal({
  isOpen,
  onClose,
  trainerId,
  trainerName,
}: AssignPtMemberModalProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <AssignPtMemberContent
          key={trainerId}
          onClose={onClose}
          trainerId={trainerId}
          trainerName={trainerName}
        />
      )}
    </AnimatePresence>
  );
}

function AssignPtMemberContent({
  onClose,
  trainerId,
  trainerName,
}: Omit<AssignPtMemberModalProps, "isOpen">) {
  const queryClient = useQueryClient();
  const { activeBranchId } = useBranchScope();

  const [selectedMemberId, setSelectedMemberId] = useState("");
  const [packageTitle, setPackageTitle] = useState("12-Session Personal Training");
  const [totalSessions, setTotalSessions] = useState("12");
  const [packageFeeInr, setPackageFeeInr] = useState("12000");
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [expiryDate, setExpiryDate] = useState(() => futureIsoDate(45));

  const { data: membersRes, isLoading: loadingMembers } = useQuery({
    queryKey: ["members", activeBranchId],
    queryFn: () => fetchMembers({ sort: "asc" }),
  });

  const membersList = useMemo(() => {
    const raw = membersRes?.data;
    return Array.isArray(raw) ? raw : [];
  }, [membersRes]);

  const effectiveMemberId = selectedMemberId || (membersList[0]?.id ?? "");

  const assignMutation = useMutation({
    mutationFn: () =>
      assignMemberToTrainer(trainerId, {
        memberId: effectiveMemberId,
        packageTitle: packageTitle.trim(),
        totalSessions: Math.max(1, Math.round(Number(totalSessions) || 1)),
        packageFeeInPaise: Math.max(0, Math.round((Number(packageFeeInr) || 0) * 100)),
        startDate: new Date(startDate).toISOString(),
        expiryDate: new Date(expiryDate).toISOString(),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["trainers"] });
      queryClient.invalidateQueries({ queryKey: ["trainerMembers", trainerId] });
      queryClient.invalidateQueries({ queryKey: ["trainerCommissions"] });
      queryClient.invalidateQueries({ queryKey: ["members"] });
      queryClient.invalidateQueries({ queryKey: ["reports-pnl"] });
      queryClient.invalidateQueries({ queryKey: ["reports"] });
      queryClient.invalidateQueries({ queryKey: ["dashboardStats"] });
      toast.success(`PT package assigned under ${trainerName}`);
      onClose();
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to assign member");
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveMemberId) {
      toast.error("Select a member first");
      return;
    }
    assignMutation.mutate();
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-2.5 sm:p-4 bg-black/75 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label={`Assign PT member to ${trainerName}`}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 12 }}
        className="w-full max-w-lg max-h-[92dvh] apple-glass-elevated rounded-3xl overflow-hidden flex flex-col border border-border shadow-2xl"
      >
        <div className="px-4 sm:px-6 py-4 border-b border-border bg-secondary/40 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <UserPlus className="w-4 h-4 text-[#DBA12C] shrink-0" aria-hidden="true" />
            <h2 className="font-display text-base sm:text-lg font-extrabold text-foreground truncate">
              Assign PT Member — {trainerName}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close assign member modal"
            className="touch-target rounded-xl border border-border bg-secondary/70 text-muted-foreground hover:text-foreground focus-gold shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          <div className="space-y-1">
            <label
              htmlFor="pt-assign-member"
              className="font-mono-metric text-[10px] uppercase tracking-wider text-muted-foreground block"
            >
              Select Member *
            </label>
            {loadingMembers ? (
              <div className="h-10 flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#DBA12C]" />
                Loading members...
              </div>
            ) : (
              <div className="relative">
                <select
                  id="pt-assign-member"
                  value={effectiveMemberId}
                  onChange={(e) => setSelectedMemberId(e.target.value)}
                  className="w-full h-10 rounded-xl bg-background/80 border border-border pl-3 pr-9 text-xs sm:text-sm text-foreground focus-gold appearance-none"
                >
                  {membersList.map((m: MemberRecord) => (
                    <option key={m.id} value={m.id}>
                      #{m.memberProfile?.memberId || "---"} — {m.firstName} {m.lastName}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-muted-foreground pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              </div>
            )}
          </div>

          {/* Quick Package Presets */}
          <div className="space-y-1.5">
            <p className="font-mono-metric text-[10px] uppercase tracking-wider text-muted-foreground">
              Quick Package Presets
            </p>
            <div className="flex flex-wrap gap-1.5">
              {PACKAGE_PRESETS.map((preset) => (
                <button
                  key={preset.title}
                  type="button"
                  onClick={() => {
                    setPackageTitle(preset.title);
                    setTotalSessions(String(preset.sessions));
                    setPackageFeeInr(String(preset.feeInr));
                    setExpiryDate(futureIsoDate(preset.days));
                  }}
                  className="px-2.5 py-1.5 rounded-xl border border-border bg-secondary/70 hover:border-[#DBA12C]/50 text-[11px] font-semibold text-foreground focus-gold"
                >
                  {preset.sessions} Sessions · ₹{preset.feeInr.toLocaleString("en-IN")}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2 space-y-1">
              <label
                htmlFor="pt-package-title"
                className="font-mono-metric text-[10px] uppercase tracking-wider text-muted-foreground block"
              >
                Package Title *
              </label>
              <input
                id="pt-package-title"
                type="text"
                required
                value={packageTitle}
                onChange={(e) => setPackageTitle(e.target.value)}
                className="w-full h-10 rounded-xl bg-background/80 border border-border px-3 text-xs sm:text-sm text-foreground focus-gold"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="pt-total-sessions"
                className="font-mono-metric text-[10px] uppercase tracking-wider text-muted-foreground block"
              >
                Total Sessions *
              </label>
              <input
                id="pt-total-sessions"
                type="number"
                min={1}
                max={500}
                required
                value={totalSessions}
                onChange={(e) => setTotalSessions(e.target.value)}
                className="w-full h-10 rounded-xl bg-background/80 border border-border px-3 font-mono-metric text-xs text-foreground focus-gold"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="pt-package-fee"
                className="font-mono-metric text-[10px] uppercase tracking-wider text-muted-foreground block"
              >
                Package Fee (₹) *
              </label>
              <input
                id="pt-package-fee"
                type="number"
                min={0}
                step="50"
                required
                value={packageFeeInr}
                onChange={(e) => setPackageFeeInr(e.target.value)}
                className="w-full h-10 rounded-xl bg-background/80 border border-border px-3 font-mono-metric text-xs text-foreground focus-gold"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="pt-start-date"
                className="font-mono-metric text-[10px] uppercase tracking-wider text-muted-foreground block"
              >
                Start Date
              </label>
              <input
                id="pt-start-date"
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full h-10 rounded-xl bg-background/80 border border-border px-3 font-mono-metric text-xs text-foreground focus-gold"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="pt-expiry-date"
                className="font-mono-metric text-[10px] uppercase tracking-wider text-muted-foreground block"
              >
                Expiry Date *
              </label>
              <input
                id="pt-expiry-date"
                type="date"
                required
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full h-10 rounded-xl bg-background/80 border border-border px-3 font-mono-metric text-xs text-foreground focus-gold"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="touch-target px-4 py-2.5 rounded-xl border border-border bg-secondary text-xs font-semibold text-foreground focus-gold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={assignMutation.isPending || !effectiveMemberId}
              className="touch-target inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] text-xs font-bold gold-glow-sm disabled:opacity-50 focus-gold"
            >
              {assignMutation.isPending ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <UserPlus className="w-4 h-4" aria-hidden="true" />
              )}
              Assign PT Package
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
