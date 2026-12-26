"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Award, Download, Flame, Loader2, Save, SlidersHorizontal, Trophy } from "lucide-react";
import { toast } from "sonner";
import {
  downloadMyTrainingBackup,
  fetchMyPortalSummary,
  updateMyPreferences,
} from "@/lib/api/member-portal";
import { TimerSoundSettings } from "@/components/member/TimerSoundSettings";

export function MemberTrainingPreferencesCard() {
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: ["myPortalSummary"],
    queryFn: fetchMyPortalSummary,
  });

  const summary = data?.data;
  const prefs = summary?.preferences;

  const [weeklyGoalDays, setWeeklyGoalDays] = useState<number | null>(null);
  const [goalWeightKg, setGoalWeightKg] = useState<string | null>(null);
  const [restDefaultSeconds, setRestDefaultSeconds] = useState<number | null>(null);
  const [preferredUnit, setPreferredUnit] = useState<"kg" | "lb" | null>(null);
  const [effortMode, setEffortMode] = useState<"RIR" | "RPE" | null>(null);
  const [exporting, setExporting] = useState(false);

  const effGoalDays = weeklyGoalDays ?? prefs?.weeklyGoalDays ?? 4;
  const effGoalWeight = goalWeightKg ?? (prefs?.goalWeightKg ? String(prefs.goalWeightKg) : "");
  const effRest = restDefaultSeconds ?? prefs?.restDefaultSeconds ?? 90;
  const effUnit = preferredUnit ?? prefs?.preferredUnit ?? "kg";
  const effEffort = effortMode ?? prefs?.effortMode ?? "RIR";

  const saveMutation = useMutation({
    mutationFn: () =>
      updateMyPreferences({
        weeklyGoalDays: effGoalDays,
        restDefaultSeconds: effRest,
        preferredUnit: effUnit,
        effortMode: effEffort,
        goalWeightKg: effGoalWeight.trim() ? Number(effGoalWeight) : null,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["myPortalSummary"] });
      void queryClient.invalidateQueries({ queryKey: ["myPreferences"] });
      toast.success("Training preferences saved");
    },
    onError: (err: Error) => toast.error(err.message || "Failed to save preferences"),
  });

  const handleExport = async () => {
    setExporting(true);
    try {
      const jsonText = await downloadMyTrainingBackup();
      const blob = new Blob([jsonText], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `lakzee-training-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success("Backup exported");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Export failed");
    } finally {
      setExporting(false);
    }
  };

  if (!summary) return null;

  const earnedAwards = summary.awards.filter((a) => a.earned);

  return (
    <div className="space-y-5">
      {/* Athlete Stat Pills */}
      <div className="flex flex-wrap gap-2">
        <span className="px-3 py-1.5 rounded-full bg-card border border-border text-xs font-mono-metric font-bold text-foreground inline-flex items-center gap-1.5">
          <Trophy className="w-3.5 h-3.5 text-[color:var(--brand-accent-text)]" aria-hidden="true" />
          {summary.totals.sessions} Workouts
        </span>
        <span className="px-3 py-1.5 rounded-full bg-card border border-border text-xs font-mono-metric font-bold text-foreground inline-flex items-center gap-1.5">
          <Flame className="w-3.5 h-3.5 text-[color:var(--brand-accent-text)]" aria-hidden="true" />
          {summary.streakDays} Day Streak
        </span>
        <span className="px-3 py-1.5 rounded-full bg-card border border-border text-xs font-mono-metric font-bold text-foreground">
          {summary.totals.tonnes} t Lifted
        </span>
        <span className="px-3 py-1.5 rounded-full bg-[#DBA12C]/15 border border-[#DBA12C]/35 text-xs font-mono-metric font-bold text-[color:var(--brand-accent-text)]">
          Level {summary.level}
        </span>
      </div>

      {/* Medals Shelf Preview */}
      <div className="glass-panel rounded-2xl border border-border/80 p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-sm text-foreground inline-flex items-center gap-2">
            <Award className="w-4 h-4 text-[color:var(--brand-accent-text)]" aria-hidden="true" />
            Medals ({earnedAwards.length}/{summary.awards.length})
          </h3>
          <Link href="/member/progress" className="min-h-[44px] px-2 -mr-2 inline-flex items-center text-xs font-bold text-[color:var(--brand-accent-text)] hover:underline rounded-lg focus-gold">
            See all
          </Link>
        </div>
        {earnedAwards.length === 0 ? (
          <p className="text-xs text-muted-foreground">Complete your first workout to unlock your first medal.</p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {earnedAwards.slice(0, 4).map((a) => (
              <div key={a.id} className="p-3 rounded-xl bg-[#DBA12C]/10 border border-[#DBA12C]/30 text-center space-y-1">
                <Trophy className="w-5 h-5 text-[color:var(--brand-accent-text)] mx-auto" aria-hidden="true" />
                <div className="text-[11px] font-bold text-foreground truncate">{a.title}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Training Preferences */}
      <div className="glass-panel rounded-2xl border border-border/80 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-sm text-foreground inline-flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-[color:var(--brand-accent-text)]" aria-hidden="true" />
            Training Preferences
          </h3>
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleExport()}
            className="min-h-[44px] px-3.5 rounded-lg bg-secondary border border-border text-xs font-bold text-foreground inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 focus-gold"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" /> Backup JSON
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label htmlFor="pref-days" className="text-xs font-semibold text-muted-foreground block mb-1">
              Weekly Goal (days)
            </label>
            <input
              id="pref-days"
              type="number"
              min="1"
              max="7"
              value={effGoalDays}
              onChange={(e) => setWeeklyGoalDays(Math.min(7, Math.max(1, Number(e.target.value) || 1)))}
              className="w-full min-h-[42px] rounded-xl bg-background border border-border px-3 text-sm font-mono-metric text-foreground focus-gold outline-none"
            />
          </div>
          <div>
            <label htmlFor="pref-rest" className="text-xs font-semibold text-muted-foreground block mb-1">
              Default Rest (sec)
            </label>
            <input
              id="pref-rest"
              type="number"
              min="15"
              max="900"
              step="15"
              value={effRest}
              onChange={(e) => setRestDefaultSeconds(Math.min(900, Math.max(15, Number(e.target.value) || 90)))}
              className="w-full min-h-[42px] rounded-xl bg-background border border-border px-3 text-sm font-mono-metric text-foreground focus-gold outline-none"
            />
          </div>
          <div>
            <label htmlFor="pref-gw" className="text-xs font-semibold text-muted-foreground block mb-1">
              Goal Weight (kg)
            </label>
            <input
              id="pref-gw"
              type="number"
              step="0.5"
              value={effGoalWeight}
              onChange={(e) => setGoalWeightKg(e.target.value)}
              placeholder="Optional"
              className="w-full min-h-[42px] rounded-xl bg-background border border-border px-3 text-sm font-mono-metric text-foreground focus-gold outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setPreferredUnit(effUnit === "kg" ? "lb" : "kg")}
              className="min-h-[44px] px-3.5 rounded-xl bg-secondary border border-border text-xs font-bold font-mono-metric text-foreground focus-gold"
            >
              Unit: {effUnit.toUpperCase()}
            </button>
            <button
              type="button"
              onClick={() => setEffortMode(effEffort === "RIR" ? "RPE" : "RIR")}
              className="min-h-[44px] px-3.5 rounded-xl bg-secondary border border-border text-xs font-bold font-mono-metric text-foreground focus-gold"
            >
              Effort: {effEffort}
            </button>
          </div>
          <button
            type="button"
            disabled={saveMutation.isPending}
            onClick={() => saveMutation.mutate()}
            className="min-h-[44px] px-4 rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] text-xs font-bold inline-flex items-center gap-1.5 focus-gold"
          >
            {saveMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Save Preferences
          </button>
        </div>

        <div className="border-t border-border/70 pt-4">
          <TimerSoundSettings />
        </div>
      </div>
    </div>
  );
}
