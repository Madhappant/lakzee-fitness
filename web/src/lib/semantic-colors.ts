export const SEMANTIC_STYLES = {
  danger: {
    text: "text-[color:var(--sem-danger-text)]",
    icon: "text-[color:var(--sem-danger-text)]",
    badge:
      "text-[color:var(--sem-danger-text)] bg-[color:var(--sem-danger-bg)] border-[color:var(--sem-danger-border)]",
    dot: "bg-[color:var(--sem-danger-text)]",
    iconBox:
      "bg-[color:var(--sem-danger-bg)] border-[color:var(--sem-danger-border)] text-[color:var(--sem-danger-text)]",
    cardBorder: "border-[color:var(--sem-danger-border)] hover:border-[color:var(--sem-danger-text)]/60",
  },
  warning: {
    text: "text-[color:var(--sem-warning-text)]",
    icon: "text-[color:var(--sem-warning-text)]",
    badge:
      "text-[color:var(--sem-warning-text)] bg-[color:var(--sem-warning-bg)] border-[color:var(--sem-warning-border)]",
    dot: "bg-[color:var(--sem-warning-text)]",
    iconBox:
      "bg-[color:var(--sem-warning-bg)] border-[color:var(--sem-warning-border)] text-[color:var(--sem-warning-text)]",
    cardBorder: "border-[color:var(--sem-warning-border)] hover:border-[color:var(--sem-warning-text)]/60",
  },
  success: {
    text: "text-[color:var(--sem-success-text)]",
    icon: "text-[color:var(--sem-success-text)]",
    badge:
      "text-[color:var(--sem-success-text)] bg-[color:var(--sem-success-bg)] border-[color:var(--sem-success-border)]",
    dot: "bg-[color:var(--sem-success-text)]",
    iconBox:
      "bg-[color:var(--sem-success-bg)] border-[color:var(--sem-success-border)] text-[color:var(--sem-success-text)]",
    cardBorder: "border-[color:var(--sem-success-border)] hover:border-[color:var(--sem-success-text)]/60",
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
