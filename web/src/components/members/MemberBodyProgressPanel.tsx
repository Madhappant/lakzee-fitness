"use client";

import React, { useMemo, useState, useSyncExternalStore } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  Loader2,
  Plus,
  Ruler,
  Scale,
  Trash2,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  deleteMemberProgressEntry,
  fetchMemberProgress,
  logMemberProgress,
} from "@/lib/api/progress";
import type { BodyProgressEntry } from "@/lib/api/types";

type ChartViewKey = "WEIGHT_FAT" | "UPPER_BODY" | "WAIST";

const CHART_VIEWS: ReadonlyArray<{
  key: ChartViewKey;
  label: string;
  primaryName: string;
  primaryUnit: string;
  secondaryName?: string;
  secondaryUnit?: string;
}> = [
  {
    key: "WEIGHT_FAT",
    label: "Weight & Body Fat %",
    primaryName: "Weight (kg)",
    primaryUnit: "kg",
    secondaryName: "Body Fat (%)",
    secondaryUnit: "%",
  },
  {
    key: "UPPER_BODY",
    label: "Upper Body (Chest & Arms)",
    primaryName: "Chest (cm)",
    primaryUnit: "cm",
    secondaryName: "Arms (cm)",
    secondaryUnit: "cm",
  },
  {
    key: "WAIST",
    label: "Waist",
    primaryName: "Waist (cm)",
    primaryUnit: "cm",
  },
];

const emptySubscribe = () => () => {};

function getStoredUserRole(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem("lakzee_user");
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { role?: string };
    return parsed?.role ?? null;
  } catch {
    return null;
  }
}

function formatShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
}

function formatFullDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatSignedDelta(delta: number | null | undefined, unit: string): string | null {
  if (delta === null || delta === undefined || Number.isNaN(delta)) return null;
  if (delta === 0) return `0 ${unit} since start`;
  const sign = delta > 0 ? "+" : "";
  return `${sign}${delta.toFixed(1)} ${unit} since start`;
}

interface ChartPoint extends BodyProgressEntry {
  shortDate: string;
  fullDate: string;
}

interface TooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: ChartPoint }>;
}

function ProgressChartTooltip({ active, payload }: TooltipProps) {
  if (!active || !payload || payload.length === 0 || !payload[0]?.payload) {
    return null;
  }
  const point = payload[0].payload;

  return (
    <div
      data-testid="bp-chart-tooltip"
      className="apple-glass-elevated rounded-xl px-3.5 py-2.5 shadow-2xl text-xs space-y-1.5 max-w-[230px]"
    >
      <p className="font-mono-metric font-bold text-[#F2C14E] border-b border-border/70 pb-1">
        {point.fullDate}
      </p>
      <div className="space-y-1 font-mono-metric text-[11px]">
        <div className="flex items-center justify-between gap-4">
          <span className="text-muted-foreground">Weight</span>
          <span className="font-bold text-[#DBA12C]">{point.weightKg} kg</span>
        </div>
        {point.bodyFatPercent !== null && point.bodyFatPercent !== undefined && (
          <div className="flex items-center justify-between gap-4">
            <span className="text-muted-foreground">Body Fat</span>
            <span className="font-bold text-[#F5F5F7]">{point.bodyFatPercent}%</span>
          </div>
        )}
        {point.bmi !== null && point.bmi !== undefined && (
          <div className="flex items-center justify-between gap-4">
            <span className="text-muted-foreground">BMI</span>
            <span className="font-bold text-[#F5F5F7]">{point.bmi}</span>
          </div>
        )}
        {point.chestCm !== null && point.chestCm !== undefined && (
          <div className="flex items-center justify-between gap-4">
            <span className="text-muted-foreground">Chest</span>
            <span className="font-bold text-[#DBA12C]">{point.chestCm} cm</span>
          </div>
        )}
        {point.armCm !== null && point.armCm !== undefined && (
          <div className="flex items-center justify-between gap-4">
            <span className="text-muted-foreground">Arms</span>
            <span className="font-bold text-[#F5F5F7]">{point.armCm} cm</span>
          </div>
        )}
        {point.waistCm !== null && point.waistCm !== undefined && (
          <div className="flex items-center justify-between gap-4">
            <span className="text-muted-foreground">Waist</span>
            <span className="font-bold text-[#DBA12C]">{point.waistCm} cm</span>
          </div>
        )}
      </div>
      {point.notes && (
        <p className="text-[10px] text-muted-foreground italic border-t border-border/60 pt-1 line-clamp-2">
          {point.notes}
        </p>
      )}
    </div>
  );
}

interface MemberBodyProgressPanelProps {
  memberId: string;
  memberName: string;
  initialHeightCm?: number | null;
}

export function MemberBodyProgressPanel({
  memberId,
  memberName,
  initialHeightCm,
}: MemberBodyProgressPanelProps) {
  const queryClient = useQueryClient();
  const isClient = useSyncExternalStore(emptySubscribe, () => true, () => false);
  const currentUserRole = isClient ? getStoredUserRole() : null;
  const canDeleteEntries =
    currentUserRole === "SUPER_ADMIN" ||
    currentUserRole === "BRANCH_ADMIN" ||
    currentUserRole === "ADMIN";

  const [chartView, setChartView] = useState<ChartViewKey>("WEIGHT_FAT");
  const [isFormOpen, setIsFormOpen] = useState(false);

  const [recordedAt, setRecordedAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [weightKg, setWeightKg] = useState("");
  const [bodyFatPercent, setBodyFatPercent] = useState("");
  const [chestCm, setChestCm] = useState("");
  const [armCm, setArmCm] = useState("");
  const [waistCm, setWaistCm] = useState("");
  const [heightCmInput, setHeightCmInput] = useState(() =>
    initialHeightCm && initialHeightCm > 0 ? String(initialHeightCm) : ""
  );
  const [notes, setNotes] = useState("");
  const [deletingEntryId, setDeletingEntryId] = useState<string | null>(null);

  const { data: progressRes, isLoading, isError } = useQuery({
    queryKey: ["memberProgress", memberId],
    queryFn: () => fetchMemberProgress(memberId),
    enabled: Boolean(memberId),
  });

  const progress = progressRes?.data;
  const entries = useMemo(() => progress?.entries ?? [], [progress?.entries]);
  const summary = progress?.summary;

  const chartData: ChartPoint[] = useMemo(
    () =>
      entries.map((entry) => ({
        ...entry,
        shortDate: formatShortDate(entry.recordedAt),
        fullDate: formatFullDate(entry.recordedAt),
      })),
    [entries]
  );

  const historyNewestFirst = useMemo(() => [...entries].reverse(), [entries]);

  const activeViewMeta = useMemo(
    () => CHART_VIEWS.find((v) => v.key === chartView) ?? CHART_VIEWS[0],
    [chartView]
  );

  const hasChartSeriesData = useMemo(() => {
    if (chartView === "WEIGHT_FAT") {
      return chartData.length > 0;
    }
    if (chartView === "UPPER_BODY") {
      return chartData.some((d) => d.chestCm != null || d.armCm != null);
    }
    return chartData.some((d) => d.waistCm != null);
  }, [chartView, chartData]);

  const hasBodyFatPoints = useMemo(
    () => chartData.some((d) => d.bodyFatPercent != null),
    [chartData]
  );

  const hasChestPoints = useMemo(
    () => chartData.some((d) => d.chestCm != null),
    [chartData]
  );
  const hasArmPoints = useMemo(
    () => chartData.some((d) => d.armCm != null),
    [chartData]
  );

  const logMutation = useMutation({
    mutationFn: () => {
      const parsedWeight = Number(weightKg);
      const parsedFat = bodyFatPercent.trim() ? Number(bodyFatPercent) : undefined;
      const parsedChest = chestCm.trim() ? Number(chestCm) : undefined;
      const parsedArm = armCm.trim() ? Number(armCm) : undefined;
      const parsedWaist = waistCm.trim() ? Number(waistCm) : undefined;
      const parsedHeight = heightCmInput.trim() ? Number(heightCmInput) : undefined;

      return logMemberProgress(memberId, {
        recordedAt: recordedAt ? new Date(`${recordedAt}T10:00:00`).toISOString() : undefined,
        weightKg: parsedWeight,
        bodyFatPercent: parsedFat,
        chestCm: parsedChest,
        armCm: parsedArm,
        waistCm: parsedWaist,
        heightCm: parsedHeight,
        notes: notes.trim() || undefined,
      });
    },
    onSuccess: () => {
      toast.success(`Logged body measurement for ${memberName}`);
      queryClient.invalidateQueries({ queryKey: ["memberProgress", memberId] });
      queryClient.invalidateQueries({ queryKey: ["members"] });
      setWeightKg("");
      setBodyFatPercent("");
      setChestCm("");
      setArmCm("");
      setWaistCm("");
      setNotes("");
      setIsFormOpen(false);
    },
    onError: (err: Error) => {
      toast.error(err.message || "Failed to log measurement");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (entryId: string) => deleteMemberProgressEntry(memberId, entryId),
    onMutate: (entryId) => setDeletingEntryId(entryId),
    onSuccess: () => {
      toast.success("Measurement entry removed");
      queryClient.invalidateQueries({ queryKey: ["memberProgress", memberId] });
      queryClient.invalidateQueries({ queryKey: ["members"] });
    },
    onError: (err: Error) => {
      toast.error(err.message || "Failed to delete measurement entry");
    },
    onSettled: () => setDeletingEntryId(null),
  });

  const handleLogSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const w = Number(weightKg);
    if (!Number.isFinite(w) || w < 20 || w > 350) {
      toast.error("Please enter a valid weight between 20 and 350 kg.");
      return;
    }
    if (bodyFatPercent.trim()) {
      const bf = Number(bodyFatPercent);
      if (!Number.isFinite(bf) || bf < 3 || bf > 60) {
        toast.error("Body Fat % must be between 3 and 60.");
        return;
      }
    }
    logMutation.mutate();
  };

  const summaryCards = [
    {
      label: "Weight",
      value: summary?.weightKg != null ? `${summary.weightKg}` : "—",
      unit: summary?.weightKg != null ? "kg" : "",
      delta: formatSignedDelta(summary?.weightChange, "kg"),
    },
    {
      label: "Body Fat",
      value: summary?.bodyFatPercent != null ? `${summary.bodyFatPercent}` : "—",
      unit: summary?.bodyFatPercent != null ? "%" : "",
      delta: formatSignedDelta(summary?.bodyFatChange, "%"),
    },
    {
      label: "BMI",
      value: summary?.bmi != null ? `${summary.bmi}` : "—",
      unit: "",
      delta:
        formatSignedDelta(summary?.bmiChange, "") ??
        (summary?.heightCm ? `Height ${summary.heightCm} cm` : "Add height cm"),
    },
    {
      label: "Chest",
      value: summary?.chestCm != null ? `${summary.chestCm}` : "—",
      unit: summary?.chestCm != null ? "cm" : "",
      delta: formatSignedDelta(summary?.chestChange, "cm"),
    },
    {
      label: "Arms",
      value: summary?.armCm != null ? `${summary.armCm}` : "—",
      unit: summary?.armCm != null ? "cm" : "",
      delta: formatSignedDelta(summary?.armChange, "cm"),
    },
    {
      label: "Waist",
      value: summary?.waistCm != null ? `${summary.waistCm}` : "—",
      unit: summary?.waistCm != null ? "cm" : "",
      delta: formatSignedDelta(summary?.waistChange, "cm"),
    },
  ];

  return (
    <div className="mt-5 space-y-5">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <p className="font-mono-metric text-[10px] uppercase tracking-widest text-muted-foreground">
            Transformation Telemetry
          </p>
          <p className="font-display text-base font-bold text-foreground truncate">
            {summary?.totalEntries
              ? `${summary.totalEntries} ${summary.totalEntries === 1 ? "Entry" : "Entries"} Logged`
              : "Measurement Analytics"}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsFormOpen((prev) => !prev)}
          className="touch-target shrink-0 px-3.5 py-2 rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] text-xs font-bold inline-flex items-center gap-1.5 gold-glow-sm focus-gold transition-colors"
        >
          {isFormOpen ? (
            <>
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              Close Form
            </>
          ) : (
            <>
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              + Log Progress
            </>
          )}
        </button>
      </div>

      {/* Compact Apple Glass Quick Log Form */}
      {isFormOpen && (
        <form
          onSubmit={handleLogSubmit}
          aria-label="Log body measurement entry"
          className="apple-glass rounded-2xl p-4 space-y-3 border border-[#DBA12C]/35"
        >
          <div className="flex items-center justify-between border-b border-border/70 pb-2">
            <span className="font-mono-metric text-[11px] font-bold uppercase tracking-wider text-[#F2C14E]">
              New Body Measurement
            </span>
            <span className="font-mono-metric text-[10px] text-muted-foreground">
              Weight required
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <div className="space-y-1">
              <label
                htmlFor="bp-date"
                className="font-mono-metric text-[10px] uppercase tracking-wider text-muted-foreground block"
              >
                Date
              </label>
              <input
                id="bp-date"
                type="date"
                value={recordedAt}
                onChange={(e) => setRecordedAt(e.target.value)}
                className="w-full h-10 rounded-xl bg-background/80 border border-border px-2.5 font-mono-metric text-xs text-foreground focus:border-[#DBA12C] focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="bp-weight"
                className="font-mono-metric text-[10px] uppercase tracking-wider text-muted-foreground block"
              >
                Weight (kg) *
              </label>
              <input
                id="bp-weight"
                type="number"
                step="0.1"
                min="20"
                max="350"
                required
                placeholder="e.g. 76.4"
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value)}
                className="w-full h-10 rounded-xl bg-background/80 border border-border px-2.5 font-mono-metric text-xs text-foreground focus:border-[#DBA12C] focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="bp-bodyfat"
                className="font-mono-metric text-[10px] uppercase tracking-wider text-muted-foreground block"
              >
                Body Fat (%)
              </label>
              <input
                id="bp-bodyfat"
                type="number"
                step="0.1"
                min="3"
                max="60"
                placeholder="3–60"
                value={bodyFatPercent}
                onChange={(e) => setBodyFatPercent(e.target.value)}
                className="w-full h-10 rounded-xl bg-background/80 border border-border px-2.5 font-mono-metric text-xs text-foreground focus:border-[#DBA12C] focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="bp-chest"
                className="font-mono-metric text-[10px] uppercase tracking-wider text-muted-foreground block"
              >
                Chest (cm)
              </label>
              <input
                id="bp-chest"
                type="number"
                step="0.1"
                min="30"
                max="250"
                placeholder="e.g. 101.5"
                value={chestCm}
                onChange={(e) => setChestCm(e.target.value)}
                className="w-full h-10 rounded-xl bg-background/80 border border-border px-2.5 font-mono-metric text-xs text-foreground focus:border-[#DBA12C] focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="bp-arms"
                className="font-mono-metric text-[10px] uppercase tracking-wider text-muted-foreground block"
              >
                Arms (cm)
              </label>
              <input
                id="bp-arms"
                type="number"
                step="0.1"
                min="12"
                max="100"
                placeholder="e.g. 37.5"
                value={armCm}
                onChange={(e) => setArmCm(e.target.value)}
                className="w-full h-10 rounded-xl bg-background/80 border border-border px-2.5 font-mono-metric text-xs text-foreground focus:border-[#DBA12C] focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="bp-waist"
                className="font-mono-metric text-[10px] uppercase tracking-wider text-muted-foreground block"
              >
                Waist (cm)
              </label>
              <input
                id="bp-waist"
                type="number"
                step="0.1"
                min="35"
                max="250"
                placeholder="e.g. 84.0"
                value={waistCm}
                onChange={(e) => setWaistCm(e.target.value)}
                className="w-full h-10 rounded-xl bg-background/80 border border-border px-2.5 font-mono-metric text-xs text-foreground focus:border-[#DBA12C] focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="bp-height"
                className="font-mono-metric text-[10px] uppercase tracking-wider text-muted-foreground block"
              >
                Height (cm)
              </label>
              <input
                id="bp-height"
                type="number"
                step="0.1"
                min="50"
                max="280"
                placeholder={summary?.heightCm ? String(summary.heightCm) : "For BMI"}
                value={heightCmInput}
                onChange={(e) => setHeightCmInput(e.target.value)}
                className="w-full h-10 rounded-xl bg-background/80 border border-border px-2.5 font-mono-metric text-xs text-foreground focus:border-[#DBA12C] focus:outline-none"
              />
            </div>

            <div className="space-y-1 col-span-2">
              <label
                htmlFor="bp-notes"
                className="font-mono-metric text-[10px] uppercase tracking-wider text-muted-foreground block"
              >
                Coaching Notes
              </label>
              <input
                id="bp-notes"
                type="text"
                maxLength={500}
                placeholder="e.g. End of 4-week lean phase"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full h-10 rounded-xl bg-background/80 border border-border px-3 text-xs text-foreground focus:border-[#DBA12C] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setIsFormOpen(false)}
              className="touch-target px-3.5 py-2 rounded-xl border border-border bg-secondary/70 text-foreground text-xs font-semibold hover:bg-secondary focus-gold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={logMutation.isPending}
              className="touch-target inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] text-xs font-bold gold-glow-sm disabled:opacity-50 focus-gold"
            >
              {logMutation.isPending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Scale className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              Save Measurement
            </button>
          </div>
        </form>
      )}

      {isLoading ? (
        <div className="py-12 flex items-center justify-center gap-2 text-muted-foreground text-xs">
          <Loader2 className="w-4 h-4 animate-spin text-[#DBA12C]" aria-hidden="true" />
          <span>Loading body measurement analytics...</span>
        </div>
      ) : isError ? (
        <div className="rounded-2xl border border-[#EF4444]/30 bg-[#EF4444]/[0.14] p-4 text-xs text-[#EF4444]">
          Unable to load body progress history right now.
        </div>
      ) : (
        <>
          {/* Top Metric Summary Cards (Apple Glass Bento Strip) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {summaryCards.map((card) => (
              <div
                key={card.label}
                className="apple-glass rounded-2xl p-3 space-y-1 min-w-0"
              >
                <p className="font-mono-metric text-[10px] uppercase tracking-wider text-muted-foreground truncate">
                  {card.label}
                </p>
                <p className="font-mono-metric text-lg font-bold text-foreground truncate">
                  {card.value}
                  {card.unit && (
                    <span className="text-[11px] font-medium text-[#F2C14E] ml-1">
                      {card.unit}
                    </span>
                  )}
                </p>
                <p className="font-mono-metric text-[10px] text-muted-foreground truncate">
                  {card.delta ?? (summary?.totalEntries === 1 ? "Baseline logged" : "No logs yet")}
                </p>
              </div>
            ))}
          </div>

          {/* Interactive Progress Chart Card */}
          <div className="apple-glass rounded-2xl p-3.5 sm:p-4 space-y-3 overflow-hidden">
            {/* Metric Filter Pills */}
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Progress chart metrics">
              {CHART_VIEWS.map((view) => {
                const active = chartView === view.key;
                return (
                  <button
                    key={view.key}
                    type="button"
                    onClick={() => setChartView(view.key)}
                    className={`px-2.5 py-1.5 rounded-full text-[11px] font-semibold border transition-colors focus-gold ${
                      active
                        ? "bg-[#DBA12C] text-[#0A0A0C] border-[#DBA12C]"
                        : "bg-secondary/60 text-muted-foreground border-border hover:text-foreground"
                    }`}
                  >
                    {view.label}
                  </button>
                );
              })}
            </div>

            {/* Clean HTML Legend Row (Prevents Mobile SVG Overlap) */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-3 font-mono-metric">
                <span className="inline-flex items-center gap-1.5 text-foreground/90">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#DBA12C]" aria-hidden="true" />
                  {activeViewMeta.primaryName}
                </span>
                {activeViewMeta.secondaryName && (
                  <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#F5F5F7]" aria-hidden="true" />
                    {activeViewMeta.secondaryName}
                  </span>
                )}
              </div>
              {summary?.vsPrevious?.weightChange != null && chartView === "WEIGHT_FAT" && (
                <span className="font-mono-metric text-[10px] text-muted-foreground inline-flex items-center gap-1">
                  {summary.vsPrevious.weightChange < 0 ? (
                    <TrendingDown className="w-3 h-3 text-[#DBA12C]" aria-hidden="true" />
                  ) : (
                    <TrendingUp className="w-3 h-3 text-[#DBA12C]" aria-hidden="true" />
                  )}
                  Last check: {summary.vsPrevious.weightChange > 0 ? "+" : ""}
                  {summary.vsPrevious.weightChange} kg
                </span>
              )}
            </div>

            {/* Responsive Chart Surface */}
            <div className="w-full h-[225px] sm:h-[250px] min-w-0">
              {!hasChartSeriesData ? (
                <div className="h-full rounded-xl border border-dashed border-border flex flex-col items-center justify-center p-4 text-center text-muted-foreground gap-2">
                  <Activity className="w-7 h-7 text-[#DBA12C]/65" aria-hidden="true" />
                  <p className="text-xs font-medium text-foreground">
                    No {activeViewMeta.label.toLowerCase()} readings logged yet
                  </p>
                  <p className="text-[11px] text-muted-foreground max-w-[260px]">
                    Click &ldquo;+ Log Progress&rdquo; to record dated measurements and visualize trends here.
                  </p>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart
                    data={chartData}
                    margin={{ top: 10, right: chartView === "WEIGHT_FAT" && hasBodyFatPoints ? 4 : 8, left: 0, bottom: 4 }}
                  >
                    <defs>
                      <linearGradient id={`progressGoldFill-${memberId}`} x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#DBA12C" stopOpacity={0.34} />
                        <stop offset="95%" stopColor="#F2C14E" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke="rgba(245, 245, 247, 0.08)"
                      vertical={false}
                    />
                    <XAxis
                      dataKey="shortDate"
                      stroke="rgba(245, 245, 247, 0.55)"
                      fontSize={10}
                      fontFamily="var(--font-mono)"
                      tickLine={false}
                      axisLine={false}
                      minTickGap={22}
                      interval="preserveStartEnd"
                    />
                    <YAxis
                      yAxisId="left"
                      width={36}
                      stroke="rgba(245, 245, 247, 0.65)"
                      fontSize={10}
                      fontFamily="var(--font-mono)"
                      tickLine={false}
                      axisLine={false}
                      domain={["auto", "auto"]}
                    />
                    {chartView === "WEIGHT_FAT" && hasBodyFatPoints && (
                      <YAxis
                        yAxisId="right"
                        orientation="right"
                        width={34}
                        stroke="rgba(245, 245, 247, 0.5)"
                        fontSize={10}
                        fontFamily="var(--font-mono)"
                        tickLine={false}
                        axisLine={false}
                        domain={["auto", "auto"]}
                        tickFormatter={(v) => `${v}%`}
                      />
                    )}
                    <Tooltip
                      content={<ProgressChartTooltip />}
                      cursor={{ stroke: "rgba(219, 161, 44, 0.35)", strokeWidth: 1 }}
                    />

                    {chartView === "WEIGHT_FAT" && (
                      <>
                        <Area
                          yAxisId="left"
                          type="monotone"
                          dataKey="weightKg"
                          name="Weight (kg)"
                          stroke="#DBA12C"
                          strokeWidth={2.5}
                          fillOpacity={1}
                          fill={`url(#progressGoldFill-${memberId})`}
                          dot={{ r: 3.5, fill: "#DBA12C", stroke: "#0A0A0C", strokeWidth: 1.5 }}
                          activeDot={{ r: 5, fill: "#F2C14E", stroke: "#0A0A0C", strokeWidth: 2 }}
                          isAnimationActive={false}
                        />
                        {hasBodyFatPoints && (
                          <Line
                            yAxisId="right"
                            type="monotone"
                            dataKey="bodyFatPercent"
                            name="Body Fat (%)"
                            stroke="#F5F5F7"
                            strokeWidth={2}
                            connectNulls
                            dot={{ r: 3, fill: "#F5F5F7", stroke: "#0A0A0C", strokeWidth: 1.5 }}
                            activeDot={{ r: 4.5, fill: "#F5F5F7", stroke: "#0A0A0C", strokeWidth: 1.5 }}
                            isAnimationActive={false}
                          />
                        )}
                      </>
                    )}

                    {chartView === "UPPER_BODY" && (
                      <>
                        {hasChestPoints && (
                          <Area
                            yAxisId="left"
                            type="monotone"
                            dataKey="chestCm"
                            name="Chest (cm)"
                            stroke="#DBA12C"
                            strokeWidth={2.5}
                            connectNulls
                            fillOpacity={1}
                            fill={`url(#progressGoldFill-${memberId})`}
                            dot={{ r: 3.5, fill: "#DBA12C", stroke: "#0A0A0C", strokeWidth: 1.5 }}
                            activeDot={{ r: 5, fill: "#F2C14E", stroke: "#0A0A0C", strokeWidth: 2 }}
                            isAnimationActive={false}
                          />
                        )}
                        {hasArmPoints && (
                          <Line
                            yAxisId="left"
                            type="monotone"
                            dataKey="armCm"
                            name="Arms (cm)"
                            stroke="#F5F5F7"
                            strokeWidth={2}
                            connectNulls
                            dot={{ r: 3, fill: "#F5F5F7", stroke: "#0A0A0C", strokeWidth: 1.5 }}
                            activeDot={{ r: 4.5, fill: "#F5F5F7", stroke: "#0A0A0C", strokeWidth: 1.5 }}
                            isAnimationActive={false}
                          />
                        )}
                      </>
                    )}

                    {chartView === "WAIST" && (
                      <Area
                        yAxisId="left"
                        type="monotone"
                        dataKey="waistCm"
                        name="Waist (cm)"
                        stroke="#DBA12C"
                        strokeWidth={2.5}
                        connectNulls
                        fillOpacity={1}
                        fill={`url(#progressGoldFill-${memberId})`}
                        dot={{ r: 3.5, fill: "#DBA12C", stroke: "#0A0A0C", strokeWidth: 1.5 }}
                        activeDot={{ r: 5, fill: "#F2C14E", stroke: "#0A0A0C", strokeWidth: 2 }}
                        isAnimationActive={false}
                      />
                    )}
                  </ComposedChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* Measurement History List (Newest First) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="font-mono-metric text-[10px] uppercase tracking-widest text-muted-foreground flex items-center gap-1.5">
                <Ruler className="w-3.5 h-3.5 text-[#DBA12C]" aria-hidden="true" />
                Measurement History (Newest First)
              </p>
            </div>

            {historyNewestFirst.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border bg-secondary/20 p-5 text-center text-xs text-muted-foreground">
                No measurement records yet. Log the first check-in to start tracking progress.
              </div>
            ) : (
              <div className="space-y-2">
                {historyNewestFirst.map((entry) => (
                  <div
                    key={entry.id}
                    className="rounded-2xl border border-border bg-secondary/35 p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span
                          data-testid="bp-history-date"
                          className="font-mono-metric text-xs font-bold text-[#F2C14E]"
                        >
                          {formatFullDate(entry.recordedAt)}
                        </span>
                        <span className="font-mono-metric text-xs font-bold px-2 py-0.5 rounded-full bg-[#DBA12C]/15 border border-[#DBA12C]/30 text-[#F2C14E]">
                          {entry.weightKg} kg
                        </span>
                        {entry.bmi != null && (
                          <span className="font-mono-metric text-[10px] px-2 py-0.5 rounded-full bg-secondary border border-border text-muted-foreground">
                            BMI {entry.bmi}
                          </span>
                        )}
                      </div>

                      {canDeleteEntries && (
                        <button
                          type="button"
                          disabled={deletingEntryId === entry.id}
                          onClick={() => deleteMutation.mutate(entry.id)}
                          className="p-1.5 rounded-lg text-muted-foreground hover:text-[#EF4444] hover:bg-[#EF4444]/[0.14] transition-colors focus-gold disabled:opacity-50 shrink-0"
                          title="Delete measurement entry"
                          aria-label={`Delete measurement from ${formatFullDate(entry.recordedAt)}`}
                        >
                          {deletingEntryId === entry.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-1.5 font-mono-metric text-[11px] text-foreground/85">
                      {entry.bodyFatPercent != null && (
                        <span className="px-2 py-0.5 rounded-md bg-background/60 border border-border">
                          BF {entry.bodyFatPercent}%
                        </span>
                      )}
                      {entry.chestCm != null && (
                        <span className="px-2 py-0.5 rounded-md bg-background/60 border border-border">
                          Chest {entry.chestCm} cm
                        </span>
                      )}
                      {entry.armCm != null && (
                        <span className="px-2 py-0.5 rounded-md bg-background/60 border border-border">
                          Arms {entry.armCm} cm
                        </span>
                      )}
                      {entry.waistCm != null && (
                        <span className="px-2 py-0.5 rounded-md bg-background/60 border border-border">
                          Waist {entry.waistCm} cm
                        </span>
                      )}
                    </div>

                    {entry.notes && (
                      <p className="text-xs text-muted-foreground italic">{entry.notes}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
