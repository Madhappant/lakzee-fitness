"use client";

import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Flame, History, Loader2, Trophy } from "lucide-react";
import { fetchMemberWorkoutPrs, fetchMemberWorkoutSessions } from "@/lib/api/workouts";
import { formatDuration, RECORD_TYPE_LABELS } from "@/lib/fitness/workout-helpers";

interface MemberWorkoutSessionsPanelProps {
  memberId: string;
}

export function MemberWorkoutSessionsPanel({ memberId }: MemberWorkoutSessionsPanelProps) {
  const { data: sessionsRes, isLoading: loadingSessions } = useQuery({
    queryKey: ["memberWorkoutSessions", memberId],
    queryFn: () => fetchMemberWorkoutSessions(memberId, 10),
    enabled: Boolean(memberId),
  });

  const { data: prsRes, isLoading: loadingPrs } = useQuery({
    queryKey: ["memberWorkoutPrs", memberId],
    queryFn: () => fetchMemberWorkoutPrs(memberId),
    enabled: Boolean(memberId),
  });

  const sessions = sessionsRes?.data ?? [];
  const prs = prsRes?.data ?? [];

  if (loadingSessions || loadingPrs) {
    return (
      <div className="py-6 flex items-center justify-center">
        <Loader2 className="w-5 h-5 animate-spin text-[color:var(--brand-accent-text)]" aria-hidden="true" />
      </div>
    );
  }

  return (
    <div className="space-y-4 pt-4 border-t border-border/60">
      <div className="flex items-center justify-between">
        <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
          <History className="w-3.5 h-3.5 text-[color:var(--brand-accent-text)]" aria-hidden="true" />
          Member Logged Workouts &amp; PRs
        </h4>
        <span className="text-[11px] font-mono-metric text-muted-foreground">
          {sessions.length} recent · {prs.length} PR{prs.length === 1 ? "" : "s"}
        </span>
      </div>

      {prs.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {prs.slice(0, 6).map((pr) => (
            <span
              key={`${pr.exerciseKey}-${pr.recordType}`}
              className="text-[11px] px-2.5 py-1 rounded-lg bg-[#DBA12C]/12 border border-[#DBA12C]/30 text-foreground inline-flex items-center gap-1 font-mono-metric"
            >
              <Trophy className="w-3 h-3 text-[color:var(--brand-accent-text)]" aria-hidden="true" />
              {pr.exerciseName}: {pr.value} ({RECORD_TYPE_LABELS[pr.recordType].replace("Best ", "")})
            </span>
          ))}
        </div>
      )}

      {sessions.length === 0 ? (
        <p className="text-xs text-muted-foreground italic py-3">
          Member hasn&apos;t logged any workout sessions yet.
        </p>
      ) : (
        <div className="space-y-2">
          {sessions.slice(0, 5).map((s) => (
            <div
              key={s.id}
              className="p-3 rounded-xl bg-muted/25 border border-border/50 flex items-center justify-between gap-2 text-xs"
            >
              <div className="min-w-0">
                <div className="font-bold text-foreground truncate">{s.title}</div>
                <div className="text-[11px] font-mono-metric text-muted-foreground">
                  {new Date(s.startedAt).toLocaleDateString("en-IN")} · {formatDuration(s.durationSeconds)} · {s.completedSets}/{s.totalSets} sets
                </div>
              </div>
              <span className="font-mono-metric font-bold text-foreground inline-flex items-center gap-1 shrink-0">
                <Flame className="w-3.5 h-3.5 text-[color:var(--brand-accent-text)]" aria-hidden="true" />
                {s.totalVolumeKg.toLocaleString("en-IN")} kg
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
