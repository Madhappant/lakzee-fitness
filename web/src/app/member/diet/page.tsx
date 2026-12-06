/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { fetchMyDietPlan } from "@/lib/api/portal";
import { Loader2, Utensils, Calendar, Dumbbell } from "lucide-react";
import { motion } from "framer-motion";

export default function MemberDietPage() {
  const { data, isLoading, isError } = useQuery({
    queryKey: ["myDietPlan"],
    queryFn: fetchMyDietPlan,
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <Loader2 className="w-8 h-8 animate-spin text-brand-gold" />
      </div>
    );
  }

  const plan = data?.data;

  const switcher = (
    <div className="glass-panel p-1.5 rounded-2xl border border-border grid grid-cols-2 gap-1.5 max-w-md">
      <Link
        href="/member/workout"
        className="min-h-[44px] rounded-xl text-muted-foreground hover:text-foreground active:scale-[0.98] font-medium text-xs sm:text-sm inline-flex items-center justify-center gap-2 transition-surface focus-gold"
      >
        <Dumbbell className="w-4 h-4" aria-hidden="true" />
        Workout Plan
      </Link>
      <span className="min-h-[44px] rounded-xl bg-secondary border border-border/80 text-foreground font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-2">
        <Utensils className="w-4 h-4 text-[#F2C14E]" aria-hidden="true" />
        Diet Chart
      </span>
    </div>
  );

  if (isError || !plan) {
    return (
      <div className="max-w-4xl mx-auto space-y-6 pb-12">
        {switcher}
        <h1 className="font-display text-3xl font-bold mb-2">My Diet Plan</h1>
        <div className="glass-panel p-10 sm:p-12 text-center border-t-4 border-brand-gold rounded-3xl">
          <Utensils className="w-16 h-16 text-muted-foreground/40 mx-auto mb-4" aria-hidden="true" />
          <h2 className="text-xl font-bold text-foreground mb-2">No Active Diet Plan</h2>
          <p className="text-muted-foreground max-w-md mx-auto">
            You do not have an active diet plan assigned. Please speak to your trainer or the front desk to get a personalized plan.
          </p>
        </div>
      </div>
    );
  }

  let mealsData: any = {};
  try {
    mealsData = JSON.parse(plan.mealsData);
  } catch {}

  const mealKeys = ["breakfast", "preWorkout", "lunch", "postWorkout", "snacks", "dinner"];

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-12">
      {switcher}

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold mb-2">{plan.title || "My Diet Plan"}</h1>
          <p className="text-muted-foreground">Your personalized nutrition guidelines.</p>
        </div>
        <div className="inline-flex items-center gap-2 font-mono-metric text-xs text-brand-gold bg-brand-gold/10 px-4 min-h-[44px] rounded-full border border-brand-gold/20 self-start md:self-auto">
          <Calendar className="w-4 h-4" aria-hidden="true" />
          Issued on: {new Date(plan.createdAt).toLocaleDateString()}
        </div>
      </div>

      {plan.notes && (
        <div className="glass-panel p-6 sm:p-8 bg-gradient-to-br from-brand-gold/10 to-transparent border-l-4 border-l-brand-gold rounded-2xl">
          <h3 className="font-semibold text-brand-gold mb-2">General Guidelines</h3>
          <p className="text-muted-foreground whitespace-pre-wrap">{plan.notes}</p>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {mealKeys.map((meal, index) => {
          const content = mealsData[meal];
          if (!content) return null;
          const displayLabel =
            meal === "preWorkout"
              ? "Pre-Workout"
              : meal === "postWorkout"
              ? "Post-Workout"
              : meal;

          return (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.08 }}
              key={meal}
              className="glass-panel p-6 sm:p-7 rounded-2xl relative overflow-hidden group"
            >
              <div className="absolute -right-4 -top-4 w-24 h-24 bg-brand-gold/5 rounded-full blur-2xl [@media(hover:hover)]:group-hover:bg-brand-gold/10 transition-colors" />
              <h3 className="text-xl font-bold capitalize text-foreground mb-4 flex items-center gap-2.5 border-b border-border pb-4">
                <div className="w-9 h-9 rounded-full bg-brand-gold/20 flex items-center justify-center shrink-0">
                  <Utensils className="w-4 h-4 text-brand-gold" aria-hidden="true" />
                </div>
                {displayLabel}
              </h3>
              <p className="text-foreground/85 whitespace-pre-wrap leading-relaxed text-sm sm:text-base">{content}</p>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
