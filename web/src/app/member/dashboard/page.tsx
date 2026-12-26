"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  BedDouble,
  Check,
  CreditCard,
  Dumbbell,
  Flame,
  Loader2,
  Play,
  QrCode,
  ShieldCheck,
  TrendingUp,
  Utensils,
} from "lucide-react";
import { fetchMyProfile } from "@/lib/api/portal";
import {
  fetchMyPortalSummary,
  type MemberRoutineTemplateRecord,
} from "@/lib/api/member-portal";
import { RoutineFolderCard } from "@/components/member/RoutineFolderCard";
import {
  type ActiveWorkoutDraft,
  makeClientId,
  normalizeExerciseKey,
  saveDraftSession,
} from "@/lib/fitness/workout-helpers";
import { detectMusclesFromText } from "@/data/muscles";

const QRCodeSVG = dynamic(() => import("qrcode.react").then((m) => m.QRCodeSVG), {
  ssr: false,
  loading: () => <div className="w-[164px] h-[164px] animate-pulse rounded-xl bg-muted/40" />,
});

const BodyMap = dynamic(() => import("@/components/BodyMap"), { ssr: false });

export default function MemberDashboard() {
  const router = useRouter();

  const { data: profileData, isLoading: profileLoading } = useQuery({
    queryKey: ["myProfile"],
    queryFn: fetchMyProfile,
  });

  const { data: summaryData, isLoading: summaryLoading } = useQuery({
    queryKey: ["myPortalSummary"],
    queryFn: fetchMyPortalSummary,
  });

  const profile = profileData?.data;
  const summary = summaryData?.data;
  const activeSubscription = profile?.subscriptions?.[0];

  const [mountTimeMs] = useState(() => Date.now());

  const daysRemaining = useMemo(() => {
    if (!activeSubscription?.endDate) return 0;
    const diff = new Date(activeSubscription.endDate).getTime() - mountTimeMs;
    return Math.max(0, Math.ceil(diff / 86_400_000));
  }, [activeSubscription, mountTimeMs]);

  const todayLabel = useMemo(() => {
    return new Date().toLocaleDateString("en-IN", {
      weekday: "long",
      month: "short",
      day: "numeric",
    });
  }, []);

  const todayRoutine = summary?.todayRoutine ?? null;
  const todayMuscles = useMemo(() => {
    if (!todayRoutine?.exercises?.length) return [];
    const text = todayRoutine.exercises
      .map((e) => `${e.muscleGroup || ""} ${e.exerciseName || ""}`)
      .join(" ");
    return detectMusclesFromText(text);
  }, [todayRoutine]);

  const launchRoutine = (routine: MemberRoutineTemplateRecord) => {
    const unit = summary?.preferences?.preferredUnit === "lb" ? "lb" : "kg";
    const draft: ActiveWorkoutDraft = {
      clientSessionId: makeClientId("sess"),
      routineDayName: routine.title,
      title: routine.title,
      startedAt: new Date().toISOString(),
      effortMode: summary?.preferences?.effortMode === "RPE" ? "RPE" : "RIR",
      unit,
      exercises: (routine.exercises || []).map((ex) => ({
        clientKey: makeClientId("ex"),
        exerciseId: ex.exerciseId ?? null,
        exerciseKey: normalizeExerciseKey(ex.exerciseName),
        name: ex.exerciseName,
        muscleGroup: ex.muscleGroup ?? null,
        equipment: ex.equipment ?? null,
        supersetGroup: ex.supersetGroup ?? null,
        restSeconds: ex.restSeconds ?? summary?.preferences?.restDefaultSeconds ?? 90,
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
    saveDraftSession(draft);
    router.push("/member/workout");
  };

  if (profileLoading || summaryLoading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <Loader2 className="w-8 h-8 animate-spin text-[color:var(--brand-accent-text)]" aria-hidden="true" />
      </div>
    );
  }

  const week = summary?.thisWeek;
  const goalDays = Math.max(1, week?.weeklyGoalDays ?? 4);
  const doneDays = week?.daysTrained ?? 0;
  const goalRatio = Math.min(1, doneDays / goalDays);
  const ringCircumference = 2 * Math.PI * 22;
  const ringDashOffset = ringCircumference * (1 - goalRatio);

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-8">
      {/* Today Header + Streak Flame Pill */}
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="font-mono-metric text-[11px] uppercase tracking-[0.2em] text-muted-foreground">
            Today · {profile?.user?.firstName || "Athlete"}
          </p>
          <h1 className="font-display text-xl sm:text-4xl font-extrabold tracking-tight text-foreground mt-0.5">
            {todayLabel}
          </h1>
        </div>
        <div className="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-full bg-card border border-border font-mono-metric text-sm font-extrabold text-foreground shadow-sm">
          <Flame className="w-4 h-4 text-[color:var(--brand-accent-text)] fill-current" aria-hidden="true" />
          <span>{summary?.streakDays ?? 0}</span>
        </div>
      </div>

      {/* Hero Today's Routine Card */}
      <div className="glass-panel rounded-3xl border border-[#DBA12C]/35 p-5 sm:p-6 bg-gradient-to-br from-[#DBA12C]/12 via-card/60 to-transparent overflow-hidden">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
          <div className="sm:col-span-7 space-y-3">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-mono-metric uppercase tracking-wider font-bold text-[color:var(--brand-accent-text)]">
              <span className="w-2 h-2 rounded-full bg-[#DBA12C]" aria-hidden="true" />
              <span>
                {summary?.preferences?.planMode === "ROTATION"
                  ? "Next in Rotation"
                  : "Today's Routine"}
              </span>
            </div>

            <h2 className="font-display text-2xl sm:text-3xl font-black text-foreground">
              {todayRoutine?.title || summary?.assignedWorkoutTitle || "Build Your Session"}
            </h2>

            <p className="text-sm text-muted-foreground">
              {week?.trainedToday
                ? "Done for today. Strong work keeping the streak alive."
                : todayRoutine
                  ? `${todayRoutine.exercises.length} exercises ready. Tap start to log sets & PRs.`
                  : "Tap muscles on the body map to generate a custom workout instantly."}
            </p>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              {todayRoutine ? (
                <button
                  type="button"
                  onClick={() => launchRoutine(todayRoutine)}
                  className="min-h-[48px] px-6 rounded-2xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] text-sm font-extrabold inline-flex items-center justify-center gap-2 gold-glow-sm active:scale-[0.98] transition-surface focus-gold"
                >
                  <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                  {week?.trainedToday ? "Train again" : "Start session"}
                </button>
              ) : (
                <Link
                  href="/member/train"
                  className="min-h-[48px] px-6 rounded-2xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] text-sm font-extrabold inline-flex items-center justify-center gap-2 gold-glow-sm active:scale-[0.98] transition-surface focus-gold"
                >
                  <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                  Tap muscles to train
                </Link>
              )}
              <Link
                href="/member/workout"
                className="min-h-[48px] px-4 rounded-2xl bg-secondary/80 hover:bg-secondary border border-border text-foreground text-xs font-bold inline-flex items-center justify-center gap-1.5 focus-gold"
              >
                <Dumbbell className="w-4 h-4" aria-hidden="true" />
                Open Studio
              </Link>
            </div>
          </div>

          <div className="sm:col-span-5 hidden sm:block max-w-[240px] ml-auto w-full">
            <BodyMap highlightedMuscles={todayMuscles} showLabels={false} showHeader={false} className="p-3 bg-transparent border-border/40" />
          </div>
        </div>
      </div>

      {/* 7-Day Week Strip */}
      <div className="glass-panel rounded-2xl border border-border/80 px-3 py-4 grid grid-cols-7 gap-1.5 text-center">
        {(week?.strip ?? []).map((day) => (
          <div key={day.dateKey} className="flex flex-col items-center gap-1.5">
            <span
              className={`font-mono-metric text-[11px] font-bold ${
                day.isToday ? "text-[color:var(--brand-accent-text)]" : "text-muted-foreground"
              }`}
            >
              {day.label}
            </span>
            <div
              className={`w-9 h-9 rounded-full flex items-center justify-center border transition-surface ${
                day.trained
                  ? "bg-[#DBA12C] text-[#0A0A0C] border-[#DBA12C] shadow-sm"
                  : day.isToday
                    ? "bg-[#DBA12C]/15 text-[color:var(--brand-accent-text)] border-[#DBA12C]/60"
                    : "bg-muted/35 text-muted-foreground/60 border-border/60"
              }`}
              title={day.trained ? "Trained" : day.isFuture ? "Upcoming" : "Rest day"}
            >
              {day.trained ? (
                <Check className="w-4 h-4 stroke-[3]" aria-hidden="true" />
              ) : (
                <BedDouble className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </div>
          </div>
        ))}
      </div>

      {/* This Week Telemetry Card with Circular Goal Ring */}
      <div className="glass-panel rounded-3xl border border-border/80 p-5 sm:p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xs font-mono-metric font-bold uppercase tracking-[0.18em] text-muted-foreground">
            This week
          </h2>
          <Link
            href="/member/progress"
            className="min-h-[44px] px-2 -mr-2 text-xs font-bold text-[color:var(--brand-accent-text)] inline-flex items-center gap-1 hover:underline rounded-lg focus-gold"
          >
            Progress <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        </div>

        <div className="grid grid-cols-4 gap-3 items-center">
          <div>
            <p className="text-[10px] font-mono-metric uppercase text-muted-foreground">Volume</p>
            <p className="font-display font-extrabold text-xl sm:text-2xl text-foreground font-mono-metric mt-0.5">
              {week?.volumeTonnes ?? 0}
              <span className="text-xs font-normal text-muted-foreground ml-0.5">t</span>
            </p>
          </div>
          <div>
            <p className="text-[10px] font-mono-metric uppercase text-muted-foreground">Sets</p>
            <p className="font-display font-extrabold text-xl sm:text-2xl text-foreground font-mono-metric mt-0.5">
              {week?.sets ?? 0}
            </p>
          </div>
          <div>
            <p className="text-[10px] font-mono-metric uppercase text-muted-foreground">PRs</p>
            <p className="font-display font-extrabold text-xl sm:text-2xl text-[color:var(--brand-accent-text)] font-mono-metric mt-0.5">
              {week?.prs ?? 0}
            </p>
          </div>
          <div className="flex flex-col items-end">
            <div className="relative w-14 h-14">
              <svg viewBox="0 0 56 56" className="w-14 h-14 -rotate-90">
                <circle
                  cx="28"
                  cy="28"
                  r="22"
                  fill="none"
                  strokeWidth="5"
                  className="stroke-muted/50"
                />
                <circle
                  cx="28"
                  cy="28"
                  r="22"
                  fill="none"
                  strokeWidth="5"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringDashOffset}
                  className="stroke-[#DBA12C] transition-all duration-500"
                />
              </svg>
              <span className="absolute inset-0 flex items-center justify-center font-mono-metric text-[11px] font-extrabold text-foreground">
                {doneDays}/{goalDays}
              </span>
            </div>
            <span className="text-[10px] font-mono-metric text-muted-foreground mt-0.5">days</span>
          </div>
        </div>
      </div>

      {/* Stacked Routine Folder Cards */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg font-extrabold text-foreground">Your Routines</h2>
          <Link
            href="/member/workout?tab=routines"
            className="text-xs font-bold px-4 min-h-[44px] rounded-full bg-secondary border border-border text-foreground inline-flex items-center gap-1 hover:border-[#DBA12C]/50 focus-gold"
          >
            See all
          </Link>
        </div>

        {(summary?.routines?.length ?? 0) === 0 ? (
          <div className="glass-panel rounded-2xl border border-dashed border-border p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="font-bold text-sm text-foreground">Create your first personal routine</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Group Push / Pull / Legs into colored folders with weekly or rotation scheduling.
              </p>
            </div>
            <Link
              href="/member/workout?tab=routines"
              className="min-h-[44px] px-4 rounded-xl bg-[#DBA12C] text-[#0A0A0C] text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap focus-gold"
            >
              <Dumbbell className="w-4 h-4" aria-hidden="true" /> Open Routines
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {(summary?.routines ?? []).slice(0, 6).map((routine) => (
              <RoutineFolderCard
                key={routine.id}
                routine={routine}
                onStart={launchRoutine}
                onOpen={() => router.push("/member/workout?tab=routines")}
              />
            ))}
          </div>
        )}
      </div>

      {/* Lakzee Studio Check-In Pass & Quick Studio Links */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <div className="lg:col-span-5 glass-panel rounded-3xl border border-border/80 p-5 flex flex-col items-center justify-center text-center gap-3">
          <div className="inline-flex items-center gap-1.5 text-xs font-mono-metric font-bold uppercase tracking-wider text-[color:var(--brand-accent-text)]">
            <QrCode className="w-4 h-4" aria-hidden="true" />
            <span>Studio Check-In Pass</span>
          </div>
          <div className="p-3 bg-white rounded-2xl shadow-sm">
            {profile?.qrCode ? (
              <QRCodeSVG value={profile.qrCode} size={156} />
            ) : (
              <div className="w-[156px] h-[156px] flex items-center justify-center text-xs text-muted-foreground">
                No QR Issued
              </div>
            )}
          </div>
          <p className="font-mono-metric text-xs font-bold text-foreground">
            {profile?.memberId || "LAKZEE MEMBER"}
          </p>
        </div>

        <div className="lg:col-span-7 glass-panel rounded-3xl border border-border/80 p-5 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 text-xs font-mono-metric font-bold uppercase tracking-wider text-muted-foreground">
              <ShieldCheck className="w-4 h-4 text-[color:var(--brand-accent-text)]" aria-hidden="true" />
              <span>Membership Status</span>
            </div>
            {activeSubscription ? (
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-display text-xl font-black text-foreground">
                  {activeSubscription.plan?.name || "Active Plan"}
                </h3>
                <span className="font-mono-metric text-xs font-bold px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                  {daysRemaining} days left
                </span>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No active membership subscription found.</p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <Link
              href="/member/train"
              className="p-3.5 rounded-2xl bg-secondary/60 hover:bg-secondary border border-border text-xs font-bold text-foreground inline-flex items-center gap-2 focus-gold"
            >
              <Play className="w-4 h-4 text-[color:var(--brand-accent-text)]" aria-hidden="true" />
              Tap to Train
            </Link>
            <Link
              href="/member/progress"
              className="p-3.5 rounded-2xl bg-secondary/60 hover:bg-secondary border border-border text-xs font-bold text-foreground inline-flex items-center gap-2 focus-gold"
            >
              <TrendingUp className="w-4 h-4 text-[color:var(--brand-accent-text)]" aria-hidden="true" />
              Progress &amp; PRs
            </Link>
            <Link
              href="/member/diet"
              className="p-3.5 rounded-2xl bg-secondary/60 hover:bg-secondary border border-border text-xs font-bold text-foreground inline-flex items-center gap-2 focus-gold"
            >
              <Utensils className="w-4 h-4 text-[color:var(--brand-accent-text)]" aria-hidden="true" />
              Diet Chart
            </Link>
            <Link
              href="/member/subscriptions"
              className="p-3.5 rounded-2xl bg-secondary/60 hover:bg-secondary border border-border text-xs font-bold text-foreground inline-flex items-center gap-2 focus-gold"
            >
              <CreditCard className="w-4 h-4 text-[color:var(--brand-accent-text)]" aria-hidden="true" />
              Plans &amp; Bills
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
