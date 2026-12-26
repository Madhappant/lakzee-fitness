"use client";

import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Area,
  AreaChart,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Award,
  Download,
  Flame,
  Loader2,
  Plus,
  Scale,
  TrendingDown,
  TrendingUp,
  Trophy,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  downloadMyTrainingBackup,
  fetchMyPortalSummary,
  logMyBodyProgress,
} from "@/lib/api/member-portal";
import BodyMap from "@/components/BodyMap";
import { MUSCLE_NAME } from "@/data/muscles";

type MapMode = "VOLUME" | "RECOVERY" | "UNTRAINED";

export default function MemberProgressPage() {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["myPortalSummary"],
    queryFn: fetchMyPortalSummary,
  });

  const [mapMode, setMapMode] = useState<MapMode>("VOLUME");
  const [isLogOpen, setIsLogOpen] = useState(false);
  const [weightKg, setWeightKg] = useState("");
  const [waistCm, setWaistCm] = useState("");
  const [bodyFat, setBodyFat] = useState("");
  const [exporting, setExporting] = useState(false);

  const logMutation = useMutation({
    mutationFn: () =>
      logMyBodyProgress({
        weightKg: Number(weightKg),
        waistCm: waistCm ? Number(waistCm) : undefined,
        bodyFatPercent: bodyFat ? Number(bodyFat) : undefined,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["myPortalSummary"] });
      setIsLogOpen(false);
      setWeightKg("");
      setWaistCm("");
      setBodyFat("");
      toast.success("Measurement saved");
    },
    onError: (err: Error) => toast.error(err.message || "Could not save measurement"),
  });

  const summary = data?.data;

  const highlightedMuscles = useMemo(() => {
    if (!summary) return [];
    if (mapMode === "UNTRAINED") return summary.muscles.untrained;
    if (mapMode === "RECOVERY") {
      return Object.entries(summary.muscles.recovery)
        .filter(([, info]) => info.state === "fatigued" || info.state === "recovering")
        .map(([slug]) => slug);
    }
    return Object.entries(summary.muscles.volume30d)
      .filter(([, sets]) => sets > 0)
      .map(([slug]) => slug);
  }, [summary, mapMode]);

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
      toast.success("Training backup downloaded");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Export failed");
    } finally {
      setExporting(false);
    }
  };

  if (isLoading || !summary) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <Loader2 className="w-8 h-8 animate-spin text-[color:var(--brand-accent-text)]" aria-hidden="true" />
      </div>
    );
  }

  const earnedCount = summary.awards.filter((a) => a.earned).length;
  const deltaPositive = summary.volume30d.deltaPct >= 0;

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-10">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-black text-foreground">Progress</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            Level {summary.level} · {summary.xp.toLocaleString("en-IN")} XP · {earnedCount}/{summary.awards.length} medals
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsLogOpen(true)}
            className="min-h-[44px] px-4 rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] text-xs font-bold inline-flex items-center gap-1.5 focus-gold"
          >
            <Plus className="w-4 h-4" aria-hidden="true" /> Log Weight
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleExport()}
            className="min-h-[44px] px-3.5 rounded-xl bg-secondary border border-border text-foreground text-xs font-bold inline-flex items-center gap-1.5 focus-gold"
          >
            <Download className="w-4 h-4" aria-hidden="true" /> Export
          </button>
        </div>
      </div>

      {/* Sparkline Row: Volume 30D + Weight */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="glass-panel rounded-3xl border border-border/80 p-5 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-mono-metric font-bold uppercase tracking-wider text-muted-foreground">
            <span>Volume · 30D</span>
            <span className={deltaPositive ? "text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-0.5" : "text-rose-600 dark:text-rose-400 inline-flex items-center gap-0.5"}>
              {deltaPositive ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
              {deltaPositive ? "+" : ""}
              {summary.volume30d.deltaPct}%
            </span>
          </div>
          <div className="font-display text-3xl font-black font-mono-metric text-foreground">
            {summary.volume30d.tonnes}
            <span className="text-sm font-normal text-muted-foreground ml-1">t</span>
          </div>
          <div className="h-16">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={summary.volume30d.sparkline}>
                <Area type="monotone" dataKey="volumeKg" stroke="#DBA12C" strokeWidth={2.5} fill="#DBA12C" fillOpacity={0.18} />
                <Tooltip
                  contentStyle={{
                    background: "var(--popover)",
                    borderColor: "var(--border)",
                    color: "var(--popover-foreground)",
                    borderRadius: 12,
                    fontSize: 12,
                  }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="glass-panel rounded-3xl border border-border/80 p-5 space-y-2">
          <div className="flex items-center justify-between text-[11px] font-mono-metric font-bold uppercase tracking-wider text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <Scale className="w-3.5 h-3.5 text-[color:var(--brand-accent-text)]" aria-hidden="true" />
              Weight
            </span>
            {summary.weightTrend.goalWeightKg && (
              <span>Goal {summary.weightTrend.goalWeightKg} kg</span>
            )}
          </div>
          <div className="font-display text-3xl font-black font-mono-metric text-foreground">
            {summary.weightTrend.latestWeightKg ?? "—"}
            {summary.weightTrend.latestWeightKg ? (
              <span className="text-sm font-normal text-muted-foreground ml-1">kg</span>
            ) : null}
          </div>
          <div className="h-16">
            {summary.weightTrend.series.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={summary.weightTrend.series}>
                  <XAxis dataKey="date" hide />
                  <YAxis domain={["dataMin - 1", "dataMax + 1"]} hide />
                  <Line type="monotone" dataKey="weightKg" stroke="#DBA12C" strokeWidth={2.5} dot={{ r: 3, fill: "#F2C14E" }} />
                  <Tooltip
                    contentStyle={{
                      background: "var(--popover)",
                      borderColor: "var(--border)",
                      color: "var(--popover-foreground)",
                      borderRadius: 12,
                      fontSize: 12,
                    }}
                  />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <p className="text-xs text-muted-foreground pt-4">Tap Log Weight to start tracking your trend.</p>
            )}
          </div>
        </div>
      </div>

      {/* 12-Week Consistency Heatmap */}
      <div className="glass-panel rounded-3xl border border-border/80 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-mono-metric font-bold uppercase tracking-[0.18em] text-muted-foreground">
            Consistency · 12 Weeks
          </h2>
          <div className="inline-flex items-center gap-1.5 text-xs font-mono-metric font-bold text-foreground">
            <Flame className="w-4 h-4 text-[color:var(--brand-accent-text)] fill-current" aria-hidden="true" />
            {summary.streakDays}-day streak
          </div>
        </div>

        <div className="grid grid-cols-12 gap-1.5 max-w-[440px] mx-auto">
          {summary.heatmap.map((cell) => (
            <div
              key={cell.date}
              title={`${cell.date}${cell.active ? ` · ${cell.volumeKg} kg` : " · Rest"}`}
              className={`aspect-square rounded-md border border-transparent transition-colors ${
                cell.level === 0
                  ? "bg-muted/45"
                  : cell.level === 1
                    ? "bg-[#DBA12C]/25"
                    : cell.level === 2
                      ? "bg-[#DBA12C]/50"
                      : cell.level === 3
                        ? "bg-[#DBA12C]/80"
                        : "bg-[#F2C14E]"
              }`}
            />
          ))}
        </div>

        <div className="flex items-center justify-between text-[11px] font-mono-metric text-muted-foreground">
          <span>{summary.thisWeek.daysTrained} of {summary.thisWeek.weeklyGoalDays} this week</span>
          <div className="flex items-center gap-1">
            <span>Less</span>
            <span className="w-2.5 h-2.5 rounded-sm bg-muted/45" />
            <span className="w-2.5 h-2.5 rounded-sm bg-[#DBA12C]/35" />
            <span className="w-2.5 h-2.5 rounded-sm bg-[#DBA12C]/75" />
            <span className="w-2.5 h-2.5 rounded-sm bg-[#F2C14E]" />
            <span>More</span>
          </div>
        </div>
      </div>

      {/* 4 All-Time Tiles */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        {[
          { label: "Sessions", value: summary.totals.sessions, unit: "" },
          { label: "Sets", value: summary.totals.sets, unit: "" },
          { label: "Time", value: summary.totals.hours, unit: "h" },
          { label: "Lifted", value: summary.totals.tonnes, unit: "t" },
        ].map((tile) => (
          <div key={tile.label} className="glass-panel rounded-2xl border border-border/80 p-4">
            <p className="font-mono-metric text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
              {tile.label}
            </p>
            <p className="font-display text-2xl sm:text-3xl font-black font-mono-metric text-foreground mt-1">
              {tile.value}
              {tile.unit && <span className="text-xs font-normal text-muted-foreground ml-1">{tile.unit}</span>}
            </p>
          </div>
        ))}
      </div>

      {/* 3-Mode Muscle Anatomy Map */}
      <div className="glass-panel rounded-3xl border border-border/80 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display font-extrabold text-lg text-foreground">Muscle Map</h2>
          <div className="flex gap-1 p-1 rounded-xl bg-muted/40 border border-border/60">
            {(["VOLUME", "RECOVERY", "UNTRAINED"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMapMode(m)}
                className={`min-h-[44px] px-3 rounded-lg text-[11px] font-bold capitalize transition-surface focus-gold ${
                  mapMode === m ? "bg-[#DBA12C] text-[#0A0A0C]" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {m.toLowerCase()}
              </button>
            ))}
          </div>
        </div>

        <BodyMap highlightedMuscles={highlightedMuscles} />

        <p className="text-xs text-muted-foreground text-center">
          {mapMode === "VOLUME" && "Muscles trained over the last 30 days."}
          {mapMode === "RECOVERY" && "Muscles currently fatigued or recovering within 72 hours."}
          {mapMode === "UNTRAINED" &&
            (summary.muscles.untrained.length > 0
              ? `Missed in the last 14 days: ${summary.muscles.untrained.map((s) => MUSCLE_NAME[s] || s).join(", ")}`
              : "Every major muscle group was trained in the last 14 days.")}
        </p>
      </div>

      {/* Awards / Medals Grid */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display font-extrabold text-lg text-foreground inline-flex items-center gap-2">
            <Award className="w-5 h-5 text-[color:var(--brand-accent-text)]" aria-hidden="true" />
            Medals &amp; Milestones
          </h2>
          <span className="font-mono-metric text-xs text-muted-foreground">
            {earnedCount} / {summary.awards.length} unlocked
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {summary.awards.map((award) => {
            const pct = award.target > 0 ? Math.min(100, Math.round((award.progress / award.target) * 100)) : 0;
            return (
              <div
                key={award.id}
                className={`glass-panel p-4 rounded-2xl border space-y-2 ${
                  award.earned ? "border-[#DBA12C]/50 bg-[#DBA12C]/8" : "border-border/60 opacity-80"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-mono-metric font-bold uppercase tracking-wider text-[color:var(--brand-accent-text)]">
                      {award.tier}
                    </div>
                    <h3 className="font-bold text-sm text-foreground">{award.title}</h3>
                    <p className="text-[11px] text-muted-foreground mt-0.5">{award.description}</p>
                  </div>
                  <Trophy
                    className={`w-5 h-5 shrink-0 ${
                      award.earned ? "text-[color:var(--brand-accent-text)]" : "text-muted-foreground/35"
                    }`}
                    aria-hidden="true"
                  />
                </div>
                <div className="w-full h-1.5 rounded-full bg-muted/60 overflow-hidden">
                  <div
                    className="h-full bg-[#DBA12C] transition-all duration-300"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Log Weight Modal */}
      {isLogOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Log Body Weight"
          className="fixed inset-0 z-50 bg-[#0A0A0C]/75 backdrop-blur-md flex items-center justify-center p-4 safe-modal"
        >
          <div className="apple-glass-elevated w-full max-w-sm rounded-3xl border border-border/80 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg text-foreground">Log Measurement</h3>
              <button
                type="button"
                onClick={() => setIsLogOpen(false)}
                aria-label="Close measurement modal"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-muted-foreground hover:text-foreground"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label htmlFor="self-weight" className="text-xs font-bold text-foreground block mb-1">
                  Weight (kg) *
                </label>
                <input
                  id="self-weight"
                  type="number"
                  step="0.1"
                  value={weightKg}
                  onChange={(e) => setWeightKg(e.target.value)}
                  placeholder="74.5"
                  className="w-full min-h-[44px] rounded-xl bg-background border border-border px-3 text-sm text-foreground focus-gold outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="self-waist" className="text-xs font-bold text-foreground block mb-1">
                    Waist (cm)
                  </label>
                  <input
                    id="self-waist"
                    type="number"
                    step="0.1"
                    value={waistCm}
                    onChange={(e) => setWaistCm(e.target.value)}
                    placeholder="82"
                    className="w-full min-h-[44px] rounded-xl bg-background border border-border px-3 text-sm text-foreground focus-gold outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="self-bf" className="text-xs font-bold text-foreground block mb-1">
                    Body Fat (%)
                  </label>
                  <input
                    id="self-bf"
                    type="number"
                    step="0.1"
                    value={bodyFat}
                    onChange={(e) => setBodyFat(e.target.value)}
                    placeholder="16"
                    className="w-full min-h-[44px] rounded-xl bg-background border border-border px-3 text-sm text-foreground focus-gold outline-none"
                  />
                </div>
              </div>
            </div>
            <button
              type="button"
              disabled={!weightKg || logMutation.isPending}
              onClick={() => logMutation.mutate()}
              className="w-full min-h-[44px] rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] text-xs font-bold disabled:opacity-50"
            >
              {logMutation.isPending ? "Saving..." : "Save Measurement"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
