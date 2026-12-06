"use client";

import React, { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import { Award, Loader2, Save, X } from "lucide-react";
import { toast } from "sonner";
import {
  createTrainer,
  TRAINER_COMMISSION_MODELS,
  updateTrainer,
} from "@/lib/api/trainers";
import type {
  TrainerCommissionModel,
  TrainerRecord,
  TrainerStatus,
} from "@/lib/api/types";

const SPECIALIZATION_SUGGESTIONS = [
  "Strength",
  "Fat Loss",
  "Hypertrophy",
  "Rehab",
  "Mobility",
  "Athletic Conditioning",
  "Powerlifting",
] as const;

interface TrainerFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingTrainer?: TrainerRecord | null;
}

export function TrainerFormModal({
  isOpen,
  onClose,
  existingTrainer = null,
}: TrainerFormModalProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <TrainerFormContent
          key={existingTrainer?.id || "new-trainer"}
          onClose={onClose}
          existingTrainer={existingTrainer}
        />
      )}
    </AnimatePresence>
  );
}

function TrainerFormContent({
  onClose,
  existingTrainer,
}: {
  onClose: () => void;
  existingTrainer?: TrainerRecord | null;
}) {
  const queryClient = useQueryClient();

  const [name, setName] = useState(existingTrainer?.name ?? "");
  const [phone, setPhone] = useState(existingTrainer?.phone ?? "");
  const [email, setEmail] = useState(existingTrainer?.email ?? "");
  const [certification, setCertification] = useState(existingTrainer?.certification ?? "");
  const [specializations, setSpecializations] = useState<string[]>(
    existingTrainer?.specializations ?? ["Strength"]
  );
  const [customSpec, setCustomSpec] = useState("");
  const [baseSalaryInr, setBaseSalaryInr] = useState(
    existingTrainer ? String(existingTrainer.baseSalaryInPaise / 100) : "15000"
  );
  const [commissionModel, setCommissionModel] = useState<TrainerCommissionModel>(
    existingTrainer?.commissionModel ?? "PERCENTAGE_OF_PT"
  );
  const [commissionRateInput, setCommissionRateInput] = useState(() => {
    if (!existingTrainer) return "30";
    if (existingTrainer.commissionModel === "FLAT_PER_SESSION") {
      return String(existingTrainer.commissionRate / 100);
    }
    return String(existingTrainer.commissionRate);
  });
  const [sessionBonusInr, setSessionBonusInr] = useState(
    existingTrainer?.sessionRateInPaise
      ? String(existingTrainer.sessionRateInPaise / 100)
      : "200"
  );
  const [status, setStatus] = useState<TrainerStatus>(existingTrainer?.status ?? "ACTIVE");

  const toggleSpecialization = (tag: string) => {
    setSpecializations((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag]
    );
  };

  const handleAddCustomSpec = () => {
    const trimmed = customSpec.trim();
    if (!trimmed) return;
    if (!specializations.includes(trimmed)) {
      setSpecializations((prev) => [...prev, trimmed]);
    }
    setCustomSpec("");
  };

  const handleSwitchModel = (nextModel: TrainerCommissionModel) => {
    setCommissionModel(nextModel);
    if (nextModel === "PERCENTAGE_OF_PT" && Number(commissionRateInput) > 100) {
      setCommissionRateInput("30");
    } else if (nextModel === "FLAT_PER_SESSION" && Number(commissionRateInput) <= 100) {
      setCommissionRateInput("500");
    } else if (nextModel === "HYBRID" && Number(commissionRateInput) > 100) {
      setCommissionRateInput("20");
    }
  };

  const mutation = useMutation({
    mutationFn: async () => {
      const baseSalaryInPaise = Math.max(0, Math.round((Number(baseSalaryInr) || 0) * 100));
      const numericRate = Number(commissionRateInput) || 0;
      const commissionRate =
        commissionModel === "FLAT_PER_SESSION"
          ? Math.max(0, Math.round(numericRate * 100))
          : Math.min(100, Math.max(0, Math.round(numericRate)));
      const sessionRateInPaise =
        commissionModel === "HYBRID"
          ? Math.max(0, Math.round((Number(sessionBonusInr) || 0) * 100))
          : 0;

      const payload = {
        name: name.trim(),
        phone: phone.trim() || undefined,
        email: email.trim() || undefined,
        certification: certification.trim() || undefined,
        specializations,
        baseSalaryInPaise,
        commissionModel,
        commissionRate,
        sessionRateInPaise,
        status,
      };

      if (existingTrainer) {
        return updateTrainer(existingTrainer.id, payload);
      }
      return createTrainer(payload);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["trainers"] });
      queryClient.invalidateQueries({ queryKey: ["trainerCommissions"] });
      toast.success(existingTrainer ? "Trainer profile updated" : "Trainer profile created");
      onClose();
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to save trainer");
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) {
      toast.error("Please enter the trainer's full name");
      return;
    }
    mutation.mutate();
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-2.5 sm:p-4 bg-black/75 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-label={existingTrainer ? `Edit trainer ${existingTrainer.name}` : "Add New Trainer"}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 12 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 12 }}
        className="w-full max-w-2xl max-h-[92dvh] apple-glass-elevated rounded-3xl overflow-hidden flex flex-col border border-border shadow-2xl"
      >
        <div className="px-4 sm:px-6 py-4 border-b border-border bg-secondary/40 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Award className="w-4 h-4 text-[#DBA12C] shrink-0" aria-hidden="true" />
            <h2 className="font-display text-base sm:text-lg font-extrabold text-foreground truncate">
              {existingTrainer ? `Edit Trainer — ${existingTrainer.name}` : "Add Personal Trainer"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close trainer form"
            className="touch-target rounded-xl border border-border bg-secondary/70 text-muted-foreground hover:text-foreground focus-gold shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2 space-y-1">
              <label
                htmlFor="trainer-name"
                className="font-mono-metric text-[10px] uppercase tracking-wider text-muted-foreground block"
              >
                Full Name *
              </label>
              <input
                id="trainer-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Coach Vikram Rao"
                className="w-full h-10 rounded-xl bg-background/80 border border-border px-3 text-xs sm:text-sm text-foreground focus:border-[#DBA12C] focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="trainer-phone"
                className="font-mono-metric text-[10px] uppercase tracking-wider text-muted-foreground block"
              >
                Phone / WhatsApp
              </label>
              <input
                id="trainer-phone"
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 9876543210"
                className="w-full h-10 rounded-xl bg-background/80 border border-border px-3 font-mono-metric text-xs text-foreground focus:border-[#DBA12C] focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="trainer-email"
                className="font-mono-metric text-[10px] uppercase tracking-wider text-muted-foreground block"
              >
                Email
              </label>
              <input
                id="trainer-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="coach@lakzeefitness.com"
                className="w-full h-10 rounded-xl bg-background/80 border border-border px-3 text-xs text-foreground focus:border-[#DBA12C] focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="trainer-cert"
                className="font-mono-metric text-[10px] uppercase tracking-wider text-muted-foreground block"
              >
                Certification
              </label>
              <input
                id="trainer-cert"
                type="text"
                value={certification}
                onChange={(e) => setCertification(e.target.value)}
                placeholder="e.g. NASM-CPT, ACE, ISSA"
                className="w-full h-10 rounded-xl bg-background/80 border border-border px-3 text-xs text-foreground focus:border-[#DBA12C] focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="trainer-base-salary"
                className="font-mono-metric text-[10px] uppercase tracking-wider text-muted-foreground block"
              >
                Monthly Base Salary (₹)
              </label>
              <input
                id="trainer-base-salary"
                type="number"
                min={0}
                step="100"
                value={baseSalaryInr}
                onChange={(e) => setBaseSalaryInr(e.target.value)}
                className="w-full h-10 rounded-xl bg-background/80 border border-border px-3 font-mono-metric text-xs text-foreground focus:border-[#DBA12C] focus:outline-none"
              />
            </div>
          </div>

          {/* Specializations */}
          <div className="space-y-2">
            <p className="font-mono-metric text-[10px] uppercase tracking-wider text-muted-foreground">
              Specializations
            </p>
            <div className="flex flex-wrap gap-1.5">
              {SPECIALIZATION_SUGGESTIONS.map((tag) => {
                const selected = specializations.includes(tag);
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleSpecialization(tag)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors focus-gold ${
                      selected
                        ? "bg-[#DBA12C] text-[#0A0A0C] border-[#DBA12C]"
                        : "bg-secondary/60 text-muted-foreground border-border hover:text-foreground"
                    }`}
                  >
                    {tag}
                  </button>
                );
              })}
              {specializations
                .filter(
                  (s) =>
                    !(SPECIALIZATION_SUGGESTIONS as readonly string[]).includes(s)
                )
                .map((custom) => (
                  <button
                    key={custom}
                    type="button"
                    onClick={() => toggleSpecialization(custom)}
                    className="px-2.5 py-1 rounded-full text-[11px] font-semibold border bg-[#DBA12C] text-[#0A0A0C] border-[#DBA12C] focus-gold"
                  >
                    {custom} ×
                  </button>
                ))}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={customSpec}
                onChange={(e) => setCustomSpec(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddCustomSpec();
                  }
                }}
                placeholder="Add custom specialization tag..."
                className="flex-1 h-9 rounded-xl bg-background/80 border border-border px-3 text-xs text-foreground focus:border-[#DBA12C] focus:outline-none"
              />
              <button
                type="button"
                onClick={handleAddCustomSpec}
                className="px-3 h-9 rounded-xl border border-border bg-secondary text-xs font-semibold text-foreground hover:border-[#DBA12C]/50 focus-gold"
              >
                Add Tag
              </button>
            </div>
          </div>

          {/* FinOps Commission Model */}
          <div className="rounded-2xl border border-border bg-secondary/30 p-3.5 space-y-3">
            <p className="font-mono-metric text-[10px] uppercase tracking-widest text-muted-foreground">
              Commission Structure (Calculated in Integer Paise)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {TRAINER_COMMISSION_MODELS.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  onClick={() => handleSwitchModel(m.value)}
                  className={`px-3 py-2.5 rounded-xl text-xs font-bold border text-left transition-surface focus-gold ${
                    commissionModel === m.value
                      ? "bg-[#DBA12C] text-[#0A0A0C] border-[#DBA12C]"
                      : "bg-background/60 text-muted-foreground border-border hover:text-foreground"
                  }`}
                >
                  {m.shortLabel}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="trainer-commission-rate"
                  className="font-mono-metric text-[10px] uppercase tracking-wider text-muted-foreground block"
                >
                  {commissionModel === "FLAT_PER_SESSION"
                    ? "Per-Session Rate (₹)"
                    : "PT Package Revenue Share (%)"}
                </label>
                <input
                  id="trainer-commission-rate"
                  type="number"
                  min={0}
                  max={commissionModel === "FLAT_PER_SESSION" ? 500000 : 100}
                  value={commissionRateInput}
                  onChange={(e) => setCommissionRateInput(e.target.value)}
                  className="w-full h-10 rounded-xl bg-background/80 border border-border px-3 font-mono-metric text-xs text-foreground focus:border-[#DBA12C] focus:outline-none"
                />
              </div>

              {commissionModel === "HYBRID" && (
                <div className="space-y-1">
                  <label
                    htmlFor="trainer-hybrid-session-rate"
                    className="font-mono-metric text-[10px] uppercase tracking-wider text-muted-foreground block"
                  >
                    Session Bonus (₹ / Completed Session)
                  </label>
                  <input
                    id="trainer-hybrid-session-rate"
                    type="number"
                    min={0}
                    max={500000}
                    value={sessionBonusInr}
                    onChange={(e) => setSessionBonusInr(e.target.value)}
                    className="w-full h-10 rounded-xl bg-background/80 border border-border px-3 font-mono-metric text-xs text-foreground focus:border-[#DBA12C] focus:outline-none"
                  />
                </div>
              )}

              <div className="space-y-1">
                <label
                  htmlFor="trainer-status"
                  className="font-mono-metric text-[10px] uppercase tracking-wider text-muted-foreground block"
                >
                  Status
                </label>
                <select
                  id="trainer-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as TrainerStatus)}
                  className="w-full h-10 rounded-xl bg-background/80 border border-border px-3 text-xs font-semibold text-foreground focus:border-[#DBA12C] focus:outline-none"
                >
                  <option value="ACTIVE">ACTIVE</option>
                  <option value="INACTIVE">INACTIVE</option>
                </select>
              </div>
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
              disabled={mutation.isPending}
              className="touch-target inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] text-xs font-bold gold-glow-sm disabled:opacity-50 focus-gold"
            >
              {mutation.isPending ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="w-4 h-4" aria-hidden="true" />
              )}
              {existingTrainer ? "Update Trainer" : "Save Trainer"}
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
