export const SEMANTIC_STYLES = {
  danger: {
    text: "text-[#EF4444]",
    icon: "text-[#EF4444]",
    badge: "text-[#EF4444] bg-[#EF4444]/[0.14] border-[#EF4444]/30",
    dot: "bg-[#EF4444]",
    iconBox: "bg-[#EF4444]/[0.14] border-[#EF4444]/30 text-[#EF4444]",
    cardBorder: "border-[#EF4444]/30 hover:border-[#EF4444]/55",
  },
  warning: {
    text: "text-[#FACC15]",
    icon: "text-[#FACC15]",
    badge: "text-[#FACC15] bg-[#FACC15]/[0.15] border-[#FACC15]/[0.35]",
    dot: "bg-[#FACC15]",
    iconBox: "bg-[#FACC15]/[0.15] border-[#FACC15]/[0.35] text-[#FACC15]",
    cardBorder: "border-[#FACC15]/[0.35] hover:border-[#FACC15]/60",
  },
  success: {
    text: "text-[#22C55E]",
    icon: "text-[#22C55E]",
    badge: "text-[#22C55E] bg-[#22C55E]/[0.14] border-[#22C55E]/30",
    dot: "bg-[#22C55E]",
    iconBox: "bg-[#22C55E]/[0.14] border-[#22C55E]/30 text-[#22C55E]",
    cardBorder: "border-[#22C55E]/30 hover:border-[#22C55E]/55",
  },
  neutral: {
    text: "text-muted-foreground",
    icon: "text-muted-foreground",
    badge: "text-muted-foreground bg-secondary border-border",
    dot: "bg-muted-foreground/50",
    iconBox: "bg-secondary border-border text-muted-foreground",
    cardBorder: "border-border hover:border-foreground/15",
  },
} as const;

export type SemanticTone = keyof typeof SEMANTIC_STYLES;

export function getDaysUntilDate(dateInput?: string | Date | null, nowMs: number = Date.now()): number | null {
  if (!dateInput) return null;
  const targetMs = new Date(dateInput).getTime();
  if (Number.isNaN(targetMs)) return null;
  return Math.ceil((targetMs - nowMs) / 86_400_000);
}

export function isExpiringWithinDays(
  endDate?: string | Date | null,
  status?: string | null,
  daysWindow: number = 7,
  nowMs: number = Date.now()
): boolean {
  if (status && status !== "ACTIVE") return false;
  const daysLeft = getDaysUntilDate(endDate, nowMs);
  return daysLeft !== null && daysLeft >= 0 && daysLeft <= daysWindow;
}

export interface MembershipSemanticInfo {
  tone: SemanticTone;
  label: string;
  daysLeft: number | null;
}

/**
 * Classifies a subscription strictly by the global semantic palette:
 * - EXPIRED -> danger (#EF4444)
 * - ACTIVE expiring within 7 days -> warning (#FACC15)
 * - ACTIVE (healthy, >7 days remaining) -> success (#22C55E)
 * - FROZEN / CANCELLED / INACTIVE -> neutral (never green)
 */
export function getMembershipSemantic(
  sub?: { status?: string | null; endDate?: string | Date | null } | null,
  nowMs: number = Date.now()
): MembershipSemanticInfo {
  if (!sub) {
    return { tone: "neutral", label: "Inactive", daysLeft: null };
  }

  const daysLeft = getDaysUntilDate(sub.endDate, nowMs);
  if (sub.status === "EXPIRED" || (sub.status === "ACTIVE" && daysLeft !== null && daysLeft < 0)) {
    return { tone: "danger", label: "Expired", daysLeft };
  }

  if (sub.status === "ACTIVE") {
    if (daysLeft !== null && daysLeft >= 0 && daysLeft <= 7) {
      const label = daysLeft === 0 ? "Expires Today" : `Expiring (${daysLeft}d)`;
      return { tone: "warning", label, daysLeft };
    }
    return { tone: "success", label: "Active", daysLeft };
  }

  return {
    tone: "neutral",
    label: sub.status === "FROZEN" ? "Paused" : sub.status === "CANCELLED" ? "Cancelled" : "Inactive",
    daysLeft,
  };
}
