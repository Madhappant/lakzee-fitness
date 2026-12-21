"use client";

import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import {
  Clock,
  Copy,
  Download,
  Droplets,
  Flame,
  Loader2,
  MessageCircle,
  Sparkles,
  Utensils,
} from "lucide-react";
import { toast } from "sonner";
import { openExternalUrl } from "@/lib/native/bridge";
import {
  buildDietWhatsAppShareUrl,
  downloadMemberDietPdf,
  fetchMemberDiet,
  formatDietChartWhatsAppText,
} from "@/lib/api/diet";

const DietPlanBuilderModal = dynamic(
  () => import("./DietPlanBuilderModal").then((m) => m.DietPlanBuilderModal),
  { ssr: false }
);

function fmtNum(val: number): string {
  return Number.isInteger(val) ? String(val) : val.toFixed(1);
}

interface MemberDietPanelProps {
  memberId: string;
  memberName: string;
}

export function MemberDietPanel({ memberId, memberName }: MemberDietPanelProps) {
  const [isBuilderOpen, setIsBuilderOpen] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const { data: dietRes, isLoading } = useQuery({
    queryKey: ["memberDiet", memberId],
    queryFn: () => fetchMemberDiet(memberId),
    enabled: Boolean(memberId),
  });

  const memberMeta = dietRes?.data?.member ?? null;
  const plan = dietRes?.data?.plan ?? null;

  const whatsappShare = useMemo(() => {
    if (!plan) return null;
    const message = formatDietChartWhatsAppText(
      memberMeta?.name || memberName,
      memberMeta?.memberCode || "Member",
      plan,
      memberMeta?.gymName || "Lakzee Fitness Studio"
    );
    const url = buildDietWhatsAppShareUrl(
      memberMeta?.whatsappNumber || memberMeta?.phone || null,
      message
    );
    return { message, url };
  }, [plan, memberMeta, memberName]);

  const handleDownloadPdf = async () => {
    if (!plan) return;
    setDownloadingPdf(true);
    try {
      const code = memberMeta?.memberCode || "member";
      await downloadMemberDietPdf(memberId, `Diet-Chart-${code}.pdf`);
      toast.success("Branded PDF Diet Chart downloaded");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to download Diet Chart PDF");
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleCopySummary = async () => {
    if (!whatsappShare) return;
    try {
      await navigator.clipboard.writeText(whatsappShare.message);
      toast.success("Diet chart formatted summary copied to clipboard");
    } catch {
      toast.error("Could not copy diet summary to clipboard");
    }
  };

  if (isLoading) {
    return (
      <div className="py-12 flex items-center justify-center gap-2 text-xs text-muted-foreground">
        <Loader2 className="w-4 h-4 animate-spin text-[#DBA12C]" aria-hidden="true" />
        <span>Loading personalized diet chart...</span>
      </div>
    );
  }

  return (
    <div className="mt-5 space-y-4">
      {/* Header & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="min-w-0">
          <p className="font-mono-metric text-[10px] uppercase tracking-widest text-muted-foreground">
            Nutrition & Macro Protocol
          </p>
          <p className="text-base font-bold text-foreground truncate">
            {plan?.planTitle || "No Diet Chart Assigned Yet"}
          </p>
          {plan && (
            <div className="flex flex-wrap items-center gap-1.5 mt-1">
              <span className="font-mono-metric text-[10px] px-2 py-0.5 rounded-full bg-[#DBA12C]/15 border border-[#DBA12C]/30 text-[#F2C14E] font-bold">
                {plan.goal}
              </span>
              <span className="font-mono-metric text-[10px] px-2 py-0.5 rounded-full bg-secondary border border-border text-foreground/85">
                {plan.dietPreference}
              </span>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setIsBuilderOpen(true)}
          className="touch-target shrink-0 px-3.5 py-2 rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] text-xs font-bold inline-flex items-center justify-center gap-1.5 gold-glow-sm focus-gold"
        >
          <Utensils className="w-3.5 h-3.5" aria-hidden="true" />
          {plan ? "Edit Diet Plan" : "Create Diet Plan"}
        </button>
      </div>

      {!plan ? (
        <div className="rounded-2xl border border-dashed border-border bg-secondary/25 p-6 text-center space-y-3">
          <Utensils className="w-8 h-8 mx-auto text-[#DBA12C]/70" aria-hidden="true" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-foreground">
              No nutrition plan built for {memberName}
            </p>
            <p className="text-xs text-muted-foreground">
              Design a structured multi-meal chart with automatic calorie & macro math, PDF export, and WhatsApp delivery.
            </p>
          </div>
        </div>
      ) : (
        <>
          {/* One-Click Share & PDF Export Bar */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={downloadingPdf}
              onClick={handleDownloadPdf}
              className="touch-target flex-1 min-w-[140px] px-3 py-2 rounded-xl border border-border bg-secondary/75 hover:border-[#DBA12C]/50 text-foreground text-xs font-semibold inline-flex items-center justify-center gap-1.5 focus-gold disabled:opacity-50"
            >
              {downloadingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#DBA12C]" aria-hidden="true" />
              ) : (
                <Download className="w-3.5 h-3.5 text-[#DBA12C]" aria-hidden="true" />
              )}
              Download PDF
            </button>

            {whatsappShare && (
              <>
                <a
                  href={whatsappShare.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="diet-whatsapp-share-link"
                  onClick={(e) => {
                    e.preventDefault();
                    void openExternalUrl(whatsappShare.url);
                  }}
                  className="touch-target flex-1 min-w-[150px] px-3 py-2 rounded-xl border border-[#DBA12C]/35 bg-[#DBA12C]/15 hover:bg-[#DBA12C]/25 text-[#F2C14E] text-xs font-bold inline-flex items-center justify-center gap-1.5 focus-gold"
                >
                  <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  Share via WhatsApp
                </a>
                <button
                  type="button"
                  onClick={handleCopySummary}
                  title="Copy formatted WhatsApp text"
                  aria-label="Copy formatted diet chart summary"
                  className="touch-target px-3 py-2 rounded-xl border border-border bg-secondary/75 hover:border-[#DBA12C]/50 text-muted-foreground hover:text-foreground focus-gold"
                >
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </>
            )}
          </div>

          {/* Daily Macro & Calorie Summary Strip (Apple Glass Bento) */}
          <div
            data-testid="diet-macro-bento"
            className="grid grid-cols-2 sm:grid-cols-3 gap-2.5"
          >
            {[
              {
                label: "Calories",
                planned: fmtNum(plan.totals.calories),
                target: `${plan.targetCalories} kcal`,
                pct: Math.min(100, Math.max(0, plan.targetComparison.caloriePct)),
                icon: Flame,
              },
              {
                label: "Protein",
                planned: `${fmtNum(plan.totals.proteinG)} g`,
                target: `${fmtNum(plan.targetProteinG)} g`,
                pct: Math.min(100, Math.max(0, plan.targetComparison.proteinPct)),
                icon: null,
              },
              {
                label: "Carbs",
                planned: `${fmtNum(plan.totals.carbsG)} g`,
                target: `${fmtNum(plan.targetCarbsG)} g`,
                pct: Math.min(100, Math.max(0, plan.targetComparison.carbsPct)),
                icon: null,
              },
              {
                label: "Fats",
                planned: `${fmtNum(plan.totals.fatsG)} g`,
                target: `${fmtNum(plan.targetFatsG)} g`,
                pct: Math.min(100, Math.max(0, plan.targetComparison.fatsPct)),
                icon: null,
              },
              {
                label: "Water Goal",
                planned: `${fmtNum(plan.waterTargetLiters)} L`,
                target: "Daily Hydration",
                pct: 100,
                icon: Droplets,
              },
            ].map((tile, idx) => {
              const Icon = tile.icon;
              return (
                <div
                  key={tile.label}
                  className={`apple-glass rounded-2xl p-3 space-y-1.5 ${
                    idx === 4 ? "col-span-2 sm:col-span-2" : ""
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono-metric text-[10px] uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                      {Icon && <Icon className="w-3 h-3 text-[#DBA12C]" aria-hidden="true" />}
                      {tile.label}
                    </span>
                    <span className="font-mono-metric text-[10px] text-muted-foreground">
                      {tile.target}
                    </span>
                  </div>
                  <p className="font-mono-metric text-sm sm:text-base font-extrabold text-foreground">
                    {tile.planned}
                  </p>
                  <div className="h-1.5 w-full rounded-full bg-secondary overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#DBA12C]"
                      style={{ width: `${tile.pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Structured Meal Timeline */}
          <div className="space-y-3" data-testid="diet-meal-timeline">
            {plan.meals.map((meal, mIdx) => {
              const mealCal =
                meal.mealTotals?.calories ??
                meal.items.reduce((sum, item) => sum + item.calories, 0);
              const mealPro =
                meal.mealTotals?.proteinG ??
                meal.items.reduce((sum, item) => sum + item.proteinG, 0);

              return (
                <div
                  key={`${meal.slotName}-${mIdx}`}
                  className="apple-glass rounded-2xl p-3.5 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border/70">
                    <div className="flex items-center gap-2 min-w-0">
                      <h4 className="font-display text-sm font-bold text-[#F2C14E]">
                        {meal.slotName}
                      </h4>
                      <span className="font-mono-metric text-[10px] px-2 py-0.5 rounded-full bg-secondary border border-border text-muted-foreground inline-flex items-center gap-1">
                        <Clock className="w-3 h-3 text-[#DBA12C]" aria-hidden="true" />
                        {meal.time}
                      </span>
                    </div>
                    <span className="font-mono-metric text-[11px] font-bold text-foreground">
                      {fmtNum(mealCal)} kcal · <span className="text-[#F2C14E]">{fmtNum(mealPro)}g Protein</span>
                    </span>
                  </div>

                  {meal.items.length === 0 ? (
                    <p className="text-xs text-muted-foreground italic">
                      No food items scheduled in this meal slot.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {meal.items.map((item, iIdx) => (
                        <div
                          key={`${item.foodId}-${iIdx}`}
                          className="rounded-xl bg-background/55 border border-border/80 p-2.5 space-y-1"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-bold text-foreground">{item.foodName}</p>
                            <span className="font-mono-metric text-[11px] font-bold text-[#F2C14E] shrink-0">
                              {fmtNum(item.servings)}× ({item.servingSize})
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 font-mono-metric text-[10px] text-muted-foreground">
                            <span className="text-foreground/90 font-semibold">
                              {fmtNum(item.calories)} kcal
                            </span>
                            <span>P: {fmtNum(item.proteinG)}g</span>
                            <span>C: {fmtNum(item.carbsG)}g</span>
                            <span>F: {fmtNum(item.fatsG)}g</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {meal.notes && (
                    <p className="text-[11px] text-muted-foreground italic pt-0.5">
                      Coach Note: {meal.notes}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          {plan.supplementsNote && (
            <div className="rounded-2xl border border-[#DBA12C]/30 bg-[#DBA12C]/10 p-3.5 space-y-1">
              <p className="font-mono-metric text-[10px] uppercase tracking-widest text-[#F2C14E] flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                Supplements & Coaching Guidelines
              </p>
              <p className="text-xs text-foreground/90 whitespace-pre-wrap">
                {plan.supplementsNote}
              </p>
            </div>
          )}
        </>
      )}

      {isBuilderOpen && (
        <DietPlanBuilderModal
          isOpen={isBuilderOpen}
          onClose={() => setIsBuilderOpen(false)}
          memberId={memberId}
          memberName={memberName}
          existingPlan={plan}
        />
      )}
    </div>
  );
}
