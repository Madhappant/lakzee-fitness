"use client";

import React from "react";
import { ChevronRight, Play } from "lucide-react";
import type { MemberRoutineTemplateRecord, RoutineColorToken } from "@/lib/api/member-portal";

export const ROUTINE_COLOR_STYLES: Record<
  RoutineColorToken,
  { backLayer: string; midLayer: string; tabDot: string; ring: string }
> = {
  gold: {
    backLayer: "bg-[#DBA12C]/45",
    midLayer: "bg-[#F2C14E]/35",
    tabDot: "bg-[#DBA12C]",
    ring: "hover:border-[#DBA12C]/60",
  },
  emerald: {
    backLayer: "bg-emerald-500/40",
    midLayer: "bg-emerald-400/25",
    tabDot: "bg-emerald-500",
    ring: "hover:border-emerald-500/60",
  },
  sky: {
    backLayer: "bg-sky-500/40",
    midLayer: "bg-sky-400/25",
    tabDot: "bg-sky-500",
    ring: "hover:border-sky-500/60",
  },
  rose: {
    backLayer: "bg-rose-500/40",
    midLayer: "bg-rose-400/25",
    tabDot: "bg-rose-500",
    ring: "hover:border-rose-500/60",
  },
  violet: {
    backLayer: "bg-violet-500/40",
    midLayer: "bg-violet-400/25",
    tabDot: "bg-violet-500",
    ring: "hover:border-violet-500/60",
  },
  amber: {
    backLayer: "bg-amber-500/40",
    midLayer: "bg-amber-400/25",
    tabDot: "bg-amber-500",
    ring: "hover:border-amber-500/60",
  },
};

interface RoutineFolderCardProps {
  routine: MemberRoutineTemplateRecord;
  onStart: (routine: MemberRoutineTemplateRecord) => void;
  onOpen?: (routine: MemberRoutineTemplateRecord) => void;
  compact?: boolean;
}

export function RoutineFolderCard({
  routine,
  onStart,
  onOpen,
  compact = false,
}: RoutineFolderCardProps) {
  const palette = ROUTINE_COLOR_STYLES[routine.colorToken] ?? ROUTINE_COLOR_STYLES.gold;
  const exCount = Array.isArray(routine.exercises) ? routine.exercises.length : 0;

  return (
    <div className={`relative pt-4 ${compact ? "min-w-[200px]" : "w-full"}`}>
      {/* Stacked folder top tab + colored paper layers */}
      <div
        aria-hidden="true"
        className={`absolute top-1.5 left-3 right-3 h-5 rounded-t-2xl ${palette.backLayer}`}
      />
      <div
        aria-hidden="true"
        className={`absolute top-3 left-2 right-2 h-5 rounded-t-2xl ${palette.midLayer}`}
      />

      {/* Front folder body */}
      <div
        className={`relative glass-panel rounded-2xl border border-border/80 ${palette.ring} p-4 flex flex-col justify-between gap-3 transition-surface shadow-sm`}
      >
        <div className="flex items-start justify-between gap-2">
          <button
            type="button"
            onClick={() => (onOpen ? onOpen(routine) : onStart(routine))}
            className="text-left min-w-0 flex-1 focus-gold rounded-lg"
          >
            <div className="flex items-center gap-1.5">
              <span className={`w-2 h-2 rounded-full shrink-0 ${palette.tabDot}`} aria-hidden="true" />
              <span className="font-mono-metric text-[10px] uppercase tracking-wider text-muted-foreground truncate">
                {routine.folder}
              </span>
            </div>
            <h3 className="font-display font-extrabold text-base text-foreground truncate mt-1 inline-flex items-center gap-1 max-w-full">
              <span className="truncate">{routine.title}</span>
              <ChevronRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" aria-hidden="true" />
            </h3>
            <p className="text-[11px] font-mono-metric text-muted-foreground mt-0.5">
              {exCount} exercise{exCount === 1 ? "" : "s"}
              {routine.assignedWeekdays?.length
                ? ` · ${routine.assignedWeekdays.map((d) => d.toUpperCase()).join(", ")}`
                : ""}
            </p>
          </button>
        </div>

        <button
          type="button"
          onClick={() => onStart(routine)}
          className="w-full min-h-[40px] rounded-xl bg-secondary hover:bg-[#DBA12C] hover:text-[#0A0A0C] text-foreground border border-border/70 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-surface active:scale-[0.98] focus-gold"
        >
          <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
          Start workout
        </button>
      </div>
    </div>
  );
}
