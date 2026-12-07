/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { keepPreviousData, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, useEffect, useMemo, useDeferredValue, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { fetchMembers, updateMember, deleteMember } from "@/lib/api/members";
import { resolveMediaUrl } from "@/lib/api/config";
import { fetchMemberWorkout } from "@/lib/api/exercises";
import { sendManualReminder } from "@/lib/api/notifications";
import { buildPaymentWhatsAppShareUrl, createMemberRenewalLink } from "@/lib/api/payments";
import { sortMembers, type MemberSortOrder } from "@/lib/members-sort";
import { useBranchScope } from "@/lib/branch-context";
import { SEMANTIC_STYLES, getMembershipSemantic } from "@/lib/semantic-colors";
import { openExternalUrl } from "@/lib/native/bridge";
import { getMemberEditHref, getMemberPlanHref, usePlatform } from "@/utils/platform";
import dynamic from "next/dynamic";
import Link from "next/link";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { Plus, Search, Loader2, Trash2, Edit2, FileText, X, Check, ArrowUpDown, ChevronDown, BellRing, Link2, MessageCircle, Mail, Dumbbell, Activity, Utensils } from "lucide-react";
import Image from "next/image";
import { toast } from "sonner";

const ExercisePickerModal = dynamic(
  () => import("@/components/members/ExercisePickerModal").then((m) => m.ExercisePickerModal),
  { ssr: false }
);
const MemberBodyProgressPanel = dynamic(
  () =>
    import("@/components/members/MemberBodyProgressPanel").then(
      (m) => m.MemberBodyProgressPanel
    ),
  { ssr: false }
);
const MemberDietPanel = dynamic(
  () => import("@/components/members/MemberDietPanel").then((m) => m.MemberDietPanel),
  { ssr: false }
);

const STATUS_FILTERS = ["All Status", "Active", "Inactive"] as const;
const SUBTLE_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

function MembersContent() {
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const shouldReduceMotion = useReducedMotion();
  const { activeBranchId } = useBranchScope();
  const { isNative } = usePlatform();

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All Status");
  const [sortOrder, setSortOrder] = useState<MemberSortOrder>("asc");
  const [selectedMember, setSelectedMember] = useState<any>(null);
  const [drawerTab, setDrawerTab] = useState<"PROFILE" | "WORKOUT" | "PROGRESS" | "DIET">("PROFILE");
  const [isExercisePickerOpen, setIsExercisePickerOpen] = useState(false);
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [editNumberValue, setEditNumberValue] = useState("");
  const [extraPagesState, setExtraPagesState] = useState<{
    branchKey: string;
    rows: any[];
    cursor: string | null;
    hasMore: boolean;
  }>({ branchKey: activeBranchId, rows: [], cursor: null, hasMore: false });
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  const { data: memberWorkoutRes, isLoading: loadingMemberWorkout } = useQuery({
    queryKey: ["memberWorkout", selectedMember?.id],
    queryFn: () => fetchMemberWorkout(selectedMember.id),
    enabled: Boolean(selectedMember?.id),
  });
  const memberWorkout = memberWorkoutRes?.data ?? null;

  const { data, isLoading } = useQuery({
    queryKey: ["members", activeBranchId],
    queryFn: () => fetchMembers({ sort: "asc", limit: 100 }),
    placeholderData: keepPreviousData,
  });

  const activeExtraRows = useMemo(
    () => (extraPagesState.branchKey === activeBranchId ? extraPagesState.rows : []),
    [extraPagesState, activeBranchId]
  );
  const nextCursor =
    extraPagesState.branchKey === activeBranchId && extraPagesState.rows.length > 0
      ? extraPagesState.cursor
      : data?.meta?.nextCursor ?? null;
  const hasMore =
    extraPagesState.branchKey === activeBranchId && extraPagesState.rows.length > 0
      ? extraPagesState.hasMore
      : Boolean(data?.meta?.hasMore);
  const totalBranchMembers = data?.meta?.total ?? (data?.data?.length ?? 0);

  const handleLoadMore = async () => {
    if (!nextCursor || isLoadingMore) return;
    setIsLoadingMore(true);
    try {
      const nextRes = await fetchMembers({ sort: "asc", limit: 100, cursor: nextCursor });
      const incoming = Array.isArray(nextRes?.data) ? nextRes.data : [];
      setExtraPagesState((prev) => {
        const currentRows = prev.branchKey === activeBranchId ? prev.rows : [];
        return {
          branchKey: activeBranchId,
          rows: [...currentRows, ...incoming],
          cursor: nextRes?.meta?.nextCursor ?? null,
          hasMore: Boolean(nextRes?.meta?.hasMore),
        };
      });
    } catch (err: any) {
      toast.error(err?.message || "Failed to load additional members");
    } finally {
      setIsLoadingMore(false);
    }
  };

  const viewMemberId = searchParams.get("viewMember");

  useEffect(() => {
    if (viewMemberId && data?.data) {
      const member = data.data.find((m: any) => m.id === viewMemberId);
      if (member) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setSelectedMember(member);
      }
    }
  }, [viewMemberId, data]);

  // Allow closing member drawer via Escape key & lock background scroll on mobile/desktop
  useEffect(() => {
    if (!selectedMember) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelectedMember(null);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [selectedMember]);

  const updateNumberMutation = useMutation({
    mutationFn: ({ id, memberNo }: { id: string; memberNo: string }) =>
      updateMember(id, { memberId: memberNo }),
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["members"] });
      queryClient.invalidateQueries({ queryKey: ["dashboardStats"] });
      setEditingMemberId(null);
      toast.success(`Member No. updated to ${variables.memberNo}`);
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to update Member No.");
    },
  });

  const handleSaveMemberNo = (id: string) => {
    if (!editNumberValue.trim()) {
      toast.error("Member No. cannot be empty");
      return;
    }
    updateNumberMutation.mutate({ id, memberNo: editNumberValue.trim() });
  };

  const deleteMutation = useMutation({
    mutationFn: deleteMember,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["members"] });
      queryClient.invalidateQueries({ queryKey: ["dashboardStats"] });
      toast.success("Member deleted successfully");
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to delete member");
    },
  });

  const handleDelete = (id: string, name: string) => {
    if (window.confirm(`Are you sure you want to delete ${name.trim()}?`)) {
      deleteMutation.mutate(id);
    }
  };

  const [remindingMemberId, setRemindingMemberId] = useState<string | null>(null);
  const [copyingLinkMemberId, setCopyingLinkMemberId] = useState<string | null>(null);
  const [sharingWhatsappMemberId, setSharingWhatsappMemberId] = useState<string | null>(null);
  const [renderNowMs] = useState<number>(() => Date.now());
  const shareWhatsappPaymentMutation = useMutation({
    mutationFn: async (member: any) => {
      const targetId = member.memberProfile?.id || member.id;
      const res = await createMemberRenewalLink(targetId);
      const waUrl = buildPaymentWhatsAppShareUrl({
        phone: member.memberProfile?.whatsappNumber || member.phone,
        memberName: `${member.firstName || ""} ${member.lastName || ""}`.trim() || "Member",
        renewalUrl: res.data.renewalUrl,
      });
      return { waUrl, memberCode: res.data.memberCode };
    },
    onMutate: (member) => setSharingWhatsappMemberId(member.memberProfile?.id || member.id),
    onSuccess: ({ waUrl, memberCode }) => {
      void openExternalUrl(waUrl);
      toast.success(`Opened WhatsApp payment link for #${memberCode}`);
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to generate WhatsApp payment link");
    },
    onSettled: () => setSharingWhatsappMemberId(null),
  });
  const copyRenewalLinkMutation = useMutation({
    mutationFn: (memberId: string) => createMemberRenewalLink(memberId),
    onMutate: (memberId) => setCopyingLinkMemberId(memberId),
    onSuccess: async (res) => {
      const url = res.data.renewalUrl;
      let copied = false;
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        try {
          await navigator.clipboard.writeText(url);
          copied = true;
        } catch {
          copied = false;
        }
      }
      toast.success(
        copied
          ? `Signed renewal link copied for #${res.data.memberCode}`
          : `Renewal link ready: ${url}`
      );
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to generate renewal link");
    },
    onSettled: () => setCopyingLinkMemberId(null),
  });
  const sendReminderMutation = useMutation({
    mutationFn: (memberId: string) => sendManualReminder({ memberId }),
    onMutate: (memberId) => setRemindingMemberId(memberId),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["notificationLogs"] });
      const waUrl = res.data.whatsappUrl;
      const mailtoUrl = res.data.mailtoUrl;
      const waRes = res.data.results.find((r) => r.channel === "WHATSAPP");
      const emailRes = res.data.results.find((r) => r.channel === "EMAIL");

      if (waUrl && !res.data.dryRun) {
        void openExternalUrl(waUrl);
      }

      const sentCount = res.data.results.filter((r) => r.status === "SENT").length;
      const failedEmail = emailRes?.status === "FAILED";
      const skippedEmail = emailRes?.status === "SKIPPED";

      const primaryAction =
        (failedEmail || skippedEmail) && mailtoUrl
          ? {
              label: "Open Email",
              onClick: () => void openExternalUrl(mailtoUrl),
            }
          : waUrl
            ? {
                label: "Open WhatsApp",
                onClick: () => void openExternalUrl(waUrl),
              }
            : undefined;

      if (failedEmail) {
        toast.warning(
          `Reminder sent to ${res.data.memberName}${waUrl ? " (WhatsApp ready)" : ""} — automated email failed: ${emailRes?.reason || "tap Open Email"}`,
          primaryAction ? { action: primaryAction, duration: 8000 } : undefined
        );
      } else if (sentCount > 0) {
        const channelNote =
          emailRes?.status === "SENT" && waRes?.status === "SENT"
            ? " · WhatsApp & Email ready"
            : skippedEmail && mailtoUrl
              ? " · WhatsApp ready (tap Open Email for mail app)"
              : waUrl
                ? " · WhatsApp ready"
                : " (Email sent)";
        toast.success(
          `Reminder sent to ${res.data.memberName}${channelNote}`,
          primaryAction ? { action: primaryAction, duration: 7500 } : undefined
        );
      } else if (res.data.results.some((r) => r.status === "SKIPPED")) {
        toast.info(
          `Reminder queued for ${res.data.memberName} — open WhatsApp or Email manually`,
          primaryAction ? { action: primaryAction, duration: 7500 } : undefined
        );
      } else {
        toast.error(`Failed to deliver reminder to ${res.data.memberName}. Check Reminders log.`);
      }
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to send reminder");
    },
    onSettled: () => setRemindingMemberId(null),
  });

  const isEligibleForRenewalReminder = (member: any): boolean => {
    const latestSub = member.memberProfile?.subscriptions?.[0];
    if (!latestSub?.endDate) return false;
    if (latestSub.status === "EXPIRED") return true;
    const msLeft = new Date(latestSub.endDate).getTime() - renderNowMs;
    const daysLeft = Math.ceil(msLeft / 86_400_000);
    return daysLeft <= 7;
  };

  const members = useMemo(() => {
    const base = data?.data ?? [];
    if (activeExtraRows.length === 0) return base;
    const seenIds = new Set(base.map((m: any) => m.id));
    return [...base, ...activeExtraRows.filter((m: any) => !seenIds.has(m.id))];
  }, [data?.data, activeExtraRows]);
  const deferredSearch = useDeferredValue(searchQuery);

  const filteredMembers = useMemo(() => {
    const searchLower = deferredSearch.toLowerCase().trim();
    const matched = members.filter((member: any) => {
      const nameMatch = `${member.firstName} ${member.lastName}`.toLowerCase().includes(searchLower);
      const emailMatch = member.email.toLowerCase().includes(searchLower);
      const idMatch = member.memberProfile?.memberId?.toLowerCase().includes(searchLower) || false;
      const isMemberActive =
        member.memberProfile?.subscriptions?.some((sub: any) => sub.status === "ACTIVE") || false;

      let matchesStatus = true;
      if (statusFilter === "Active") matchesStatus = isMemberActive;
      if (statusFilter === "Inactive") matchesStatus = !isMemberActive;

      return (nameMatch || emailMatch || idMatch) && matchesStatus;
    });

    return sortMembers(matched, sortOrder);
  }, [members, deferredSearch, statusFilter, sortOrder]);

  const memberKpiCounts = useMemo(() => {
    let active = 0;
    let expiring = 0;
    for (const member of members) {
      const hasActive = member.memberProfile?.subscriptions?.some(
        (sub: any) => sub.status === "ACTIVE"
      );
      if (hasActive) active += 1;
      const latestSub = member.memberProfile?.subscriptions?.[0];
      if (latestSub?.endDate) {
        if (latestSub.status === "EXPIRED") {
          expiring += 1;
        } else {
          const daysLeft = Math.ceil(
            (new Date(latestSub.endDate).getTime() - renderNowMs) / 86_400_000
          );
          if (daysLeft <= 7) expiring += 1;
        }
      }
    }
    return {
      total: Math.max(totalBranchMembers, members.length),
      active,
      expiring,
    };
  }, [members, totalBranchMembers, renderNowMs]);

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <motion.div
        initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, ease: SUBTLE_EASE }}
        className="flex flex-col xl:flex-row xl:items-end justify-between gap-5 pb-6 border-b border-border"
      >
        <div className="space-y-1.5">
          <div className="flex items-center gap-3">
            <p className="font-mono-metric text-[11px] uppercase tracking-[0.2em] text-muted-foreground">
              Roster Directory
            </p>
            {!isLoading && (
              <span className="font-mono-metric text-[11px] px-2.5 py-0.5 rounded-full bg-secondary border border-border text-foreground/80">
                {filteredMembers.length} / {members.length}
              </span>
            )}
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-foreground">
            Members Management
          </h1>
          <p className="text-muted-foreground text-sm">
            View and manage all registered gym members, IDs, and membership plans.
          </p>
        </div>

        <Link
          href="/admin/members/new"
          className="touch-target gap-2 px-6 rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] active:scale-[0.98] text-[#0A0A0C] font-bold text-sm transition-surface gold-glow-sm focus-gold w-full xl:w-auto shrink-0"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          Add New Member
        </Link>
      </motion.div>

      {/* Compact 3-Column Studio Roster Telemetry Strip (Sleek Option A) */}
      <div className="grid grid-cols-3 gap-3">
        <div className="glass-panel p-3.5 sm:p-4 rounded-2xl border border-border">
          <p className="font-mono-metric text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
            Active
          </p>
          <p className="font-display text-2xl sm:text-3xl font-extrabold font-mono-metric text-foreground mt-1">
            {memberKpiCounts.active}
          </p>
        </div>
        <div className="glass-panel p-3.5 sm:p-4 rounded-2xl border border-[#DBA12C]/30">
          <p className="font-mono-metric text-[10px] uppercase tracking-[0.14em] text-[#F2C14E]">
            Expiring Soon
          </p>
          <p className="font-display text-2xl sm:text-3xl font-extrabold font-mono-metric text-[#F2C14E] mt-1">
            {memberKpiCounts.expiring}
          </p>
        </div>
        <div className="glass-panel p-3.5 sm:p-4 rounded-2xl border border-border">
          <p className="font-mono-metric text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
            Total Roster
          </p>
          <p className="font-display text-2xl sm:text-3xl font-extrabold font-mono-metric text-foreground mt-1">
            {memberKpiCounts.total}
          </p>
        </div>
      </div>

      {/* Streamlined Action Bar: Search + Filter Pills + Sort Selector */}
      <div className="glass-panel p-4 flex flex-col xl:flex-row gap-4 items-stretch xl:items-center justify-between">
        <div className="relative w-full xl:max-w-md">
          <Search
            className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            type="text"
            placeholder="Search by name, email, or Member No..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full h-11 bg-background border border-border rounded-xl pl-10 pr-16 text-sm text-foreground placeholder:text-muted-foreground/60 focus:border-[#DBA12C] focus:outline-none transition-colors"
            aria-label="Search members by name, email, or Member No."
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 font-mono-metric text-xs text-muted-foreground hover:text-foreground px-1.5 py-0.5 rounded focus-gold"
            >
              Clear
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3">
          {/* Minimal Filter Pills */}
          <div
            role="group"
            aria-label="Filter members by subscription status"
            className="flex flex-wrap items-center gap-2"
          >
            {STATUS_FILTERS.map((filterOption) => {
              const isSelected = statusFilter === filterOption;
              return (
                <button
                  key={filterOption}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setStatusFilter(filterOption)}
                  className={`touch-target px-4 rounded-xl text-xs font-semibold transition-surface focus-gold border ${
                    isSelected
                      ? "bg-[#DBA12C] text-[#0A0A0C] border-[#DBA12C] font-bold"
                      : "bg-secondary/50 text-muted-foreground border-border hover:text-foreground hover:border-foreground/20"
                  }`}
                >
                  {filterOption}
                </button>
              );
            })}
          </div>

          {/* Sort Order Selector (Natural Numeric ID & Recency) */}
          <div className="relative flex items-center">
            <ArrowUpDown
              className="pointer-events-none absolute left-3 w-3.5 h-3.5 text-[#DBA12C]"
              aria-hidden="true"
            />
            <select
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value as MemberSortOrder)}
              aria-label="Sort members list"
              className="h-11 w-full sm:w-auto sm:min-w-[215px] bg-background border border-border rounded-xl pl-9 pr-9 font-mono-metric text-xs font-semibold text-foreground hover:border-foreground/25 focus:border-[#DBA12C] focus:outline-none transition-colors cursor-pointer appearance-none focus-gold"
            >
              <option value="asc">Ascending (001 → Last)</option>
              <option value="desc">Descending (Last → 001)</option>
              <option value="latest">Recently Added / Latest</option>
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-3 w-3.5 h-3.5 text-muted-foreground"
              aria-hidden="true"
            />
          </div>
        </div>
      </div>

      {/* High-Utility Data Table (Desktop Table + Mobile/Tablet Card Layout in Single DOM Tree) */}
      <div className="glass-panel overflow-hidden">
        <div className="xl:overflow-x-auto custom-scrollbar">
          <table className="block xl:table w-full text-left text-sm">
            <thead className="hidden xl:table-header-group bg-secondary/50 border-b border-border text-muted-foreground">
              <tr>
                <th className="px-6 py-4 font-mono-metric text-[11px] uppercase tracking-wider font-medium">
                  Member No.
                </th>
                <th className="px-6 py-4 font-mono-metric text-[11px] uppercase tracking-wider font-medium">
                  Member Name
                </th>
                <th className="px-6 py-4 font-mono-metric text-[11px] uppercase tracking-wider font-medium">
                  Email & Phone
                </th>
                <th className="px-6 py-4 font-mono-metric text-[11px] uppercase tracking-wider font-medium">
                  Gender
                </th>
                <th className="px-6 py-4 font-mono-metric text-[11px] uppercase tracking-wider font-medium">
                  Status
                </th>
                <th className="px-6 py-4 font-mono-metric text-[11px] uppercase tracking-wider font-medium text-right">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="flex flex-col gap-3 p-3 xl:p-0 xl:table-row-group xl:divide-y xl:divide-border">
              {isLoading && (
                <>
                  {[...Array(6)].map((_, i) => (
                    <tr
                      key={`skeleton-${i}`}
                      className="flex flex-col gap-2.5 rounded-2xl border border-border bg-secondary/20 p-4 xl:table-row xl:rounded-none xl:border-0 xl:bg-transparent xl:p-0"
                    >
                      <td className="xl:px-6 xl:py-4">
                        <div className="h-4 w-20 bg-secondary animate-pulse rounded" />
                      </td>
                      <td className="xl:px-6 xl:py-4 flex items-center gap-3">
                        <div className="w-9 h-9 bg-secondary animate-pulse rounded-full shrink-0" />
                        <div className="h-4 w-32 bg-secondary animate-pulse rounded" />
                      </td>
                      <td className="xl:px-6 xl:py-4">
                        <div className="h-4 w-40 bg-secondary animate-pulse rounded mb-2" />
                        <div className="h-3 w-24 bg-secondary animate-pulse rounded" />
                      </td>
                      <td className="hidden xl:table-cell xl:px-6 xl:py-4">
                        <div className="h-4 w-16 bg-secondary animate-pulse rounded" />
                      </td>
                      <td className="xl:px-6 xl:py-4">
                        <div className="h-6 w-20 bg-secondary animate-pulse rounded-full" />
                      </td>
                      <td className="xl:px-6 xl:py-4 text-right">
                        <div className="flex justify-end gap-2">
                          <div className="h-9 w-9 bg-secondary animate-pulse rounded-xl" />
                          <div className="h-9 w-9 bg-secondary animate-pulse rounded-xl" />
                          <div className="h-9 w-9 bg-secondary animate-pulse rounded-xl" />
                        </div>
                      </td>
                    </tr>
                  ))}
                </>
              )}

              {!isLoading && filteredMembers.length === 0 && (
                <tr className="block xl:table-row">
                  <td colSpan={6} className="block xl:table-cell px-6 py-16 text-center text-muted-foreground">
                    <p className="text-sm font-medium text-foreground">No members found</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Try clearing your search filter or register a new member.
                    </p>
                  </td>
                </tr>
              )}

              {filteredMembers.map((member: any) => {
                const latestSub = member.memberProfile?.subscriptions?.[0];
                const activeSub = member.memberProfile?.subscriptions?.find(
                  (sub: any) => sub.status === "ACTIVE"
                );
                const semanticStatus = getMembershipSemantic(activeSub || latestSub, renderNowMs);
                const statusBadgeStyle = SEMANTIC_STYLES[semanticStatus.tone];

                return (
                  <tr
                    key={member.id}
                    className="flex flex-col gap-3 rounded-2xl border border-border bg-secondary/20 p-4 xl:table-row xl:rounded-none xl:border-0 xl:bg-transparent xl:p-0 [@media(hover:hover)]:hover:bg-[#F5F5F7]/[0.03] transition-colors duration-200 group"
                  >
                    {/* Member ID (JetBrains Mono + Inline Edit Visible on Touch) */}
                    <td className="xl:px-6 xl:py-4 whitespace-nowrap flex items-center justify-between xl:table-cell">
                      {editingMemberId === member.id ? (
                        <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="text"
                            value={editNumberValue}
                            onChange={(e) => setEditNumberValue(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                handleSaveMemberNo(member.id);
                              } else if (e.key === "Escape") {
                                setEditingMemberId(null);
                              }
                            }}
                            autoFocus
                            disabled={updateNumberMutation.isPending}
                            className="w-28 bg-background border border-[#DBA12C] rounded-lg px-2.5 py-1.5 font-mono-metric text-xs text-foreground focus:outline-none"
                            placeholder="e.g. 101"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveMemberNo(member.id)}
                            disabled={updateNumberMutation.isPending}
                            className="touch-target p-2 text-[#DBA12C] hover:bg-[#DBA12C]/10 rounded-lg transition-colors focus-gold"
                            title="Save (Enter)"
                            aria-label="Save Member No."
                          >
                            {updateNumberMutation.isPending ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingMemberId(null)}
                            disabled={updateNumberMutation.isPending}
                            className="touch-target p-2 text-muted-foreground hover:text-foreground hover:bg-secondary rounded-lg transition-colors focus-gold"
                            title="Cancel (Esc)"
                            aria-label="Cancel editing Member No."
                          >
                            <X className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5 group/id">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMemberId(member.id);
                              setEditNumberValue(member.memberProfile?.memberId || "");
                            }}
                            className="touch-target xl:min-h-0 xl:min-w-0 font-mono-metric font-bold text-xs tracking-wide text-[#F2C14E] hover:underline focus-gold rounded-lg px-1"
                            title="Click to edit Member No."
                          >
                            {member.memberProfile?.memberId || "N/A"}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditingMemberId(member.id);
                              setEditNumberValue(member.memberProfile?.memberId || "");
                            }}
                            className="opacity-100 xl:opacity-0 [@media(hover:hover)]:xl:group-hover/id:opacity-100 focus-visible:opacity-100 touch-target xl:min-h-[32px] xl:min-w-[32px] text-muted-foreground hover:text-[#F2C14E] hover:bg-[#DBA12C]/10 rounded-lg transition-surface focus-gold"
                            title="Edit Member No."
                            aria-label={`Edit Member No. for ${member.firstName}`}
                          >
                            <Edit2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </td>

                    {/* Member Name (Plus Jakarta Sans) */}
                    <td className="xl:px-6 xl:py-4 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => {
                          setDrawerTab("PROFILE");
                          setSelectedMember(member);
                        }}
                        className="min-h-[44px] flex items-center gap-3.5 hover:text-[#F2C14E] active:scale-[0.99] transition-surface text-left focus-gold rounded-xl pr-2 w-full xl:w-auto"
                      >
                        {member.memberProfile?.photoUrl ? (
                          <Image
                            src={resolveMediaUrl(member.memberProfile.photoUrl)}
                            alt={`${member.firstName} ${member.lastName}`}
                            width={36}
                            height={36}
                            className="w-9 h-9 rounded-full object-cover border border-border shrink-0"
                            unoptimized
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-full bg-secondary border border-border flex items-center justify-center font-mono-metric text-[#F2C14E] font-bold text-xs shrink-0">
                            {member.firstName.charAt(0)}
                            {member.lastName.charAt(0)}
                          </div>
                        )}
                        <span className="font-semibold text-foreground group-hover:text-[color:var(--brand-accent-text)] transition-colors truncate">
                          {member.firstName} {member.lastName}
                        </span>
                      </button>
                    </td>

                    {/* Email & Phone */}
                    <td className="xl:px-6 xl:py-4">
                      <p className="text-foreground text-sm break-all xl:break-normal">{member.email}</p>
                      <p className="font-mono-metric text-muted-foreground text-xs mt-1">
                        {member.phone || "N/A"}
                      </p>
                    </td>

                    {/* Gender */}
                    <td className="hidden xl:table-cell xl:px-6 xl:py-4 text-muted-foreground capitalize whitespace-nowrap">
                      {member.memberProfile?.gender?.toLowerCase() || "N/A"}
                    </td>

                    {/* Status & Latest Plan (Strict Semantic Palette + JetBrains Mono) */}
                    <td className="xl:px-6 xl:py-4 whitespace-nowrap">
                      <div className="flex flex-wrap items-center xl:flex-col xl:items-start gap-2 xl:gap-1">
                        <span
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border ${statusBadgeStyle.badge}`}
                        >
                          <span
                            aria-hidden="true"
                            className={`w-1.5 h-1.5 rounded-full ${statusBadgeStyle.dot}`}
                          />
                          {semanticStatus.label}
                        </span>
                        {latestSub?.plan?.name && (
                          <span className="font-mono-metric text-[11px] text-muted-foreground pl-1">
                            {latestSub.plan.name}
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Row Actions */}
                    <td className="xl:px-6 xl:py-4 pt-2.5 border-t border-border/60 xl:border-t-0 text-right whitespace-nowrap">
                      <div className="flex flex-wrap items-center justify-start xl:justify-end gap-1.5 xl:gap-1">
                        {isEligibleForRenewalReminder(member) && (
                          <button
                            type="button"
                            disabled={
                              remindingMemberId === member.id ||
                              member.memberProfile?.notificationsEnabled === false
                            }
                            onClick={() => sendReminderMutation.mutate(member.id)}
                            className="touch-target text-[#F2C14E] hover:bg-[#DBA12C]/15 transition-colors rounded-xl focus-gold disabled:opacity-40"
                            title={
                              member.memberProfile?.notificationsEnabled === false
                                ? "Notifications opted out by member"
                                : "Send Renewal Reminder (WhatsApp / Email)"
                            }
                            aria-label={`Send reminder to ${member.firstName}`}
                          >
                            {remindingMemberId === member.id ? (
                              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                            ) : (
                              <BellRing className="w-4 h-4" aria-hidden="true" />
                            )}
                          </button>
                        )}
                          <Link
                            href={getMemberPlanHref(member.id, isNative)}
                            className="touch-target text-muted-foreground hover:text-[#F2C14E] transition-colors rounded-xl hover:bg-[#DBA12C]/10 focus-gold"
                            title="Assign Plan"
                            aria-label={`Assign membership plan for ${member.firstName}`}
                          >
                            <FileText className="w-4 h-4" aria-hidden="true" />
                          </Link>
                          <button
                            type="button"
                            disabled={copyingLinkMemberId === (member.memberProfile?.id || member.id)}
                            onClick={() => copyRenewalLinkMutation.mutate(member.memberProfile?.id || member.id)}
                            className="touch-target text-muted-foreground hover:text-[#F2C14E] transition-colors rounded-xl hover:bg-[#DBA12C]/10 focus-gold disabled:opacity-40"
                            title="Copy Renewal Link"
                            aria-label={`Copy renewal link for ${member.firstName}`}
                          >
                            {copyingLinkMemberId === (member.memberProfile?.id || member.id) ? (
                              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                            ) : (
                              <Link2 className="w-4 h-4" aria-hidden="true" />
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={sharingWhatsappMemberId === (member.memberProfile?.id || member.id)}
                            onClick={() => shareWhatsappPaymentMutation.mutate(member)}
                            className="touch-target text-muted-foreground hover:text-[#22C55E] transition-colors rounded-xl hover:bg-[#22C55E]/10 focus-gold disabled:opacity-40"
                            title="Send UPI Payment Link on WhatsApp"
                            aria-label={`Send WhatsApp payment link to ${member.firstName}`}
                          >
                            {sharingWhatsappMemberId === (member.memberProfile?.id || member.id) ? (
                              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                            ) : (
                              <MessageCircle className="w-4 h-4" aria-hidden="true" />
                            )}
                          </button>
                        <Link
                          href={getMemberEditHref(member.id, isNative)}
                          className="touch-target text-muted-foreground hover:text-foreground transition-colors rounded-xl hover:bg-secondary focus-gold"
                          title="Edit Member"
                          aria-label={`Edit profile for ${member.firstName}`}
                        >
                          <Edit2 className="w-4 h-4" aria-hidden="true" />
                        </Link>
                        <button
                          type="button"
                          onClick={() => handleDelete(member.id, member.firstName)}
                          className="touch-target text-muted-foreground hover:text-foreground transition-colors rounded-xl hover:bg-secondary focus-gold"
                          title="Delete Member"
                          aria-label={`Delete member ${member.firstName}`}
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {!isLoading && hasMore && (
          <div className="px-6 py-4 border-t border-border bg-secondary/25 flex flex-col sm:flex-row items-center justify-between gap-3">
            <p className="font-mono-metric text-xs text-muted-foreground">
              Showing {members.length.toLocaleString()} of {totalBranchMembers.toLocaleString()} branch members
            </p>
            <button
              type="button"
              onClick={handleLoadMore}
              disabled={isLoadingMore}
              className="touch-target px-5 rounded-xl border border-[#DBA12C]/40 bg-[#DBA12C]/15 text-[#F2C14E] hover:bg-[#DBA12C]/25 font-mono-metric text-xs font-bold transition-colors focus-gold disabled:opacity-50 inline-flex items-center gap-2"
            >
              {isLoadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
              Load Next 100 Members
            </button>
          </div>
        )}
      </div>

      {/* Member Details Obsidian Glass Slide-Over Drawer */}
      <AnimatePresence>
        {selectedMember && (
          <div className="fixed inset-0 z-50 flex justify-end">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="absolute inset-0 bg-background/80 backdrop-blur-sm"
              onClick={() => setSelectedMember(null)}
            />

            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label={`Member profile for ${selectedMember.firstName} ${selectedMember.lastName}`}
              initial={shouldReduceMotion ? { opacity: 0 } : { x: "100%" }}
              animate={shouldReduceMotion ? { opacity: 1 } : { x: 0 }}
              exit={shouldReduceMotion ? { opacity: 0 } : { x: "100%" }}
              transition={{ duration: 0.25, ease: SUBTLE_EASE }}
              className="relative z-10 w-full max-w-xl h-full apple-glass-elevated border-l border-border rounded-none p-5 sm:p-7 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] flex flex-col justify-between overflow-y-auto custom-scrollbar shadow-2xl"
            >
              <div>
                {/* Drawer Top Bar */}
                <div className="flex items-center justify-between pb-5 border-b border-border">
                  <span className="font-mono-metric text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
                    Athlete Dossier
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setIsExercisePickerOpen(false);
                      setDrawerTab("PROFILE");
                      setSelectedMember(null);
                    }}
                    className="touch-target text-muted-foreground hover:text-foreground hover:bg-secondary rounded-full transition-colors focus-gold"
                    aria-label="Close member details drawer"
                  >
                    <X className="w-5 h-5" aria-hidden="true" />
                  </button>
                </div>

                {/* Member Avatar & Identity */}
                <div className="flex flex-col items-center text-center pt-7 pb-5 border-b border-border">
                  {selectedMember.memberProfile?.photoUrl ? (
                    <Image
                      src={resolveMediaUrl(selectedMember.memberProfile.photoUrl)}
                      alt={`${selectedMember.firstName} ${selectedMember.lastName}`}
                      width={88}
                      height={88}
                      className="w-22 h-22 rounded-full object-cover border-2 border-[#DBA12C]/45 mb-3.5"
                      unoptimized
                    />
                  ) : (
                    <div className="w-22 h-22 rounded-full bg-secondary border-2 border-[#DBA12C]/35 flex items-center justify-center font-display text-[#F2C14E] font-extrabold text-3xl mb-3.5">
                      {selectedMember.firstName.charAt(0)}
                      {selectedMember.lastName.charAt(0)}
                    </div>
                  )}

                  <h3 className="font-display text-2xl font-extrabold text-foreground tracking-tight">
                    {selectedMember.firstName} {selectedMember.lastName}
                  </h3>
                  <div className="flex flex-wrap items-center justify-center gap-2 mt-2">
                    <span className="font-mono-metric text-xs font-bold text-[#F2C14E] px-2.5 py-0.5 rounded-md bg-[#DBA12C]/15 border border-[#DBA12C]/30">
                      {selectedMember.memberProfile?.memberId || "Pending ID"}
                    </span>
                    {selectedMember.memberProfile?.subscriptions?.[0]?.plan?.name && (
                      <span className="font-mono-metric text-xs text-muted-foreground px-2.5 py-0.5 rounded-md bg-secondary border border-border">
                        {selectedMember.memberProfile.subscriptions[0].plan.name}
                      </span>
                    )}
                    {(() => {
                      const dLatest = selectedMember.memberProfile?.subscriptions?.[0];
                      const dActive = selectedMember.memberProfile?.subscriptions?.find(
                        (s: any) => s.status === "ACTIVE"
                      );
                      const dSem = getMembershipSemantic(dActive || dLatest, renderNowMs);
                      return (
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
                            SEMANTIC_STYLES[dSem.tone].badge
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className={`w-1.5 h-1.5 rounded-full ${SEMANTIC_STYLES[dSem.tone].dot}`}
                          />
                          {dSem.label}
                        </span>
                      );
                    })()}
                  </div>
                </div>

                {/* Drawer Section Tabs */}
                <div
                  role="tablist"
                  aria-label="Member dossier sections"
                  className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 mt-5 p-1 rounded-2xl bg-secondary/50 border border-border"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={drawerTab === "PROFILE"}
                    onClick={() => setDrawerTab("PROFILE")}
                    className={`touch-target px-2 py-2 rounded-xl text-[11px] sm:text-xs font-bold leading-tight transition-surface focus-gold ${
                      drawerTab === "PROFILE"
                        ? "bg-[#DBA12C] text-[#0A0A0C] shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    Overview
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={drawerTab === "WORKOUT"}
                    onClick={() => setDrawerTab("WORKOUT")}
                    className={`touch-target px-2 py-2 rounded-xl text-[11px] sm:text-xs font-bold leading-tight inline-flex items-center justify-center gap-1 transition-surface focus-gold ${
                      drawerTab === "WORKOUT"
                        ? "bg-[#DBA12C] text-[#0A0A0C] shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Dumbbell className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">Workout / Exercises</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={drawerTab === "PROGRESS"}
                    onClick={() => setDrawerTab("PROGRESS")}
                    className={`touch-target px-2 py-2 rounded-xl text-[11px] sm:text-xs font-bold leading-tight inline-flex items-center justify-center gap-1 transition-surface focus-gold ${
                      drawerTab === "PROGRESS"
                        ? "bg-[#DBA12C] text-[#0A0A0C] shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Activity className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">Body Progress</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={drawerTab === "DIET"}
                    onClick={() => setDrawerTab("DIET")}
                    className={`touch-target px-2 py-2 rounded-xl text-[11px] sm:text-xs font-bold leading-tight inline-flex items-center justify-center gap-1 transition-surface focus-gold ${
                      drawerTab === "DIET"
                        ? "bg-[#DBA12C] text-[#0A0A0C] shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Utensils className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">Diet Chart</span>
                  </button>
                </div>

                {drawerTab === "PROFILE" ? (
                  /* Structured Profile Attributes */
                  <div className="mt-5 grid grid-cols-2 gap-3">
                    <div className="bg-secondary/40 p-3.5 rounded-xl border border-border col-span-2 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-mono-metric text-[10px] text-muted-foreground uppercase tracking-widest mb-1">
                          Email
                        </p>
                        <p className="text-sm font-medium text-foreground truncate" title={selectedMember.email}>
                          {selectedMember.email}
                        </p>
                      </div>
                      {selectedMember.email && (
                        <button
                          type="button"
                          onClick={() =>
                            void openExternalUrl(
                              `mailto:${encodeURIComponent(selectedMember.email)}?subject=${encodeURIComponent(
                                "Lakzee Fitness Studio - Membership Reminder"
                              )}&body=${encodeURIComponent(
                                `Hi ${selectedMember.firstName || "Member"},\n\nJust checking in from Lakzee Fitness Studio regarding your membership.\n\nBest regards,\nLakzee Fitness Studio`
                              )}`
                            )
                          }
                          className="touch-target shrink-0 px-3 py-1.5 rounded-xl border border-[#DBA12C]/40 bg-[#DBA12C]/12 hover:bg-[#DBA12C]/22 text-[#F2C14E] text-xs font-bold inline-flex items-center gap-1.5 transition-surface focus-gold"
                          aria-label={`Compose Email reminder to ${selectedMember.firstName}`}
                        >
                          <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                          Email
                        </button>
                      )}
                    </div>
                    <div className="bg-secondary/40 p-3.5 rounded-xl border border-border">
                      <p className="font-mono-metric text-[10px] text-muted-foreground uppercase tracking-widest mb-1">
                        Phone
                      </p>
                      <p className="font-mono-metric text-sm font-medium text-foreground truncate">
                        {selectedMember.phone || "N/A"}
                      </p>
                    </div>
                    <div className="bg-secondary/40 p-3.5 rounded-xl border border-border">
                      <p className="font-mono-metric text-[10px] text-muted-foreground uppercase tracking-widest mb-1">
                        Gender
                      </p>
                      <p className="text-sm font-medium text-foreground capitalize">
                        {selectedMember.memberProfile?.gender?.toLowerCase() || "N/A"}
                      </p>
                    </div>
                    <div className="bg-secondary/40 p-3.5 rounded-xl border border-border">
                      <p className="font-mono-metric text-[10px] text-muted-foreground uppercase tracking-widest mb-1">
                        Blood Group
                      </p>
                      <p className="font-mono-metric text-sm font-medium text-foreground">
                        {selectedMember.memberProfile?.bloodGroup || "N/A"}
                      </p>
                    </div>
                    <div className="bg-secondary/40 p-3.5 rounded-xl border border-border">
                      <p className="font-mono-metric text-[10px] text-muted-foreground uppercase tracking-widest mb-1">
                        Height
                      </p>
                      <p className="font-mono-metric text-sm font-medium text-foreground">
                        {selectedMember.memberProfile?.heightCm ??
                        selectedMember.memberProfile?.height
                          ? `${selectedMember.memberProfile?.heightCm ?? selectedMember.memberProfile?.height} cm`
                          : "N/A"}
                      </p>
                    </div>
                    <div className="bg-secondary/40 p-3.5 rounded-xl border border-border col-span-2">
                      <p className="font-mono-metric text-[10px] text-muted-foreground uppercase tracking-widest mb-1">
                        Joined Date
                      </p>
                      <p className="font-mono-metric text-sm font-medium text-foreground">
                        {selectedMember.memberProfile?.joiningDate
                          ? new Date(selectedMember.memberProfile.joiningDate).toLocaleDateString()
                          : "N/A"}
                      </p>
                    </div>
                    {(() => {
                      const ptAssign = selectedMember.memberProfile?.ptAssignments?.[0];
                      if (!ptAssign) {
                        return (
                          <div
                            data-testid="member-overview-pt-card"
                            className="bg-secondary/40 p-3.5 rounded-xl border border-border col-span-2 flex items-center justify-between gap-2"
                          >
                            <div>
                              <p className="font-mono-metric text-[10px] text-muted-foreground uppercase tracking-widest mb-1">
                                Personal Training
                              </p>
                              <p className="text-xs text-muted-foreground">
                                No PT package assigned
                              </p>
                            </div>
                            <Link
                              href="/admin/trainers"
                              className="min-h-[44px] inline-flex items-center px-2 -mx-2 text-xs font-bold text-[color:var(--brand-accent-text)] hover:underline focus-gold shrink-0 rounded-lg"
                            >
                              Assign Trainer
                            </Link>
                          </div>
                        );
                      }

                      const remaining = Math.max(
                        0,
                        (ptAssign.totalSessions ?? 0) - (ptAssign.completedSessions ?? 0)
                      );
                      const isExpired =
                        ptAssign.status === "EXPIRED" ||
                        new Date(ptAssign.expiryDate).getTime() < new Date().setHours(0, 0, 0, 0);
                      const isDepleted = ptAssign.status === "COMPLETED" || remaining <= 0;
                      const ptTone =
                        isExpired || isDepleted
                          ? SEMANTIC_STYLES.danger
                          : remaining <= 3
                          ? SEMANTIC_STYLES.warning
                          : SEMANTIC_STYLES.success;

                      return (
                        <div
                          data-testid="member-overview-pt-card"
                          className="bg-secondary/40 p-3.5 rounded-xl border border-border col-span-2 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-mono-metric text-[10px] text-muted-foreground uppercase tracking-widest">
                                Assigned Trainer & PT Sessions
                              </p>
                              <p className="text-sm font-bold text-foreground truncate mt-0.5">
                                {ptAssign.trainer?.name || "Coach"}
                              </p>
                              <p className="text-[11px] text-muted-foreground truncate">
                                {ptAssign.packageTitle}
                              </p>
                            </div>
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold border shrink-0 ${ptTone.badge}`}
                            >
                              <span
                                aria-hidden="true"
                                className={`w-1.5 h-1.5 rounded-full ${ptTone.dot}`}
                              />
                              {isExpired
                                ? "Expired"
                                : isDepleted
                                ? "0 sessions left"
                                : `${remaining} / ${ptAssign.totalSessions} left`}
                            </span>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                ) : drawerTab === "WORKOUT" ? (
                  /* Structured Workout / Exercises Tab */
                  <div className="mt-5 space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-mono-metric text-[10px] uppercase tracking-widest text-muted-foreground">
                          Assigned Split
                        </p>
                        <p className="text-base font-bold text-foreground truncate">
                          {memberWorkout?.planTitle || "No Structured Plan Yet"}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsExercisePickerOpen(true)}
                        className="touch-target shrink-0 px-3.5 py-2 rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] text-xs font-bold inline-flex items-center gap-1.5 gold-glow-sm focus-gold"
                      >
                        <Dumbbell className="w-3.5 h-3.5" aria-hidden="true" />
                        {memberWorkout ? "Edit Routine" : "Assign Workout"}
                      </button>
                    </div>

                    {loadingMemberWorkout ? (
                      <div className="py-10 flex items-center justify-center gap-2 text-muted-foreground text-xs">
                        <Loader2 className="w-4 h-4 animate-spin text-[#DBA12C]" aria-hidden="true" />
                        <span>Loading assigned exercises...</span>
                      </div>
                    ) : !memberWorkout || memberWorkout.assignedDays.length === 0 ? (
                      <div className="rounded-2xl border border-dashed border-border bg-secondary/25 p-6 text-center space-y-3">
                        <Dumbbell className="w-8 h-8 mx-auto text-[#DBA12C]/70" aria-hidden="true" />
                        <div className="space-y-1">
                          <p className="text-sm font-semibold text-foreground">
                            No workout routine assigned
                          </p>
                          <p className="text-xs text-muted-foreground">
                            Build a Classic-to-Modern program by filtering exercises by Muscle Group, Era, and Equipment.
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {memberWorkout.assignedDays.map((day, dIdx) => (
                          <div
                            key={`${day.dayName}-${dIdx}`}
                            className="rounded-2xl border border-border bg-secondary/35 p-3.5 space-y-2.5"
                          >
                            <div className="flex items-center justify-between gap-2 pb-2 border-b border-border/70">
                              <h4 className="font-display text-sm font-bold text-[#F2C14E]">
                                {day.dayName}
                              </h4>
                              <span className="font-mono-metric text-[10px] text-muted-foreground">
                                {day.exercises.length}{" "}
                                {day.exercises.length === 1 ? "exercise" : "exercises"}
                              </span>
                            </div>

                            {day.exercises.length === 0 ? (
                              <p className="text-xs text-muted-foreground italic">
                                Rest / Active Recovery day
                              </p>
                            ) : (
                              <div className="space-y-2">
                                {day.exercises.map((item, eIdx) => (
                                  <div
                                    key={`${item.exerciseId}-${eIdx}`}
                                    className="rounded-xl bg-background/55 border border-border/80 p-2.5 space-y-1.5"
                                  >
                                    <div className="flex items-start justify-between gap-2">
                                      <p className="text-xs font-bold text-foreground">
                                        {item.exercise?.name || item.exerciseId}
                                      </p>
                                      <span className="font-mono-metric text-[11px] font-bold text-[#F2C14E] shrink-0">
                                        {item.sets} × {item.reps}
                                      </span>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      {item.exercise?.era && (
                                        <span className="font-mono-metric text-[10px] px-2 py-0.5 rounded-full bg-[#DBA12C]/15 text-[#F2C14E] border border-[#DBA12C]/30">
                                          {item.exercise.era}
                                        </span>
                                      )}
                                      {item.exercise?.muscleGroup && (
                                        <span className="font-mono-metric text-[10px] px-2 py-0.5 rounded-full bg-secondary text-foreground/85 border border-border">
                                          {item.exercise.muscleGroup}
                                        </span>
                                      )}
                                      {item.exercise?.equipment && (
                                        <span className="font-mono-metric text-[10px] px-2 py-0.5 rounded-full bg-secondary text-muted-foreground border border-border">
                                          {item.exercise.equipment}
                                        </span>
                                      )}
                                      {typeof item.restSeconds === "number" && (
                                        <span className="font-mono-metric text-[10px] text-muted-foreground ml-auto">
                                          Rest {item.restSeconds}s
                                        </span>
                                      )}
                                    </div>
                                    {item.notes && (
                                      <p className="text-[11px] text-muted-foreground italic">
                                        {item.notes}
                                      </p>
                                    )}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : drawerTab === "PROGRESS" ? (
                  <MemberBodyProgressPanel
                    key={selectedMember.id}
                    memberId={selectedMember.id}
                    memberName={`${selectedMember.firstName} ${selectedMember.lastName}`}
                    initialHeightCm={
                      selectedMember.memberProfile?.heightCm ??
                      selectedMember.memberProfile?.height ??
                      null
                    }
                  />
                ) : (
                  <MemberDietPanel
                    key={selectedMember.id}
                    memberId={selectedMember.id}
                    memberName={`${selectedMember.firstName} ${selectedMember.lastName}`}
                  />
                )}
              </div>

              {/* Drawer Sticky Actions */}
              <div className="mt-8 pt-5 border-t border-border space-y-2.5">
                <button
                  type="button"
                  disabled={
                    remindingMemberId === selectedMember.id ||
                    selectedMember.memberProfile?.notificationsEnabled === false
                  }
                  onClick={() => sendReminderMutation.mutate(selectedMember.id)}
                  className="w-full touch-target gap-2 bg-secondary/80 hover:border-[#DBA12C]/50 border border-border text-foreground font-semibold text-sm rounded-xl transition-colors focus-gold disabled:opacity-45"
                >
                  {remindingMemberId === selectedMember.id ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#DBA12C]" aria-hidden="true" />
                  ) : (
                    <BellRing className="w-4 h-4 text-[#DBA12C]" aria-hidden="true" />
                  )}
                  {selectedMember.memberProfile?.notificationsEnabled === false
                    ? "Reminders Opted Out"
                    : "Send Reminder (WhatsApp / Email)"}
                </button>
                <button
                  type="button"
                  disabled={sharingWhatsappMemberId === (selectedMember.memberProfile?.id || selectedMember.id)}
                  onClick={() => shareWhatsappPaymentMutation.mutate(selectedMember)}
                  className="w-full touch-target gap-2 border border-[#22C55E]/35 bg-[#22C55E]/[0.12] hover:bg-[#22C55E]/20 text-[#22C55E] font-bold text-sm rounded-xl transition-colors focus-gold disabled:opacity-45"
                >
                  {sharingWhatsappMemberId === (selectedMember.memberProfile?.id || selectedMember.id) ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <MessageCircle className="w-4 h-4" aria-hidden="true" />
                  )}
                  Send UPI Payment Link on WhatsApp
                </button>
                <button
                  type="button"
                  disabled={copyingLinkMemberId === (selectedMember.memberProfile?.id || selectedMember.id)}
                  onClick={() => copyRenewalLinkMutation.mutate(selectedMember.memberProfile?.id || selectedMember.id)}
                  className="w-full touch-target gap-2 bg-secondary/80 hover:border-[#DBA12C]/50 border border-border text-foreground font-semibold text-sm rounded-xl transition-colors focus-gold disabled:opacity-45"
                >
                  {copyingLinkMemberId === (selectedMember.memberProfile?.id || selectedMember.id) ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#DBA12C]" aria-hidden="true" />
                  ) : (
                    <Link2 className="w-4 h-4 text-[#DBA12C]" aria-hidden="true" />
                  )}
                  Copy One-Click Renewal Link
                </button>
                <div className="flex gap-3">
                  <Link
                    href={getMemberEditHref(selectedMember.id, isNative)}
                    className="flex-1 touch-target bg-secondary hover:bg-secondary/80 border border-border text-foreground font-semibold text-sm rounded-xl transition-colors text-center focus-gold"
                  >
                    Edit Profile
                  </Link>
                  <Link
                    href={getMemberPlanHref(selectedMember.id, isNative)}
                    className="flex-1 touch-target bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] font-bold text-sm rounded-xl transition-surface text-center gold-glow-sm focus-gold"
                  >
                    Manage Plan
                  </Link>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {selectedMember && (
        <ExercisePickerModal
          isOpen={isExercisePickerOpen}
          onClose={() => setIsExercisePickerOpen(false)}
          memberId={selectedMember.id}
          memberName={`${selectedMember.firstName} ${selectedMember.lastName}`}
          existingWorkout={memberWorkout}
        />
      )}
    </div>
  );
}

export default function MembersPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-[50vh]">
          <Loader2 className="w-7 h-7 animate-spin text-[#DBA12C]" aria-hidden="true" />
        </div>
      }
    >
      <MembersContent />
    </Suspense>
  );
}
