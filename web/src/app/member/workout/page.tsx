"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Award,
  BookOpen,
  Calculator,
  Calendar,
  Dumbbell,
  Flame,
  Folder,
  History,
  Loader2,
  Play,
  Plus,
  Star,
  Trophy,
  Utensils,
} from "lucide-react";
import { toast } from "sonner";
import { fetchMyWorkoutRoutine } from "@/lib/api/portal";
import { fetchMyWorkoutPrs, fetchMyWorkoutSessions } from "@/lib/api/workouts";
import type { MemberRoutineTemplateRecord } from "@/lib/api/member-portal";
import type { AssignedWorkoutDay, WorkoutWeightUnit } from "@/lib/api/types";
import BodyMap from "@/components/BodyMap";
import RestTimer from "@/components/RestTimer";
import { unlockTimerAudio } from "@/lib/fitness/timer-audio";
import { detectMusclesFromText } from "@/data/muscles";
import {
  type ActiveWorkoutDraft,
  buildDraftFromStructuredDay,
  buildDraftFromTextDay,
  clearDraftSession,
  loadDraftSession,
  makeClientId,
  normalizeExerciseKey,
} from "@/lib/fitness/workout-helpers";

const ExerciseLibraryModal = dynamic(() => import("@/components/ExerciseLibraryModal"), {
  ssr: false,
});
const GymToolsModal = dynamic(() => import("@/components/GymToolsModal"), { ssr: false });
const LiveWorkoutLogger = dynamic(
  () => import("@/components/workouts/LiveWorkoutLogger").then((m) => m.LiveWorkoutLogger),
  { ssr: false }
);
const WorkoutHistoryPanel = dynamic(
  () => import("@/components/workouts/WorkoutHistoryPanel").then((m) => m.WorkoutHistoryPanel),
  { ssr: false }
);
const PersonalRecordsPanel = dynamic(
  () => import("@/components/workouts/PersonalRecordsPanel").then((m) => m.PersonalRecordsPanel),
  { ssr: false }
);
const QuickStartWorkoutModal = dynamic(
  () => import("@/components/workouts/QuickStartWorkoutModal").then((m) => m.QuickStartWorkoutModal),
  { ssr: false }
);
const RoutinesPanel = dynamic(
  () => import("@/components/workouts/RoutinesPanel").then((m) => m.RoutinesPanel),
  { ssr: false }
);

type WorkoutTab = "ROUTINE" | "ROUTINES" | "HISTORY" | "PRS";

const WEEK_DAYS = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
] as const;

export default function MemberWorkoutPage() {
  const queryClient = useQueryClient();

  const { data, isLoading, isError } = useQuery({
    queryKey: ["myWorkoutRoutine"],
    queryFn: fetchMyWorkoutRoutine,
  });

  const [activeTab, setActiveTab] = useState<WorkoutTab>(() => {
    if (typeof window === "undefined") return "ROUTINE";
    const tab = new URLSearchParams(window.location.search).get("tab");
    if (tab === "routines") return "ROUTINES";
    if (tab === "history") return "HISTORY";
    if (tab === "prs") return "PRS";
    return "ROUTINE";
  });
  const [unit] = useState<WorkoutWeightUnit>("kg");

  const todayName = useMemo(() => {
    const daysArr = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
    return daysArr[new Date().getDay()];
  }, []);

  const [selectedDay, setSelectedDay] = useState<string>(todayName);

  // Persistent draft recovery on page reload / app reopen
  const [savedDraft, setSavedDraft] = useState<ActiveWorkoutDraft | null>(() => loadDraftSession());
  const [activeDraft, setActiveDraft] = useState<ActiveWorkoutDraft | null>(null);

  // Rest Timer State
  const [isRestTimerOpen, setIsRestTimerOpen] = useState(false);
  const [restInitialSeconds, setRestInitialSeconds] = useState(60);
  const [currentRestExercise, setCurrentRestExercise] = useState("");
  const [restTriggerId, setRestTriggerId] = useState(0);

  // Modals
  const [isLibraryOpen, setIsLibraryOpen] = useState(false);
  const [isToolsOpen, setIsToolsOpen] = useState(false);
  const [isQuickStartOpen, setIsQuickStartOpen] = useState(false);

  // Lazy-fetch history & PRs when relevant tab is open
  const { data: sessionsRes, isLoading: loadingSessions } = useQuery({
    queryKey: ["myWorkoutSessions"],
    queryFn: () => fetchMyWorkoutSessions({ limit: 30 }),
    enabled: activeTab === "HISTORY" || activeTab === "ROUTINE",
  });

  const { data: prsRes, isLoading: loadingPrs } = useQuery({
    queryKey: ["myWorkoutPrs"],
    queryFn: fetchMyWorkoutPrs,
    enabled: activeTab === "PRS" || activeTab === "ROUTINE",
  });

  const routine = data?.data;
  const sessions = sessionsRes?.data ?? [];
  const prs = prsRes?.data ?? [];

  const exercisesData: Record<string, string> = useMemo(() => {
    if (!routine?.exercisesData) return {};
    try {
      return JSON.parse(routine.exercisesData) as Record<string, string>;
    } catch {
      return {};
    }
  }, [routine]);

  const structuredDays: Array<AssignedWorkoutDay & { dayKey?: string }> = useMemo(() => {
    const raw = routine?.structured?.assignedDays;
    return Array.isArray(raw) ? (raw as Array<AssignedWorkoutDay & { dayKey?: string }>) : [];
  }, [routine]);

  const matchedStructuredDay = useMemo(() => {
    if (structuredDays.length === 0) return null;
    return (
      structuredDays.find((d) => {
        const key = (d.dayKey || d.dayName || "").toLowerCase();
        return key === selectedDay || key.startsWith(selectedDay) || key.includes(selectedDay);
      }) ?? null
    );
  }, [structuredDays, selectedDay]);

  const currentDayMuscles = useMemo(() => {
    if (matchedStructuredDay) {
      const text = matchedStructuredDay.exercises
        .map((e) => `${e.exercise?.muscleGroup || ""} ${e.exercise?.name || ""}`)
        .join(" ");
      return detectMusclesFromText(text);
    }
    const dayText = exercisesData[selectedDay] || "";
    return detectMusclesFromText(dayText);
  }, [matchedStructuredDay, exercisesData, selectedDay]);

  const startSelectedDay = () => {
    if (matchedStructuredDay && matchedStructuredDay.exercises.length > 0) {
      const draft = buildDraftFromStructuredDay(matchedStructuredDay, routine?.id ?? null, unit);
      setActiveDraft(draft);
      setSavedDraft(draft);
      toast.success(`Started ${matchedStructuredDay.dayName}!`);
      return;
    }

    const dayText = exercisesData[selectedDay] || "";
    if (!dayText.trim()) {
      setIsQuickStartOpen(true);
      return;
    }

    const draft = buildDraftFromTextDay(
      `${selectedDay.charAt(0).toUpperCase()}${selectedDay.slice(1)} Workout`,
      dayText,
      routine?.id ?? null,
      unit
    );
    if (draft.exercises.length === 0) {
      toast.info("This day is marked as Rest Day. Use Quick Start for an optional session.");
      setIsQuickStartOpen(true);
      return;
    }
    setActiveDraft(draft);
    setSavedDraft(draft);
    toast.success(`Started ${selectedDay.toUpperCase()} session!`);
  };

  const openRestTimer = (exerciseName: string, seconds = 60) => {
    unlockTimerAudio();
    setCurrentRestExercise(exerciseName);
    setRestInitialSeconds(Math.max(15, seconds || 60));
    setRestTriggerId((prev) => prev + 1);
    setIsRestTimerOpen(true);
  };

  const switcher = (
    <div className="glass-panel p-1.5 rounded-2xl border border-border grid grid-cols-2 gap-1.5 w-full sm:w-auto sm:min-w-[300px]">
      <span className="min-h-[44px] px-4 whitespace-nowrap rounded-xl bg-secondary border border-border/80 text-foreground font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-2">
        <Dumbbell className="w-4 h-4 shrink-0 text-[color:var(--brand-accent-text)]" aria-hidden="true" />
        Workout Plan
      </span>
      <Link
        href="/member/diet"
        className="min-h-[44px] px-4 whitespace-nowrap rounded-xl text-muted-foreground hover:text-foreground active:scale-[0.98] font-medium text-xs sm:text-sm inline-flex items-center justify-center gap-2 transition-surface focus-gold"
      >
        <Utensils className="w-4 h-4 shrink-0" aria-hidden="true" />
        Diet Chart
      </Link>
    </div>
  );

  const startPersonalRoutine = (r: MemberRoutineTemplateRecord) => {
    const draft: ActiveWorkoutDraft = {
      clientSessionId: makeClientId("sess"),
      routineDayName: r.title,
      title: r.title,
      startedAt: new Date().toISOString(),
      effortMode: "RIR",
      unit,
      exercises: (r.exercises || []).map((ex) => ({
        clientKey: makeClientId("ex"),
        exerciseId: ex.exerciseId ?? null,
        exerciseKey: normalizeExerciseKey(ex.exerciseName),
        name: ex.exerciseName,
        muscleGroup: ex.muscleGroup ?? null,
        equipment: ex.equipment ?? null,
        supersetGroup: ex.supersetGroup ?? null,
        restSeconds: ex.restSeconds ?? 90,
        targetRepsLabel: ex.reps,
        notes: ex.notes ?? "",
        sets: Array.from({ length: Math.max(1, ex.sets || 3) }, (_, idx) => ({
          clientKey: makeClientId("set"),
          setNumber: idx + 1,
          setType: "WORKING",
          weight: 0,
          reps: parseInt(String(ex.reps).match(/\d+/)?.[0] || "10", 10),
          repsPerSide: Boolean(ex.perSide),
          completed: false,
        })),
      })),
    };
    setActiveDraft(draft);
    setSavedDraft(draft);
    toast.success(`Started ${r.title}!`);
  };

  const subTabs = (
    <div className="flex items-center gap-1 p-1 rounded-2xl bg-muted/40 border border-border/60 w-full sm:w-fit overflow-x-auto scrollbar-none">
      {(
        [
          { key: "ROUTINE", label: "Plan", count: null, icon: Dumbbell },
          { key: "ROUTINES", label: "Routines", count: null, icon: Folder },
          { key: "HISTORY", label: "History", count: sessions.length, icon: History },
          { key: "PRS", label: "PRs", count: prs.length, icon: Trophy },
        ] as const
      ).map((tab) => {
        const Icon = tab.icon;
        const active = activeTab === tab.key;
        return (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key)}
            className={`flex-1 sm:flex-none min-h-[44px] px-2 sm:px-3.5 rounded-xl text-[11px] sm:text-xs font-bold whitespace-nowrap inline-flex items-center justify-center gap-1 transition-surface focus-gold ${
              active
                ? "bg-[#DBA12C] text-[#0A0A0C] shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>
              {tab.label}
              {tab.count !== null ? ` (${tab.count})` : ""}
            </span>
          </button>
        );
      })}
    </div>
  );

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <Loader2 className="w-8 h-8 animate-spin text-[color:var(--brand-accent-text)]" aria-hidden="true" />
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto space-y-4 sm:space-y-6 pb-24 sm:pb-20">
      <RestTimer
        isOpen={isRestTimerOpen}
        onClose={() => setIsRestTimerOpen(false)}
        exerciseName={currentRestExercise}
        initialSeconds={restInitialSeconds}
        triggerId={restTriggerId}
      />

      {isLibraryOpen && (
        <ExerciseLibraryModal
          isOpen={isLibraryOpen}
          onClose={() => setIsLibraryOpen(false)}
          mode="explorer"
        />
      )}

      {isToolsOpen && <GymToolsModal isOpen={isToolsOpen} onClose={() => setIsToolsOpen(false)} />}

      {isQuickStartOpen && (
        <QuickStartWorkoutModal
          isOpen={isQuickStartOpen}
          onClose={() => setIsQuickStartOpen(false)}
          unit={unit}
          onStartDraft={(draft) => {
            setActiveDraft(draft);
            setSavedDraft(draft);
            setActiveTab("ROUTINE");
          }}
        />
      )}

      {/* Top Navigation */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        {switcher}
        {!activeDraft && (
          <div className="grid grid-cols-3 sm:flex sm:flex-wrap sm:items-center gap-2">
            <button
              type="button"
              onClick={() => setIsLibraryOpen(true)}
              className="touch-target px-2 sm:px-3.5 rounded-xl bg-muted/60 hover:bg-muted active:scale-[0.98] text-foreground border border-border text-[11px] sm:text-xs font-semibold whitespace-nowrap inline-flex items-center justify-center gap-1 sm:gap-1.5 transition-surface focus-gold"
            >
              <BookOpen className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 text-[color:var(--brand-accent-text)]" aria-hidden="true" />
              Form Guide
            </button>
            <button
              type="button"
              onClick={() => setIsToolsOpen(true)}
              className="touch-target px-2 sm:px-3.5 rounded-xl bg-muted/60 hover:bg-muted active:scale-[0.98] text-foreground border border-border text-[11px] sm:text-xs font-semibold whitespace-nowrap inline-flex items-center justify-center gap-1 sm:gap-1.5 transition-surface focus-gold"
            >
              <Calculator className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0 text-[color:var(--brand-accent-text)]" aria-hidden="true" />
              Plate &amp; 1RM
            </button>
            <button
              type="button"
              onClick={() => setIsQuickStartOpen(true)}
              className="touch-target px-2 sm:px-3.5 rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] text-[11px] sm:text-xs font-bold whitespace-nowrap inline-flex items-center justify-center gap-1 sm:gap-1.5 transition-surface active:scale-[0.98] focus-gold"
            >
              <Plus className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" aria-hidden="true" /> Quick Start
            </button>
          </div>
        )}
      </div>

      {/* Unfinished Draft Recovery Banner */}
      {!activeDraft && savedDraft && (
        <div className="glass-panel p-4 rounded-2xl border border-[#DBA12C]/45 bg-[#DBA12C]/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="text-xs font-mono-metric font-bold uppercase tracking-wider text-[color:var(--brand-accent-text)]">
              Unfinished Session Saved
            </div>
            <div className="text-sm font-bold text-foreground mt-0.5">
              {savedDraft.title} · {savedDraft.exercises.length} exercises
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                clearDraftSession();
                setSavedDraft(null);
              }}
              className="min-h-[40px] px-3.5 rounded-xl bg-muted text-foreground text-xs font-semibold"
            >
              Discard
            </button>
            <button
              type="button"
              onClick={() => setActiveDraft(savedDraft)}
              className="min-h-[40px] px-4 rounded-xl bg-[#DBA12C] text-[#0A0A0C] text-xs font-bold inline-flex items-center gap-1.5 focus-gold"
            >
              <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" /> Resume Workout
            </button>
          </div>
        </div>
      )}

      {/* Active Live Workout Mode */}
      {activeDraft ? (
        <LiveWorkoutLogger
          initialDraft={activeDraft}
          onDraftChange={(next) => setSavedDraft(next)}
          onOpenRestTimer={openRestTimer}
          onFinished={() => {
            setActiveDraft(null);
            setSavedDraft(null);
            void queryClient.invalidateQueries({ queryKey: ["myWorkoutSessions"] });
            void queryClient.invalidateQueries({ queryKey: ["myWorkoutPrs"] });
            void queryClient.invalidateQueries({ queryKey: ["myWorkoutRoutine"] });
            setActiveTab("HISTORY");
          }}
          onCancel={() => {
            setActiveDraft(null);
            setSavedDraft(null);
          }}
        />
      ) : (
        <>
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-3xl font-bold text-foreground">
                  {routine?.title || "My Workout Studio"}
                </h1>
                {routine && (
                  <span className="font-mono-metric text-[11px] px-2.5 py-0.5 rounded-full bg-[#DBA12C]/15 text-[color:var(--brand-accent-text)] border border-[#DBA12C]/30 font-semibold">
                    Admin Prescribed
                  </span>
                )}
              </div>
              <p className="text-muted-foreground text-sm mt-1">
                Log live sets with PR tracking, RPE/RIR ratings, history editing, and instant rest timers.
              </p>
            </div>
            {routine?.createdAt && (
              <div className="flex items-center gap-1.5 font-mono-metric text-xs text-[color:var(--brand-accent-text)] bg-[#DBA12C]/10 px-3.5 min-h-[40px] rounded-xl border border-[#DBA12C]/25 font-medium w-fit">
                <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                Issued: {new Date(routine.createdAt).toLocaleDateString("en-IN")}
              </div>
            )}
          </div>

          {subTabs}

          {activeTab === "ROUTINES" && (
            <RoutinesPanel onStartRoutine={startPersonalRoutine} />
          )}

          {activeTab === "HISTORY" && (
            <WorkoutHistoryPanel sessions={sessions} unit={unit} isLoading={loadingSessions} />
          )}

          {activeTab === "PRS" && (
            <PersonalRecordsPanel records={prs} unit={unit} isLoading={loadingPrs} />
          )}

          {activeTab === "ROUTINE" && (
            <>
              {(isError || !routine) ? (
                <div className="glass-panel p-6 sm:p-10 text-center border border-[#DBA12C]/35 rounded-3xl space-y-3.5 sm:space-y-4">
                  <Dumbbell className="w-14 h-14 text-muted-foreground/40 mx-auto" aria-hidden="true" />
                  <h2 className="text-xl font-bold text-foreground">No Assigned Routine Yet</h2>
                  <p className="text-muted-foreground text-sm max-w-md mx-auto">
                    Your trainer hasn&apos;t prescribed a plan yet. You can still train immediately with a Freestyle session or one of our 4 starter splits.
                  </p>
                  <button
                    type="button"
                    onClick={() => setIsQuickStartOpen(true)}
                    className="min-h-[44px] px-5 rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] font-bold text-sm inline-flex items-center gap-2 focus-gold"
                  >
                    <Play className="w-4 h-4 fill-current" aria-hidden="true" /> Start a Workout Now
                  </button>
                </div>
              ) : (
                <>
                  {routine.notes && (
                    <div className="glass-panel p-5 bg-gradient-to-r from-[#DBA12C]/15 to-transparent border-l-4 border-l-[#DBA12C] rounded-2xl">
                      <h3 className="text-sm font-bold text-[color:var(--brand-accent-text)] flex items-center gap-1.5 mb-1">
                        <Award className="w-4 h-4" aria-hidden="true" /> Trainer Routine Notes
                      </h3>
                      <p className="text-muted-foreground text-sm whitespace-pre-wrap leading-relaxed">
                        {routine.notes}
                      </p>
                    </div>
                  )}

                  {/* Day Selection Strip */}
                  <div className="flex gap-2 overflow-x-auto pb-2 scrollbar-none">
                    {WEEK_DAYS.map((day) => {
                      const isSelected = selectedDay === day;
                      const isToday = todayName === day;
                      const hasContent =
                        Boolean(exercisesData[day]?.trim()) ||
                        structuredDays.some((sd) => (sd.dayKey || sd.dayName || "").toLowerCase().includes(day));
                      return (
                        <button
                          key={day}
                          type="button"
                          onClick={() => setSelectedDay(day)}
                          className={`px-4 py-3 rounded-2xl border text-left transition-surface flex-shrink-0 min-w-[130px] focus-gold ${
                            isSelected
                              ? "bg-[#DBA12C] text-[#0A0A0C] font-bold border-[#DBA12C] shadow-md"
                              : "bg-card/60 hover:bg-card border-border/70 text-foreground"
                          }`}
                        >
                          <div className="flex items-center justify-between text-xs font-semibold capitalize">
                            <span>{day.slice(0, 3)}</span>
                            {isToday && (
                              <span
                                className={`text-[10px] px-1.5 py-0.5 rounded font-black uppercase ${
                                  isSelected ? "bg-[#0A0A0C]/20 text-[#0A0A0C]" : "bg-[#DBA12C]/20 text-[color:var(--brand-accent-text)]"
                                }`}
                              >
                                Today
                              </span>
                            )}
                          </div>
                          <div className="text-sm font-bold capitalize mt-1 truncate">{day}</div>
                          <div
                            className={`text-[11px] mt-0.5 truncate ${
                              isSelected ? "text-[#0A0A0C]/80 font-medium" : "text-muted-foreground"
                            }`}
                          >
                            {hasContent ? "Workout Assigned" : "Rest Day"}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Main Grid */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                    <div className="lg:col-span-8 space-y-5">
                      <div className="glass-panel p-5 sm:p-6 rounded-3xl border border-border/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div>
                          <div className="flex items-center gap-2 text-xs uppercase tracking-wider font-bold text-[color:var(--brand-accent-text)]">
                            <Star className="w-4 h-4 fill-current" aria-hidden="true" />
                            <span>{selectedDay} Schedule</span>
                          </div>
                          <h2 className="text-2xl font-black text-foreground mt-1">
                            {matchedStructuredDay?.dayName ||
                              exercisesData[selectedDay]?.split("\n")[0] ||
                              "Rest & Recovery"}
                          </h2>
                          {matchedStructuredDay?.dayNote && (
                            <p className="text-xs text-muted-foreground mt-1">
                              {matchedStructuredDay.dayNote}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={startSelectedDay}
                          className="px-6 py-3.5 rounded-2xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] font-bold text-sm gold-glow-sm flex items-center justify-center gap-2 transition-surface active:scale-[0.98] focus-gold touch-target"
                        >
                          <Play className="w-4 h-4 fill-[#0A0A0C]" aria-hidden="true" /> Start Workout
                        </button>
                      </div>

                      <div className="glass-panel p-5 sm:p-6 rounded-3xl border border-border/80 space-y-3">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                          Prescribed Exercises for {selectedDay}
                        </h3>

                        {matchedStructuredDay && matchedStructuredDay.exercises.length > 0 ? (
                          <div className="space-y-2.5">
                            {matchedStructuredDay.exercises.map((item, idx) => (
                              <div
                                key={`${item.exerciseId}-${idx}`}
                                className="p-3.5 rounded-2xl bg-muted/25 border border-border/50 flex items-start justify-between gap-3"
                              >
                                <div className="flex items-start gap-3 min-w-0">
                                  <span className="w-6 h-6 rounded-lg bg-[#DBA12C]/15 text-[color:var(--brand-accent-text)] font-mono-metric font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                                    {idx + 1}
                                  </span>
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="font-bold text-sm text-foreground">
                                        {item.exercise?.name || "Exercise"}
                                      </span>
                                      {item.supersetGroup && (
                                        <span className="text-[10px] font-mono-metric font-bold px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-500/30">
                                          SS {item.supersetGroup}
                                        </span>
                                      )}
                                      {item.perSide && (
                                        <span className="text-[10px] font-mono-metric px-1.5 py-0.5 rounded bg-muted text-muted-foreground border border-border">
                                          per side
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-xs text-muted-foreground mt-0.5">
                                      {[
                                        `${item.sets} × ${item.reps}`,
                                        item.restSeconds ? `${item.restSeconds}s rest` : null,
                                        item.targetRir !== null && item.targetRir !== undefined
                                          ? `Target ${item.targetRir} RIR`
                                          : null,
                                        item.backupExercise?.name
                                          ? `Alt: ${item.backupExercise.name}`
                                          : null,
                                      ]
                                        .filter(Boolean)
                                        .join(" · ")}
                                    </p>
                                    {item.notes && (
                                      <p className="text-[11px] text-muted-foreground mt-1 italic">
                                        {item.notes}
                                      </p>
                                    )}
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : exercisesData[selectedDay]?.trim() ? (
                          <div className="space-y-2.5">
                            {exercisesData[selectedDay]
                              .split("\n")
                              .filter((l) => l.trim().length > 0)
                              .map((line, i) => (
                                <div
                                  key={i}
                                  className="flex items-start gap-3 p-3.5 rounded-2xl bg-muted/20 border border-border/40"
                                >
                                  <div className="w-2 h-2 rounded-full bg-[#DBA12C] mt-2 flex-shrink-0" />
                                  <span className="text-sm font-medium text-foreground leading-relaxed">
                                    {line}
                                  </span>
                                </div>
                              ))}
                          </div>
                        ) : (
                          <div className="py-12 text-center text-muted-foreground space-y-2">
                            <Flame className="w-10 h-10 text-muted-foreground/30 mx-auto" aria-hidden="true" />
                            <p className="font-semibold text-foreground text-sm">Scheduled Rest Day</p>
                            <p className="text-xs">
                              Take time to stretch, hydrate, and recover, or tap Quick Start for optional work.
                            </p>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="lg:col-span-4 space-y-5">
                      <div className="space-y-2">
                        <div className="flex items-center justify-between px-1">
                          <h3 className="font-bold text-sm text-foreground">Targeted Anatomy</h3>
                          <span className="text-xs text-[color:var(--brand-accent-text)] font-semibold capitalize">
                            {selectedDay} Muscles
                          </span>
                        </div>
                        <BodyMap highlightedMuscles={currentDayMuscles} />
                      </div>

                      <div className="p-5 rounded-2xl glass-panel border border-border/80 bg-gradient-to-br from-[#DBA12C]/10 to-transparent space-y-3">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-[#DBA12C]/20 text-[color:var(--brand-accent-text)] flex items-center justify-center">
                            <BookOpen className="w-4 h-4" aria-hidden="true" />
                          </div>
                          <div>
                            <h4 className="font-bold text-sm text-foreground">Form &amp; Technique</h4>
                            <p className="text-xs text-muted-foreground">Studio exercise guide</p>
                          </div>
                        </div>
                        <p className="text-xs text-muted-foreground leading-relaxed">
                          Search our 1,324-exercise library for equipment filters, muscle targets, demo visuals, and step-by-step cues.
                        </p>
                        <button
                          type="button"
                          onClick={() => setIsLibraryOpen(true)}
                          className="w-full min-h-[40px] rounded-xl bg-muted/60 hover:bg-muted text-foreground border border-border text-xs font-bold transition-surface focus-gold"
                        >
                          Browse Exercise Library
                        </button>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
