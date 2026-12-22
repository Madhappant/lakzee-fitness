"use client";

import React, { useMemo } from "react";
import { Award, Flame, Timer, Trophy, TrendingUp } from "lucide-react";
import type { ExercisePersonalRecord, WorkoutWeightUnit } from "@/lib/api/types";
import {
  estimate1RM,
  formatDuration,
  fromKg,
  RECORD_TYPE_LABELS,
} from "@/lib/fitness/workout-helpers";

interface PersonalRecordsPanelProps {
  records: ExercisePersonalRecord[];
  unit?: WorkoutWeightUnit;
  isLoading?: boolean;
}

export function PersonalRecordsPanel({
  records,
  unit = "kg",
  isLoading = false,
}: PersonalRecordsPanelProps) {
  const grouped = useMemo(() => {
    const map = new Map<
      string,
      { exerciseName: string; exerciseKey: string; items: ExercisePersonalRecord[]; latestAt: string }
    >();
    for (const r of records) {
      const existing = map.get(r.exerciseKey);
      if (existing) {
        existing.items.push(r);
        if (new Date(r.achievedAt) > new Date(existing.latestAt)) {
          existing.latestAt = r.achievedAt;
        }
      } else {
        map.set(r.exerciseKey, {
          exerciseName: r.exerciseName,
          exerciseKey: r.exerciseKey,
          items: [r],
          latestAt: r.achievedAt,
        });
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => new Date(b.latestAt).getTime() - new Date(a.latestAt).getTime()
    );
  }, [records]);

  if (isLoading) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-32 rounded-2xl bg-muted/40 animate-pulse border border-border/50" />
        ))}
      </div>
    );
  }

  if (grouped.length === 0) {
    return (
      <div className="glass-panel p-10 text-center rounded-3xl border border-border/70">
        <Trophy className="w-12 h-12 text-muted-foreground/40 mx-auto mb-3" aria-hidden="true" />
        <h3 className="text-lg font-bold text-foreground">No Personal Records Yet</h3>
        <p className="text-sm text-muted-foreground max-w-md mx-auto mt-1">
          Complete and save your first live workout to start tracking best lifts, estimated 1RM spreads, volume, and hold records.
        </p>
      </div>
    );
  }

  const formatRecordValue = (rec: ExercisePersonalRecord) => {
    if (rec.recordType === "BEST_TIME") {
      return formatDuration(rec.value);
    }
    if (rec.recordType === "BEST_REPS") {
      return `${Math.round(rec.value)} reps`;
    }
    if (rec.recordType === "BEST_VOLUME") {
      return `${fromKg(rec.value, unit).toLocaleString("en-IN")} ${unit}`;
    }
    return `${fromKg(rec.value, unit)} ${unit}`;
  };

  const iconFor = (type: ExercisePersonalRecord["recordType"]) => {
    switch (type) {
      case "BEST_1RM":
        return <TrendingUp className="w-3.5 h-3.5" aria-hidden="true" />;
      case "BEST_VOLUME":
        return <Flame className="w-3.5 h-3.5" aria-hidden="true" />;
      case "BEST_TIME":
        return <Timer className="w-3.5 h-3.5" aria-hidden="true" />;
      case "BEST_REPS":
        return <Award className="w-3.5 h-3.5" aria-hidden="true" />;
      default:
        return <Trophy className="w-3.5 h-3.5" aria-hidden="true" />;
    }
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      {grouped.map((group) => {
        const best1rmRec = group.items.find((i) => i.recordType === "BEST_1RM");
        const spread =
          best1rmRec?.weightKg && best1rmRec?.reps
            ? estimate1RM(best1rmRec.weightKg, best1rmRec.reps)
            : null;
        return (
          <div
            key={group.exerciseKey}
            className="glass-panel p-5 rounded-2xl border border-border/80 space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-bold text-foreground text-base">{group.exerciseName}</h3>
                <p className="text-[11px] font-mono-metric text-muted-foreground mt-0.5">
                  Updated {new Date(group.latestAt).toLocaleDateString("en-IN")}
                </p>
              </div>
              <span className="w-8 h-8 rounded-xl bg-[#DBA12C]/15 border border-[#DBA12C]/30 flex items-center justify-center text-[color:var(--brand-accent-text)] shrink-0">
                <Trophy className="w-4 h-4" aria-hidden="true" />
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {group.items.map((rec) => (
                <div
                  key={rec.recordType}
                  className="p-2.5 rounded-xl bg-muted/30 border border-border/50"
                >
                  <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {iconFor(rec.recordType)}
                    <span className="truncate">{RECORD_TYPE_LABELS[rec.recordType]}</span>
                  </div>
                  <div className="font-mono-metric font-extrabold text-sm text-foreground mt-1">
                    {formatRecordValue(rec)}
                  </div>
                  {rec.recordType === "BEST_1RM" && spread && spread.max > spread.min && (
                    <div className="text-[10px] text-muted-foreground font-mono-metric">
                      Range {fromKg(spread.min, unit)}–{fromKg(spread.max, unit)} {unit}
                    </div>
                  )}
                  {rec.recordType === "BEST_WEIGHT" && rec.reps && (
                    <div className="text-[10px] text-muted-foreground font-mono-metric">
                      {rec.reps} reps
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
