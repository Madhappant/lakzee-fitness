"use client";

import React, { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Calendar,
  Clock,
  Edit3,
  Flame,
  History,
  Loader2,
  Plus,
  Trash2,
  Trophy,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  deleteMyWorkoutSession,
  saveMyWorkoutSession,
  updateMyWorkoutSession,
} from "@/lib/api/workouts";
import type {
  WorkoutSessionRecord,
  WorkoutSetLogRecord,
  WorkoutWeightUnit,
} from "@/lib/api/types";
import {
  formatDuration,
  fromKg,
  normalizeExerciseKey,
  SET_TYPE_META,
  toKg,
} from "@/lib/fitness/workout-helpers";

interface WorkoutHistoryPanelProps {
  sessions: WorkoutSessionRecord[];
  unit?: WorkoutWeightUnit;
  isLoading?: boolean;
}

interface EditableSetRow {
  exerciseId?: string | null;
  exerciseName: string;
  setNumber: number;
  setType: WorkoutSetLogRecord["setType"];
  weight: number;
  reps: number;
  completed: boolean;
}

export function WorkoutHistoryPanel({
  sessions,
  unit = "kg",
  isLoading = false,
}: WorkoutHistoryPanelProps) {
  const queryClient = useQueryClient();
  const [editingSession, setEditingSession] = useState<WorkoutSessionRecord | null>(null);
  const [isBackfillOpen, setIsBackfillOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<WorkoutSessionRecord | null>(null);

  const [formTitle, setFormTitle] = useState("");
  const [formDate, setFormDate] = useState("");
  const [formDurationMin, setFormDurationMin] = useState(45);
  const [formNotes, setFormNotes] = useState("");
  const [formSets, setFormSets] = useState<EditableSetRow[]>([]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setEditingSession(null);
        setIsBackfillOpen(false);
        setDeleteTarget(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ["myWorkoutSessions"] });
    void queryClient.invalidateQueries({ queryKey: ["myWorkoutPrs"] });
  };

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteMyWorkoutSession(id),
    onSuccess: () => {
      invalidateAll();
      setDeleteTarget(null);
      toast.success("Workout deleted and PRs recomputed");
    },
    onError: (err: Error) => toast.error(err.message || "Failed to delete workout"),
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const setsPayload = formSets.map((s, idx) => ({
        exerciseId: s.exerciseId ?? undefined,
        exerciseKey: normalizeExerciseKey(s.exerciseName),
        exerciseName: s.exerciseName.trim() || "Exercise",
        orderIndex: idx,
        setNumber: s.setNumber,
        setType: s.setType,
        weightKg: toKg(Number(s.weight || 0), unit),
        unit,
        reps: Math.max(0, Math.round(Number(s.reps || 0))),
        repsPerSide: false,
        completed: Boolean(s.completed),
      }));
      const isoDate = formDate ? new Date(`${formDate}T09:00:00`).toISOString() : new Date().toISOString();

      if (editingSession) {
        return updateMyWorkoutSession(editingSession.id, {
          title: formTitle.trim() || editingSession.title,
          startedAt: isoDate,
          durationSeconds: Math.max(0, Math.round(formDurationMin * 60)),
          notes: formNotes.trim(),
          sets: setsPayload,
        });
      }

      return saveMyWorkoutSession({
        title: formTitle.trim() || "Logged Workout",
        startedAt: isoDate,
        durationSeconds: Math.max(0, Math.round(formDurationMin * 60)),
        notes: formNotes.trim() || undefined,
        isBackfill: true,
        status: "COMPLETED",
        sets: setsPayload,
      });
    },
    onSuccess: () => {
      invalidateAll();
      toast.success(editingSession ? "Workout updated & PRs refreshed" : "Past workout logged");
      setEditingSession(null);
      setIsBackfillOpen(false);
    },
    onError: (err: Error) => toast.error(err.message || "Could not save workout"),
  });

  const openEdit = (sess: WorkoutSessionRecord) => {
    setEditingSession(sess);
    setFormTitle(sess.title);
    setFormDate(new Date(sess.startedAt).toISOString().slice(0, 10));
    setFormDurationMin(Math.max(1, Math.round((sess.durationSeconds || 2700) / 60)));
    setFormNotes(sess.notes || "");
    setFormSets(
      sess.sets.map((s) => ({
        exerciseId: s.exerciseId,
        exerciseName: s.exerciseName,
        setNumber: s.setNumber,
        setType: s.setType,
        weight: fromKg(Number(s.weightKg || 0), unit),
        reps: Number(s.reps || 0),
        completed: Boolean(s.completed),
      }))
    );
  };

  const openBackfill = () => {
    setEditingSession(null);
    setFormTitle("Past Gym Session");
    setFormDate(new Date().toISOString().slice(0, 10));
    setFormDurationMin(45);
    setFormNotes("");
    setFormSets([
      {
        exerciseName: "Barbell Bench Press",
        setNumber: 1,
        setType: "WORKING",
        weight: 60,
        reps: 8,
        completed: true,
      },
    ]);
    setIsBackfillOpen(true);
  };

  const isEditorOpen = Boolean(editingSession) || isBackfillOpen;

  if (isLoading) {
    return (
      <div className="space-y-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-28 rounded-2xl bg-muted/40 animate-pulse border border-border/50" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-bold text-foreground text-base">Session History</h3>
          <p className="text-xs text-muted-foreground">
            Edit any saved workout or backfill a paper log. PRs recalculate automatically.
          </p>
        </div>
        <button
          type="button"
          onClick={openBackfill}
          className="min-h-[44px] px-4 rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] text-xs font-bold inline-flex items-center gap-1.5 transition-surface focus-gold"
        >
          <Plus className="w-4 h-4" aria-hidden="true" /> Log Past Workout
        </button>
      </div>

      {sessions.length === 0 ? (
        <div className="glass-panel p-10 text-center rounded-3xl border border-border/70">
          <History className="w-12 h-12 text-muted-foreground/40 mx-auto mb-3" aria-hidden="true" />
          <h4 className="font-bold text-foreground">No Saved Workouts Yet</h4>
          <p className="text-sm text-muted-foreground max-w-md mx-auto mt-1">
            Hit Start Workout to log sets live or backfill a session you completed on paper.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {sessions.map((sess) => {
            const prCount = sess.sets.filter((s) => s.isPr).length;
            const groupedNames = Array.from(new Set(sess.sets.map((s) => s.exerciseName)));
            return (
              <div
                key={sess.id}
                className="glass-panel p-4 sm:p-5 rounded-2xl border border-border/80 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="font-bold text-foreground text-base">{sess.title}</h4>
                      {sess.isBackfill && (
                        <span className="text-[10px] font-mono-metric font-bold px-2 py-0.5 rounded-full bg-muted text-muted-foreground border border-border">
                          Backfill
                        </span>
                      )}
                      {prCount > 0 && (
                        <span className="text-[10px] font-mono-metric font-bold px-2 py-0.5 rounded-full bg-[#DBA12C]/15 text-[color:var(--brand-accent-text)] border border-[#DBA12C]/30 inline-flex items-center gap-1">
                          <Trophy className="w-3 h-3" aria-hidden="true" /> {prCount} PR{prCount === 1 ? "" : "s"}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs font-mono-metric text-muted-foreground mt-1">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                        {new Date(sess.startedAt).toLocaleDateString("en-IN", {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                        })}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                        {formatDuration(sess.durationSeconds)}
                      </span>
                      <span className="inline-flex items-center gap-1 text-foreground font-semibold">
                        <Flame className="w-3.5 h-3.5 text-[color:var(--brand-accent-text)]" aria-hidden="true" />
                        {fromKg(sess.totalVolumeKg, unit).toLocaleString("en-IN")} {unit}
                      </span>
                      <span>
                        {sess.completedSets}/{sess.totalSets} sets
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEdit(sess)}
                      aria-label={`Edit workout ${sess.title}`}
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted/60 focus-gold"
                    >
                      <Edit3 className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(sess)}
                      aria-label={`Delete workout ${sess.title}`}
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 focus-gold"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {groupedNames.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {groupedNames.slice(0, 6).map((name) => {
                      const exSets = sess.sets.filter((s) => s.exerciseName === name && s.completed);
                      return (
                        <span
                          key={name}
                          className="text-[11px] px-2.5 py-1 rounded-lg bg-muted/40 border border-border/50 text-foreground"
                        >
                          {name} · {exSets.length} set{exSets.length === 1 ? "" : "s"}
                        </span>
                      );
                    })}
                    {groupedNames.length > 6 && (
                      <span className="text-[11px] px-2.5 py-1 rounded-lg bg-muted/40 text-muted-foreground">
                        +{groupedNames.length - 6} more
                      </span>
                    )}
                  </div>
                )}

                {sess.notes && (
                  <p className="text-xs text-muted-foreground bg-muted/20 rounded-xl px-3 py-2 border border-border/40">
                    {sess.notes}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Edit / Backfill Modal */}
      {isEditorOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editingSession ? "Edit Saved Workout" : "Log Past Workout"}
          className="fixed inset-0 z-50 bg-[#0A0A0C]/75 backdrop-blur-md flex items-center justify-center p-4 safe-modal"
        >
          <div className="apple-glass-elevated w-full max-w-2xl rounded-3xl border border-border/80 shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]">
            <div className="px-6 py-4 border-b border-border/70 flex items-center justify-between">
              <h3 className="font-bold text-lg text-foreground">
                {editingSession ? "Edit Saved Workout" : "Log Past Workout"}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setEditingSession(null);
                  setIsBackfillOpen(false);
                }}
                aria-label="Close workout editor"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted/60"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 sm:p-6 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-1 space-y-1">
                  <label htmlFor="wk-edit-title" className="text-xs font-bold text-foreground">Title</label>
                  <input
                    id="wk-edit-title"
                    type="text"
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl bg-background border border-border px-3 text-sm text-foreground focus-gold outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="wk-edit-date" className="text-xs font-bold text-foreground">Date</label>
                  <input
                    id="wk-edit-date"
                    type="date"
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl bg-background border border-border px-3 text-sm text-foreground focus-gold outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="wk-edit-dur" className="text-xs font-bold text-foreground">Duration (min)</label>
                  <input
                    id="wk-edit-dur"
                    type="number"
                    min="1"
                    value={formDurationMin}
                    onChange={(e) => setFormDurationMin(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full min-h-[42px] rounded-xl bg-background border border-border px-3 text-sm text-foreground focus-gold outline-none"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    Sets ({unit.toUpperCase()})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setFormSets((prev) => [
                        ...prev,
                        {
                          exerciseName: prev[prev.length - 1]?.exerciseName || "Exercise",
                          setNumber: prev.length + 1,
                          setType: "WORKING",
                          weight: prev[prev.length - 1]?.weight ?? 20,
                          reps: prev[prev.length - 1]?.reps ?? 10,
                          completed: true,
                        },
                      ])
                    }
                    className="text-xs font-bold text-[color:var(--brand-accent-text)] inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Add Set
                  </button>
                </div>

                {formSets.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-1.5 items-center p-2 rounded-xl bg-muted/25 border border-border/50">
                    <input
                      type="text"
                      value={row.exerciseName}
                      onChange={(e) =>
                        setFormSets((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, exerciseName: e.target.value } : r))
                        )
                      }
                      aria-label={`Exercise name for row ${idx + 1}`}
                      className="col-span-5 min-h-[38px] rounded-lg bg-background border border-border px-2 text-xs text-foreground"
                    />
                    <input
                      type="number"
                      step="0.5"
                      value={row.weight}
                      onChange={(e) =>
                        setFormSets((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, weight: Math.max(0, Number(e.target.value) || 0) } : r))
                        )
                      }
                      aria-label={`Weight for row ${idx + 1}`}
                      className="col-span-2 min-h-[38px] rounded-lg bg-background border border-border px-2 text-xs font-mono-metric text-foreground"
                    />
                    <input
                      type="number"
                      value={row.reps}
                      onChange={(e) =>
                        setFormSets((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, reps: Math.max(0, Math.round(Number(e.target.value) || 0)) } : r))
                        )
                      }
                      aria-label={`Reps for row ${idx + 1}`}
                      className="col-span-2 min-h-[38px] rounded-lg bg-background border border-border px-2 text-xs font-mono-metric text-foreground"
                    />
                    <span className={`col-span-2 text-center text-[10px] font-bold py-1.5 rounded-lg border ${SET_TYPE_META[row.setType].badgeClass}`}>
                      {SET_TYPE_META[row.setType].short}
                    </span>
                    <button
                      type="button"
                      onClick={() => setFormSets((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label={`Remove row ${idx + 1}`}
                      className="col-span-1 flex items-center justify-center text-rose-500 min-h-[38px]"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="space-y-1">
                <label htmlFor="wk-edit-notes" className="text-xs font-bold text-foreground">Notes</label>
                <textarea
                  id="wk-edit-notes"
                  rows={2}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  className="w-full rounded-xl bg-background border border-border px-3 py-2 text-sm text-foreground focus-gold outline-none resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingSession(null);
                    setIsBackfillOpen(false);
                  }}
                  className="min-h-[44px] px-4 rounded-xl bg-muted text-foreground text-xs font-bold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saveMutation.isPending || formSets.length === 0}
                  onClick={() => saveMutation.mutate()}
                  className="min-h-[44px] px-5 rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60"
                >
                  {saveMutation.isPending && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                  {editingSession ? "Save Changes" : "Log Workout"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Delete Workout Session"
          className="fixed inset-0 z-50 bg-[#0A0A0C]/75 backdrop-blur-md flex items-center justify-center p-4 safe-modal"
        >
          <div className="apple-glass-elevated w-full max-w-sm rounded-3xl border border-border/80 p-6 space-y-4 shadow-2xl">
            <h3 className="font-bold text-lg text-foreground">Delete &quot;{deleteTarget.title}&quot;?</h3>
            <p className="text-sm text-muted-foreground">
              This removes the saved workout permanently and recalculates affected personal records.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="min-h-[44px] px-4 rounded-xl bg-muted text-foreground text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteMutation.isPending}
                onClick={() => deleteMutation.mutate(deleteTarget.id)}
                className="min-h-[44px] px-4 rounded-xl bg-rose-600 text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                {deleteMutation.isPending && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
