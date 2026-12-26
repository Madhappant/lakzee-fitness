"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Edit3, Folder, Loader2, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import {
  createMyRoutine,
  deleteMyRoutine,
  fetchMyPreferences,
  fetchMyRoutines,
  type MemberRoutineExerciseItem,
  type MemberRoutineTemplateRecord,
  type RoutineColorToken,
  updateMyPreferences,
  updateMyRoutine,
  type WeekdayKey,
} from "@/lib/api/member-portal";
import { RoutineFolderCard } from "@/components/member/RoutineFolderCard";

const COLORS: RoutineColorToken[] = ["gold", "emerald", "sky", "rose", "violet", "amber"];
const WEEKDAYS: WeekdayKey[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

interface RoutinesPanelProps {
  onStartRoutine: (routine: MemberRoutineTemplateRecord) => void;
}

export function RoutinesPanel({ onStartRoutine }: RoutinesPanelProps) {
  const queryClient = useQueryClient();
  const { data: routinesRes, isLoading } = useQuery({
    queryKey: ["myRoutines"],
    queryFn: () => fetchMyRoutines(false),
  });
  const { data: prefsRes } = useQuery({
    queryKey: ["myPreferences"],
    queryFn: fetchMyPreferences,
  });

  const [isOpen, setIsOpen] = useState(false);
  const [editing, setEditing] = useState<MemberRoutineTemplateRecord | null>(null);
  const [title, setTitle] = useState("");
  const [folder, setFolder] = useState("PPL");
  const [colorToken, setColorToken] = useState<RoutineColorToken>("emerald");
  const [assignedWeekdays, setAssignedWeekdays] = useState<WeekdayKey[]>([]);
  const [note, setNote] = useState("");
  const [exercises, setExercises] = useState<MemberRoutineExerciseItem[]>([
    { exerciseName: "Barbell Bench Press", muscleGroup: "Chest", sets: 3, reps: "8-10", restSeconds: 90 },
  ]);

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["myRoutines"] });
    void queryClient.invalidateQueries({ queryKey: ["myPortalSummary"] });
  };

  const modeMutation = useMutation({
    mutationFn: (planMode: "WEEKLY" | "ROTATION") => updateMyPreferences({ planMode }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["myPreferences"] });
      void queryClient.invalidateQueries({ queryKey: ["myPortalSummary"] });
    },
  });

  const saveMutation = useMutation({
    mutationFn: () =>
      editing
        ? updateMyRoutine(editing.id, { title, folder, colorToken, note, assignedWeekdays, exercises })
        : createMyRoutine({ title, folder, colorToken, note, assignedWeekdays, exercises }),
    onSuccess: () => {
      invalidate();
      setIsOpen(false);
      setEditing(null);
      toast.success(editing ? "Routine updated" : "Routine created");
    },
    onError: (err: Error) => toast.error(err.message || "Could not save routine"),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteMyRoutine(id),
    onSuccess: () => {
      invalidate();
      setIsOpen(false);
      setEditing(null);
      toast.success("Routine deleted");
    },
  });

  const openNew = () => {
    setEditing(null);
    setTitle("");
    setFolder("PPL");
    setColorToken("gold");
    setAssignedWeekdays([]);
    setNote("");
    setExercises([{ exerciseName: "Barbell Bench Press", muscleGroup: "Chest", sets: 3, reps: "8-10", restSeconds: 90 }]);
    setIsOpen(true);
  };

  const openEdit = (r: MemberRoutineTemplateRecord) => {
    setEditing(r);
    setTitle(r.title);
    setFolder(r.folder);
    setColorToken(r.colorToken);
    setAssignedWeekdays(r.assignedWeekdays ?? []);
    setNote(r.note ?? "");
    setExercises(r.exercises.length > 0 ? r.exercises : [{ exerciseName: "", sets: 3, reps: "10", restSeconds: 90 }]);
    setIsOpen(true);
  };

  const toggleDay = (d: WeekdayKey) => {
    setAssignedWeekdays((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]));
  };

  const routines = routinesRes?.data ?? [];
  const planMode = prefsRes?.data?.planMode ?? "WEEKLY";

  return (
    <div className="space-y-5">
      {/* Schedule Mode Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-2xl bg-muted/40 border border-border/60">
          {(["WEEKLY", "ROTATION"] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => modeMutation.mutate(mode)}
              className={`min-h-[40px] px-4 rounded-xl text-xs font-bold transition-surface focus-gold ${
                planMode === mode ? "bg-foreground text-background shadow-sm" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {mode === "WEEKLY" ? "Fixed Week" : "Rotation (A/B/C)"}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={openNew}
          className="min-h-[44px] px-4 rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] text-xs font-bold inline-flex items-center gap-1.5 focus-gold"
        >
          <Plus className="w-4 h-4" aria-hidden="true" /> New Routine
        </button>
      </div>

      {/* Weekly Schedule Overview */}
      {planMode === "WEEKLY" && (
        <div className="glass-panel rounded-2xl border border-border/80 divide-y divide-border/50">
          {WEEKDAYS.map((day) => {
            const match = routines.find((r) => r.assignedWeekdays?.includes(day));
            return (
              <div key={day} className="px-4 py-2.5 flex items-center justify-between text-xs">
                <span className="font-bold uppercase font-mono-metric text-foreground w-12">{day}</span>
                {match ? (
                  <button
                    type="button"
                    onClick={() => openEdit(match)}
                    className="font-semibold text-[color:var(--brand-accent-text)] inline-flex items-center gap-1 hover:underline"
                  >
                    {match.title} <Edit3 className="w-3 h-3" aria-hidden="true" />
                  </button>
                ) : (
                  <span className="text-muted-foreground">Rest day</span>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Routines Grid */}
      {isLoading ? (
        <div className="py-10 flex justify-center">
          <Loader2 className="w-7 h-7 animate-spin text-[color:var(--brand-accent-text)]" aria-hidden="true" />
        </div>
      ) : routines.length === 0 ? (
        <div className="glass-panel p-10 text-center rounded-3xl border border-dashed border-border">
          <Folder className="w-12 h-12 text-muted-foreground/40 mx-auto mb-3" aria-hidden="true" />
          <h3 className="font-bold text-foreground">No Personal Routines Yet</h3>
          <p className="text-sm text-muted-foreground mt-1">
            Build colored routine folders with your own splits, notes, and weekly schedule.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {routines.map((r) => (
            <RoutineFolderCard key={r.id} routine={r} onStart={onStartRoutine} onOpen={openEdit} />
          ))}
        </div>
      )}

      {/* Create / Edit Modal */}
      {isOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Routine Editor"
          className="fixed inset-0 z-50 bg-[#0A0A0C]/75 backdrop-blur-md flex items-center justify-center p-4 safe-modal"
        >
          <div className="apple-glass-elevated w-full max-w-xl rounded-3xl border border-border/80 shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]">
            <div className="px-6 py-4 border-b border-border/70 flex items-center justify-between">
              <h3 className="font-bold text-lg text-foreground">{editing ? "Edit Routine" : "Create Routine"}</h3>
              <button type="button" onClick={() => setIsOpen(false)} aria-label="Close routine editor" className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-muted-foreground hover:text-foreground">
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 sm:p-6 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="rt-title" className="text-xs font-bold text-foreground block mb-1">Routine Title *</label>
                  <input id="rt-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Push Day" className="w-full min-h-[42px] rounded-xl bg-background border border-border px-3 text-sm text-foreground focus-gold outline-none" />
                </div>
                <div>
                  <label htmlFor="rt-folder" className="text-xs font-bold text-foreground block mb-1">Folder</label>
                  <input id="rt-folder" value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="PPL" className="w-full min-h-[42px] rounded-xl bg-background border border-border px-3 text-sm text-foreground focus-gold outline-none" />
                </div>
              </div>

              <div>
                <span className="text-xs font-bold text-foreground block mb-1.5">Folder Color</span>
                <div className="flex gap-2">
                  {COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setColorToken(c)}
                      aria-label={`Select color ${c}`}
                      className={`w-8 h-8 rounded-full border-2 transition-transform ${
                        colorToken === c ? "border-foreground scale-110" : "border-transparent"
                      } ${
                        c === "gold"
                          ? "bg-[#DBA12C]"
                          : c === "emerald"
                            ? "bg-emerald-500"
                            : c === "sky"
                              ? "bg-sky-500"
                              : c === "rose"
                                ? "bg-rose-500"
                                : c === "violet"
                                  ? "bg-violet-500"
                                  : "bg-amber-500"
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div>
                <span className="text-xs font-bold text-foreground block mb-1.5">Weekdays</span>
                <div className="flex flex-wrap gap-1.5">
                  {WEEKDAYS.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => toggleDay(d)}
                      className={`min-h-[36px] px-3 rounded-lg text-xs font-bold uppercase font-mono-metric border ${
                        assignedWeekdays.includes(d)
                          ? "bg-[#DBA12C] text-[#0A0A0C] border-[#DBA12C]"
                          : "bg-muted/30 border-border text-muted-foreground"
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-foreground">Exercises</span>
                  <button
                    type="button"
                    onClick={() =>
                      setExercises((prev) => [
                        ...prev,
                        { exerciseName: "", sets: 3, reps: "10", restSeconds: 90 },
                      ])
                    }
                    className="text-xs font-bold text-[color:var(--brand-accent-text)] inline-flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" /> Add Exercise
                  </button>
                </div>
                {exercises.map((ex, i) => (
                  <div key={i} className="grid grid-cols-12 gap-1.5 items-center">
                    <input
                      value={ex.exerciseName}
                      onChange={(e) =>
                        setExercises((prev) => prev.map((x, idx) => (idx === i ? { ...x, exerciseName: e.target.value } : x)))
                      }
                      placeholder="Exercise name"
                      className="col-span-6 min-h-[38px] rounded-lg bg-background border border-border px-2.5 text-xs text-foreground"
                    />
                    <input
                      type="number"
                      min="1"
                      value={ex.sets}
                      onChange={(e) =>
                        setExercises((prev) => prev.map((x, idx) => (idx === i ? { ...x, sets: Math.max(1, Number(e.target.value) || 1) } : x)))
                      }
                      className="col-span-2 min-h-[38px] rounded-lg bg-background border border-border px-2 text-xs font-mono-metric text-foreground"
                    />
                    <input
                      value={ex.reps}
                      onChange={(e) =>
                        setExercises((prev) => prev.map((x, idx) => (idx === i ? { ...x, reps: e.target.value } : x)))
                      }
                      placeholder="8-10"
                      className="col-span-3 min-h-[38px] rounded-lg bg-background border border-border px-2 text-xs font-mono-metric text-foreground"
                    />
                    <button
                      type="button"
                      onClick={() => setExercises((prev) => prev.filter((_, idx) => idx !== i))}
                      aria-label="Remove exercise"
                      className="col-span-1 flex justify-center text-rose-500 min-h-[38px] items-center"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>

              <textarea
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Routine notes (optional)"
                className="w-full rounded-xl bg-background border border-border px-3 py-2 text-xs text-foreground resize-none"
              />

              <div className="flex items-center justify-between pt-2">
                {editing ? (
                  <button
                    type="button"
                    onClick={() => deleteMutation.mutate(editing.id)}
                    className="min-h-[44px] px-3 rounded-xl text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-xs font-bold"
                  >
                    Delete
                  </button>
                ) : (
                  <div />
                )}
                <div className="flex gap-2">
                  <button type="button" onClick={() => setIsOpen(false)} className="min-h-[44px] px-4 rounded-xl bg-muted text-foreground text-xs font-bold">
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={!title.trim() || exercises.every((e) => !e.exerciseName.trim()) || saveMutation.isPending}
                    onClick={() => saveMutation.mutate()}
                    className="min-h-[44px] px-5 rounded-xl bg-[#DBA12C] text-[#0A0A0C] text-xs font-bold disabled:opacity-50"
                  >
                    {saveMutation.isPending ? "Saving..." : "Save Routine"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
