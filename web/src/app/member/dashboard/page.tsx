/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { motion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { fetchMyProfile, fetchMyAttendance } from "@/lib/api/portal";
import { SEMANTIC_STYLES, getMembershipSemantic } from "@/lib/semantic-colors";
import {
  Loader2,
  CalendarCheck,
  Clock,
  ShieldCheck,
  Dumbbell,
  ArrowRight,
  UserCircle,
  Utensils,
  CreditCard,
} from "lucide-react";
import Link from "next/link";
import dynamic from "next/dynamic";

const QRCodeSVG = dynamic(() => import("qrcode.react").then((m) => m.QRCodeSVG), {
  ssr: false,
  loading: () => <div className="w-[200px] h-[200px] animate-pulse rounded bg-muted/40" />,
});
const ActivityHeatmap = dynamic(() => import("@/components/ActivityHeatmap"), {
  ssr: false,
});

export default function MemberDashboard() {
  const { data: profileData, isLoading: profileLoading } = useQuery({
    queryKey: ["myProfile"],
    queryFn: fetchMyProfile,
  });

  const { data: attendanceData, isLoading: attendanceLoading } = useQuery({
    queryKey: ["myAttendance"],
    queryFn: fetchMyAttendance,
  });

  if (profileLoading || attendanceLoading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <Loader2 className="w-8 h-8 animate-spin text-brand-gold" />
      </div>
    );
  }

  const profile = profileData?.data;
  const recentAttendance = attendanceData?.data || [];
  const activeSubscription = profile?.subscriptions?.[0];
  
  // Calculate days remaining
  let daysRemaining = 0;
  if (activeSubscription) {
    const end = new Date(activeSubscription.endDate);
    const now = new Date();
    const diff = end.getTime() - now.getTime();
    daysRemaining = Math.max(0, Math.ceil(diff / (1000 * 3600 * 24)));
  }

  // Calculate 7-day rolling attendance pips using local studio calendar dates (IST-safe)
  const toLocalYmd = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const last7DayFlags = Array.from({ length: 7 }, (_, idx) => {
    const target = new Date();
    target.setDate(target.getDate() - (6 - idx));
    const ymd = toLocalYmd(target);
    return recentAttendance.some((log: any) => {
      const raw = log?.date || log?.checkIn;
      if (!raw) return false;
      const parsed = new Date(raw);
      return !Number.isNaN(parsed.getTime()) && toLocalYmd(parsed) === ymd;
    });
  });

  return (
    <div className="space-y-7 pb-12">
      {/* Editorial Header + Compact Tier Pill */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-border">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-[#DBA12C]" aria-hidden="true" />
            <p className="font-mono-metric text-[11px] uppercase tracking-[0.2em] text-muted-foreground">
              Lakzee Fitness Studio
            </p>
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight">
            Welcome Back, {profile?.user?.firstName}!
          </h1>
          <div className="flex flex-wrap items-center gap-2.5">
            {activeSubscription ? (
              <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-secondary/70 border border-border text-xs font-medium text-foreground">
                <span>Tier: {activeSubscription.plan?.name}</span>
                <span className="font-mono-metric font-bold text-[#F2C14E]">
                  {daysRemaining} days left
                </span>
              </span>
            ) : (
              <p className="text-sm text-muted-foreground">Ready to train on the Obsidian floor today?</p>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Rack Tag Check-In Pass & Telemetry + 2x2 Quick Links */}
        <div className="lg:col-span-1 space-y-5">
          {/* 2-Column Telemetry Strip */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            className="grid grid-cols-2 gap-3.5"
          >
            <div className="glass-panel p-4 border border-border rounded-2xl flex flex-col justify-between gap-3">
              <p className="font-mono-metric text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                7-Day Activity
              </p>
              <p className="font-display text-3xl font-extrabold font-mono-metric text-foreground">
                {last7DayFlags.filter(Boolean).length}
              </p>
              <div className="flex items-center gap-1.5" aria-label="7 day attendance streak">
                {last7DayFlags.map((visited, idx) => (
                  <span
                    key={idx}
                    className={`w-2.5 h-2.5 rounded-full border ${
                      visited
                        ? "bg-[#DBA12C] border-[#F2C14E]"
                        : "bg-transparent border-foreground/30"
                    }`}
                  />
                ))}
              </div>
            </div>
            <div className="glass-panel p-4 border border-border rounded-2xl flex flex-col justify-between gap-2">
              <p className="font-mono-metric text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                Studio Visits
              </p>
              <p className="font-display text-3xl font-extrabold font-mono-metric text-foreground">
                {recentAttendance.length}
              </p>
              <p className="font-mono-metric text-[11px] text-muted-foreground truncate">
                {profile?.trainer ? `Coach: ${profile.trainer.firstName}` : "Open Gym"}
              </p>
            </div>
          </motion.div>

          {/* Rack Tag QR Pass Hero */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.05 }}
            className="space-y-3"
          >
            <div className="flex items-center justify-between px-1">
              <h2 className="font-display text-base font-bold text-foreground">Your Check-In Pass</h2>
              <span className="font-mono-metric text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                Studio Tag
              </span>
            </div>

            <div className="glass-card p-6 rounded-2xl border border-[#DBA12C]/30 flex flex-col items-center justify-center relative overflow-hidden gold-glow-sm">
              <div className="absolute inset-0 bg-gradient-to-br from-[#DBA12C]/8 to-transparent pointer-events-none" />
              {/* Rack Tag Grommet Pin */}
              <span
                aria-hidden="true"
                className="w-2.5 h-2.5 rounded-full bg-background/80 border border-border mb-4 relative z-10"
              />

              <div className="bg-white p-4 rounded-2xl shadow-[0_0_24px_rgba(219,161,44,0.22)] mb-5 relative z-10">
                <QRCodeSVG
                  value={profile?.qrCode || "invalid"}
                  size={196}
                  bgColor="#ffffff"
                  fgColor="#000000"
                  level="H"
                />
              </div>

              <div className="w-full pt-3 border-t border-border/80 flex items-end justify-between gap-3 relative z-10">
                <div>
                  <p className="font-mono-metric text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                    Member ID
                  </p>
                  <p className="text-sm font-bold text-brand-gold font-mono-metric tracking-wider mt-0.5">
                    ID: {profile?.memberId}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-mono-metric text-[10px] uppercase tracking-[0.16em] text-muted-foreground">
                    Expires
                  </p>
                  <p className="text-xs font-semibold font-mono-metric text-[#F2C14E] mt-0.5">
                    {activeSubscription
                      ? new Date(activeSubscription.endDate).toLocaleDateString()
                      : "No Active Plan"}
                  </p>
                </div>
              </div>
            </div>
          </motion.div>

          {/* 2x2 Sleek Quick Access Tiles */}
          <div className="grid grid-cols-2 gap-3">
            <Link
              href="/member/workout"
              className="glass-panel glass-card-interactive p-4 rounded-2xl border border-border hover:border-[#DBA12C]/40 flex flex-col justify-between min-h-[82px] focus-gold"
            >
              <Dumbbell className="w-5 h-5 text-[#F2C14E]" aria-hidden="true" />
              <span className="text-sm font-bold text-foreground mt-3">Workouts</span>
            </Link>
            <Link
              href="/member/diet"
              className="glass-panel glass-card-interactive p-4 rounded-2xl border border-border hover:border-[#DBA12C]/40 flex flex-col justify-between min-h-[82px] focus-gold"
            >
              <Utensils className="w-5 h-5 text-[#F2C14E]" aria-hidden="true" />
              <span className="text-sm font-bold text-foreground mt-3">Diet Chart</span>
            </Link>
            <Link
              href="/member/attendance"
              className="glass-panel glass-card-interactive p-4 rounded-2xl border border-border hover:border-[#DBA12C]/40 flex flex-col justify-between min-h-[82px] focus-gold"
            >
              <CalendarCheck className="w-5 h-5 text-[#F2C14E]" aria-hidden="true" />
              <span className="text-sm font-bold text-foreground mt-3">Attendance</span>
            </Link>
            <Link
              href="/member/subscriptions"
              className="glass-panel glass-card-interactive p-4 rounded-2xl border border-border hover:border-[#DBA12C]/40 flex flex-col justify-between min-h-[82px] focus-gold"
            >
              <CreditCard className="w-5 h-5 text-[#F2C14E]" aria-hidden="true" />
              <span className="text-sm font-bold text-foreground mt-3">Subscriptions</span>
            </Link>
          </div>
        </div>

        {/* Right Column: Subscription & Activity */}
        <div className="lg:col-span-2 space-y-6">
          <motion.div 
            initial={{ opacity: 0, x: 20 }}
            animate={{ opacity: 1, x: 0 }}
            className="glass-panel p-8 border border-brand-gold/20 relative overflow-hidden group"
          >
            <div className="absolute top-0 right-0 p-8 opacity-5 group-hover:opacity-10 transition-opacity">
              <ShieldCheck className="w-32 h-32 text-brand-gold" />
            </div>
            
            <div className="relative z-10 flex flex-col md:flex-row gap-6 md:items-end justify-between">
              <div>
                <h2 className="text-sm font-bold text-brand-gold tracking-widest uppercase mb-2">Current Membership</h2>
                {activeSubscription ? (
                  <>
                    <h3 className="text-3xl font-bold mb-2">{activeSubscription.plan?.name}</h3>
                    <p className="text-muted-foreground mb-4 text-sm max-w-md">
                      Valid from {new Date(activeSubscription.startDate).toLocaleDateString()} to {new Date(activeSubscription.endDate).toLocaleDateString()}
                    </p>
                    <div className="flex items-center gap-3 flex-wrap">
                      {(() => {
                        const subSem = getMembershipSemantic(activeSubscription);
                        const subTone = SEMANTIC_STYLES[subSem.tone];
                        return (
                          <>
                            <div className="bg-card/50 border border-border rounded-lg px-4 py-2">
                              <p className="text-xs text-muted-foreground uppercase tracking-wider">Days Remaining</p>
                              <p
                                className={`text-2xl font-bold ${
                                  subSem.tone === "warning"
                                    ? "text-[#FACC15]"
                                    : subSem.tone === "danger"
                                    ? "text-[#EF4444]"
                                    : "text-[#22C55E]"
                                }`}
                              >
                                {daysRemaining}
                              </p>
                            </div>
                            <div className="bg-card/50 border border-border rounded-lg px-4 py-2">
                              <p className="text-xs text-muted-foreground uppercase tracking-wider">Status</p>
                              <p className={`text-2xl font-bold ${subTone.text}`}>
                                {subSem.label.toUpperCase()}
                              </p>
                            </div>
                          </>
                        );
                      })()}
                    </div>
                  </>
                ) : (
                  <>
                    <h3 className="text-2xl font-bold mb-2 text-muted-foreground">No Active Plan</h3>
                    <p className="text-muted-foreground text-sm mb-4 max-w-md">
                      You currently do not have an active membership plan. Please visit the front desk to renew or explore our plans.
                    </p>
                  </>
                )}
              </div>
            </div>
          </motion.div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.2 }}
              className="glass-panel p-6 border border-border flex flex-col h-80"
            >
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-lg font-bold">Recent Visits</h2>
                <Link href="/member/attendance" className="touch-target text-xs text-brand-gold hover:underline flex items-center gap-1 focus-gold rounded-lg px-2.5">
                  View All <ArrowRight className="w-3 h-3" aria-hidden="true" />
                </Link>
              </div>
              
              <div className="flex-1 overflow-y-auto custom-scrollbar pr-2 space-y-4">
                {recentAttendance.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-4">No recent visits recorded.</p>
                ) : (
                  recentAttendance.slice(0, 5).map((log: any) => {
                    const checkIn = new Date(log.checkIn);
                    return (
                      <div key={log.id} className="p-3 bg-secondary/50 rounded-xl border border-border flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full bg-brand-gold/10 flex items-center justify-center">
                            <Clock className="w-4 h-4 text-brand-gold" />
                          </div>
                          <div>
                            <p className="font-medium text-sm">{checkIn.toLocaleDateString()}</p>
                            <p className="text-xs text-muted-foreground">{checkIn.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </motion.div>

            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 }}
              className="glass-panel p-6 border border-border flex flex-col h-80"
            >
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-lg font-bold">Trainer Info</h2>
              </div>
              
              <div className="flex-1 flex flex-col items-center justify-center text-center">
                {profile?.trainer ? (
                  <>
                    <div className="w-20 h-20 rounded-full bg-brand-gold/20 border-2 border-brand-gold flex items-center justify-center mb-4">
                      <UserCircle className="w-12 h-12 text-brand-gold" />
                    </div>
                    <h3 className="text-xl font-bold">{profile.trainer.firstName} {profile.trainer.lastName}</h3>
                    <p className="text-sm text-muted-foreground mt-1">Personal Trainer</p>
                  </>
                ) : (
                  <>
                    <Dumbbell className="w-12 h-12 text-muted-foreground/40 mb-4" aria-hidden="true" />
                    <p className="text-sm text-muted-foreground max-w-[200px]">
                      You don&apos;t have a personal trainer assigned. Contact the front desk to upgrade your plan!
                    </p>
                  </>
                )}
              </div>
            </motion.div>
          </div>
        </div>
      </div>

      {/* Activity Heatmap Grid */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.35 }}
      >
        <ActivityHeatmap
          activityDates={recentAttendance.map((a: any) => a.date || a.checkIn)}
          weeksCount={24}
        />
      </motion.div>
    </div>
  );
}
