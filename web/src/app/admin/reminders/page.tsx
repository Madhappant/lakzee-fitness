"use client";

import { useState, useMemo } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import {
  BellRing,
  CheckCircle2,
  Loader2,
  Mail,
  MessageCircle,
  MessageSquare,
  Play,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import {
  fetchNotificationLogs,
  openManualEmailReminderLink,
  openManualWhatsAppReminderLink,
  resolveUnconfiguredReminderFailures,
  retryNotificationLog,
  runRemindersBatch,
} from "@/lib/api/notifications";
import type { NotificationLogRecord } from "@/lib/api/types";
import { useBranchScope } from "@/lib/branch-context";
import { openExternalUrl } from "@/lib/native/bridge";

const STATUS_FILTERS = ["ALL", "SENT", "FAILED", "SKIPPED"] as const;
const CHANNEL_FILTERS = ["ALL", "WHATSAPP", "EMAIL"] as const;

const MILESTONE_LABELS: Record<string, string> = {
  "7_DAYS": "7 Days Left",
  "3_DAYS": "3 Days Left",
  "1_DAY": "1 Day Left",
  EXPIRED: "Expired Today",
};

export default function RemindersPage() {
  const queryClient = useQueryClient();
  const { activeBranchId } = useBranchScope();
  const [statusFilter, setStatusFilter] = useState<(typeof STATUS_FILTERS)[number]>("ALL");
  const [channelFilter, setChannelFilter] = useState<(typeof CHANNEL_FILTERS)[number]>("ALL");
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [openingWaId, setOpeningWaId] = useState<string | null>(null);
  const [openingEmailId, setOpeningEmailId] = useState<string | null>(null);

  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ["notificationLogs", activeBranchId],
    queryFn: () => fetchNotificationLogs({ limit: 100 }),
    placeholderData: keepPreviousData,
  });

  const logs: NotificationLogRecord[] = useMemo(() => data?.data ?? [], [data?.data]);
  const channelStatus = data?.meta?.channels;

  const filteredLogs = useMemo(() => {
    return logs.filter((entry) => {
      if (statusFilter !== "ALL" && entry.status !== statusFilter) return false;
      if (channelFilter !== "ALL" && entry.channel !== channelFilter) return false;
      return true;
    });
  }, [logs, statusFilter, channelFilter]);

  const counts = useMemo(() => {
    let sent = 0;
    let failed = 0;
    let skipped = 0;
    let unconfiguredFailed = 0;
    for (const item of logs) {
      if (item.status === "SENT") sent += 1;
      else if (item.status === "FAILED") {
        failed += 1;
        if (
          item.errorMessage &&
          (item.errorMessage.includes("not configured") ||
            item.errorMessage.includes("WHATSAPP_PHONE_NUMBER_ID") ||
            item.errorMessage.includes("SMTP_") ||
            item.errorMessage.includes("GOOGLE_SCRIPT_URL"))
        ) {
          unconfiguredFailed += 1;
        }
      } else skipped += 1;
    }
    return { total: logs.length, sent, failed, skipped, unconfiguredFailed };
  }, [logs]);

  const runBatchMutation = useMutation({
    mutationFn: (dryRun: boolean) => runRemindersBatch({ dryRun }),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["notificationLogs"] });
      const s = res.data;
      toast.success(
        `${s.dryRun ? "[Dry-Run] " : ""}Sweep done (${s.targetDate}): ${s.sent} sent, ${s.failed} failed, ${s.skippedDuplicate} skipped`
      );
    },
    onError: (err: Error) => {
      toast.error(err.message || "Failed to execute reminder batch");
    },
  });

  const retryMutation = useMutation({
    mutationFn: (id: string) => retryNotificationLog(id),
    onMutate: (id) => setRetryingId(id),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["notificationLogs"] });
      if (res.data.status === "SENT") {
        toast.success(`Retried ${res.data.channel} reminder successfully`);
      } else if (res.data.status === "SKIPPED") {
        toast.info(res.data.reason || "Skipped automated retry — use WhatsApp button to send via wa.me");
      } else {
        toast.error(res.data.reason || "Retry attempt failed again");
      }
    },
    onError: (err: Error) => {
      toast.error(err.message || "Retry failed");
    },
    onSettled: () => setRetryingId(null),
  });

  const manualWhatsappMutation = useMutation({
    mutationFn: (id: string) => openManualWhatsAppReminderLink(id),
    onMutate: (id) => setOpeningWaId(id),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["notificationLogs"] });
      if (res.data.waUrl) {
        void openExternalUrl(res.data.waUrl);
      }
      toast.success(`Opened WhatsApp reminder for ${res.data.memberName}`, {
        action: res.data.waUrl
          ? {
              label: "Open WhatsApp",
              onClick: () => void openExternalUrl(res.data.waUrl),
            }
          : undefined,
      });
    },
    onError: (err: Error) => {
      toast.error(err.message || "Failed to generate WhatsApp reminder link");
    },
    onSettled: () => setOpeningWaId(null),
  });

  const manualEmailMutation = useMutation({
    mutationFn: (id: string) => openManualEmailReminderLink(id),
    onMutate: (id) => setOpeningEmailId(id),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["notificationLogs"] });
      if (res.data.mailtoUrl) {
        void openExternalUrl(res.data.mailtoUrl);
      }
      toast.success(`Opened Email composer for ${res.data.memberName}`, {
        action: res.data.mailtoUrl
          ? {
              label: "Open Email",
              onClick: () => void openExternalUrl(res.data.mailtoUrl),
            }
          : undefined,
      });
    },
    onError: (err: Error) => {
      toast.error(err.message || "Failed to generate Email reminder link");
    },
    onSettled: () => setOpeningEmailId(null),
  });

  const resolveFailuresMutation = useMutation({
    mutationFn: resolveUnconfiguredReminderFailures,
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["notificationLogs"] });
      toast.success(`Cleared ${res.data.resolvedCount} unconfigured channel failure(s)`);
    },
    onError: (err: Error) => {
      toast.error(err.message || "Failed to resolve failure logs");
    },
  });

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-6 border-b border-border">
        <div className="space-y-1.5">
          <div className="flex items-center gap-3">
            <p className="font-mono-metric text-[11px] uppercase tracking-[0.2em] text-muted-foreground">
              Automation Console
            </p>
            <span className="font-mono-metric text-[11px] px-2.5 py-0.5 rounded-full bg-secondary border border-border text-foreground/80">
              {counts.total} logs
            </span>
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-foreground">
            Expiry Reminders & Delivery Logs
          </h1>
          <p className="text-muted-foreground text-sm">
            Track idempotent WhatsApp and Email renewal deliveries, trigger dry-run sweeps, and retry failed sends.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/admin/settings"
            className="touch-target gap-2 px-4 rounded-xl bg-secondary border border-border text-foreground hover:border-foreground/25 text-xs font-semibold transition-colors focus-gold"
          >
            <Settings className="w-4 h-4 text-[#DBA12C]" aria-hidden="true" />
            Channel Rules
          </Link>
          <button
            type="button"
            disabled={runBatchMutation.isPending}
            onClick={() => runBatchMutation.mutate(true)}
            className="touch-target gap-2 px-4 rounded-xl bg-secondary border border-border text-foreground hover:border-[#DBA12C]/50 font-mono-metric text-xs font-bold transition-colors focus-gold disabled:opacity-50"
          >
            {runBatchMutation.isPending ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#DBA12C]" aria-hidden="true" />
            ) : (
              <Play className="w-3.5 h-3.5 text-[#DBA12C]" aria-hidden="true" />
            )}
            Dry-Run Sweep
          </button>
          <button
            type="button"
            disabled={runBatchMutation.isPending}
            onClick={() => runBatchMutation.mutate(false)}
            className="touch-target gap-2 px-5 rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] font-bold text-sm transition-surface gold-glow-sm focus-gold disabled:opacity-50"
          >
            <BellRing className="w-4 h-4" aria-hidden="true" />
            Run Live Sweep
          </button>
        </div>
      </div>

      {/* Channel Automation Readiness & Stale Config Resolution Banner */}
      {channelStatus && (!channelStatus.whatsappAutoConfigured || !channelStatus.emailAutoConfigured || counts.unconfiguredFailed > 0) && (
        <div className="glass-panel p-4 sm:p-5 border border-[#DBA12C]/35 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border font-semibold ${
                  channelStatus.emailAutoConfigured
                    ? "bg-[#22C55E]/[0.12] text-[#22C55E] border-[#22C55E]/30"
                    : "bg-[#FACC15]/[0.14] text-[#FACC15] border-[#FACC15]/30"
                }`}
              >
                <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                {channelStatus.emailAutoConfigured
                  ? "Automated Email Active"
                  : "Manual Email (mailto:) Ready"}
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border font-semibold bg-[#22C55E]/[0.12] text-[#22C55E] border-[#22C55E]/30">
                <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                {channelStatus.whatsappAutoConfigured
                  ? "Meta WhatsApp API Active"
                  : "Admin WhatsApp (wa.me) Active"}
              </span>
            </div>
            {(!channelStatus.whatsappAutoConfigured || !channelStatus.emailAutoConfigured) && (
              <p className="text-xs text-muted-foreground leading-relaxed">
                Tap <strong className="text-foreground font-semibold">WhatsApp</strong>{" "}or{" "}<strong className="text-foreground font-semibold">Email</strong>{" "}on any log row to open your device&apos;s WhatsApp or Email app pre-filled with the renewal message and link.
              </p>
            )}
          </div>

          {counts.unconfiguredFailed > 0 && (
            <button
              type="button"
              disabled={resolveFailuresMutation.isPending}
              onClick={() => resolveFailuresMutation.mutate()}
              className="touch-target shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[#FACC15]/40 bg-[#FACC15]/[0.12] text-[#FACC15] hover:bg-[#FACC15]/20 text-xs font-bold transition-colors focus-gold disabled:opacity-50"
            >
              {resolveFailuresMutation.isPending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              Clear Config Errors ({counts.unconfiguredFailed})
            </button>
          )}
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="glass-panel p-5 space-y-1">
          <p className="font-mono-metric text-[11px] uppercase tracking-wider text-muted-foreground">
            Logged Attempts
          </p>
          <p className="font-display text-3xl font-extrabold text-foreground">{counts.total}</p>
        </div>
        <div className="glass-panel p-5 space-y-1">
          <p className="font-mono-metric text-[11px] uppercase tracking-wider text-muted-foreground">
            Delivered (Sent)
          </p>
          <p className="font-display text-3xl font-extrabold text-[#22C55E]">{counts.sent}</p>
        </div>
        <div className="glass-panel p-5 space-y-1">
          <p className="font-mono-metric text-[11px] uppercase tracking-wider text-muted-foreground">
            Failed (Retryable)
          </p>
          <p className={`font-display text-3xl font-extrabold ${counts.failed > 0 ? "text-[#EF4444]" : "text-foreground"}`}>
            {counts.failed}
          </p>
        </div>
        <div className="glass-panel p-5 space-y-1">
          <p className="font-mono-metric text-[11px] uppercase tracking-wider text-muted-foreground">
            Skipped (Manual / Unset)
          </p>
          <p className={`font-display text-3xl font-extrabold ${counts.skipped > 0 ? "text-[#FACC15]" : "text-muted-foreground"}`}>
            {counts.skipped}
          </p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="glass-panel p-4 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Filter logs by delivery status">
          {STATUS_FILTERS.map((st) => {
            const active = statusFilter === st;
            return (
              <button
                key={st}
                type="button"
                aria-pressed={active}
                onClick={() => setStatusFilter(st)}
                className={`touch-target px-4 rounded-xl font-mono-metric text-xs font-bold border transition-surface focus-gold ${
                  active
                    ? "bg-[#DBA12C] text-[#0A0A0C] border-[#DBA12C]"
                    : "bg-secondary/50 text-muted-foreground border-border hover:text-foreground"
                }`}
              >
                {st}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {CHANNEL_FILTERS.map((ch) => {
            const active = channelFilter === ch;
            return (
              <button
                key={ch}
                type="button"
                aria-pressed={active}
                onClick={() => setChannelFilter(ch)}
                className={`touch-target px-3.5 rounded-xl font-mono-metric text-xs font-semibold border transition-surface focus-gold ${
                  active
                    ? "bg-foreground text-background border-foreground"
                    : "bg-secondary/50 text-muted-foreground border-border hover:text-foreground"
                }`}
              >
                {ch}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => refetch()}
            disabled={isFetching}
            className="touch-target px-3 rounded-xl bg-secondary border border-border text-muted-foreground hover:text-foreground transition-colors focus-gold"
            aria-label="Refresh delivery logs"
          >
            <RefreshCw className={`w-4 h-4 ${isFetching ? "animate-spin text-[#DBA12C]" : ""}`} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Delivery Logs Table (Desktop Table + Mobile Card Stack in Single DOM) */}
      <div className="glass-panel overflow-hidden">
        <div className="md:overflow-x-auto custom-scrollbar">
          <table className="block md:table w-full text-left text-sm">
            <thead className="hidden md:table-header-group bg-secondary/50 border-b border-border text-muted-foreground">
              <tr>
                <th className="px-6 py-4 font-mono-metric text-[11px] uppercase tracking-wider font-medium">
                  Member
                </th>
                <th className="px-6 py-4 font-mono-metric text-[11px] uppercase tracking-wider font-medium">
                  Channel
                </th>
                <th className="px-6 py-4 font-mono-metric text-[11px] uppercase tracking-wider font-medium">
                  Milestone
                </th>
                <th className="px-6 py-4 font-mono-metric text-[11px] uppercase tracking-wider font-medium">
                  Status
                </th>
                <th className="px-6 py-4 font-mono-metric text-[11px] uppercase tracking-wider font-medium">
                  Timestamp
                </th>
                <th className="px-6 py-4 font-mono-metric text-[11px] uppercase tracking-wider font-medium text-right">
                  Action
                </th>
              </tr>
            </thead>
            <tbody className="flex flex-col gap-3 p-3 md:p-0 md:table-row-group md:divide-y md:divide-border">
              {isLoading && (
                <tr className="block md:table-row">
                  <td colSpan={6} className="block md:table-cell px-6 py-14 text-center">
                    <Loader2 className="w-6 h-6 animate-spin text-[#DBA12C] mx-auto" aria-hidden="true" />
                  </td>
                </tr>
              )}

              {!isLoading && filteredLogs.length === 0 && (
                <tr className="block md:table-row">
                  <td colSpan={6} className="block md:table-cell px-6 py-16 text-center text-muted-foreground">
                    <p className="text-sm font-medium text-foreground">No notification deliveries logged yet</p>
                    <p className="text-xs text-muted-foreground mt-1">
                      Trigger a Dry-Run Sweep or send a manual reminder from the Members directory.
                    </p>
                  </td>
                </tr>
              )}

              {filteredLogs.map((log) => {
                const fullName = log.member?.user
                  ? `${log.member.user.firstName} ${log.member.user.lastName}`
                  : log.memberId;
                const memberNo = log.member?.memberId ? `#${log.member.memberId}` : "";
                const isSent = log.status === "SENT";
                const isFailed = log.status === "FAILED";
                const isDryRun = Boolean(log.providerMessageId?.startsWith("dry-"));
                const isManualWaSent = isSent && log.providerMessageId === "wa-me-manual";
                const isManualEmailSent = isSent && log.providerMessageId === "mailto-manual";
                const hasMemberEmail = Boolean(log.member?.user?.email);

                return (
                  <tr
                    key={log.id}
                    className="flex flex-col gap-2.5 rounded-2xl border border-border bg-secondary/20 p-4 md:table-row md:rounded-none md:border-0 md:bg-transparent md:p-0 [@media(hover:hover)]:hover:bg-[#F5F5F7]/[0.03] transition-colors"
                  >
                    <td className="md:px-6 md:py-4 whitespace-nowrap">
                      <div className="flex items-center gap-2.5">
                        {memberNo && (
                          <span className="font-mono-metric text-xs font-bold text-[#F2C14E]">
                            {memberNo}
                          </span>
                        )}
                        <div className="min-w-0">
                          <p className="font-semibold text-foreground truncate">{fullName}</p>
                          <p className="font-mono-metric text-[11px] text-muted-foreground truncate">
                            {log.channel === "WHATSAPP"
                              ? log.member?.whatsappNumber || log.member?.user?.phone || "No WhatsApp"
                              : log.member?.user?.email || "No Email"}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td className="md:px-6 md:py-4 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5 font-mono-metric text-xs font-semibold text-foreground px-2.5 py-1 rounded-lg bg-secondary border border-border">
                        {log.channel === "WHATSAPP" ? (
                          <MessageSquare className="w-3.5 h-3.5 text-[#DBA12C]" aria-hidden="true" />
                        ) : (
                          <Mail className="w-3.5 h-3.5 text-foreground" aria-hidden="true" />
                        )}
                        {log.channel}
                      </span>
                    </td>

                    <td className="md:px-6 md:py-4 whitespace-nowrap font-mono-metric text-xs text-foreground">
                      <div>
                        <span>{MILESTONE_LABELS[log.milestone] || log.milestone}</span>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          Cycle {new Date(log.cycleExpiryDate).toLocaleDateString()}
                        </p>
                      </div>
                    </td>

                    <td className="md:px-6 md:py-4">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full font-mono-metric text-xs font-bold border ${
                            isSent
                              ? "bg-[#22C55E]/[0.14] text-[#22C55E] border-[#22C55E]/30"
                              : isFailed
                                ? "bg-[#EF4444]/[0.14] text-[#EF4444] border-[#EF4444]/30"
                                : "bg-[#FACC15]/[0.15] text-[#FACC15] border-[#FACC15]/[0.35]"
                          }`}
                        >
                          {isSent ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#22C55E]" aria-hidden="true" />
                          ) : isFailed ? (
                            <ShieldAlert className="w-3.5 h-3.5 text-[#EF4444]" aria-hidden="true" />
                          ) : null}
                          {log.status}
                        </span>
                        {isDryRun && (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full font-mono-metric text-[10px] font-bold border border-border bg-secondary text-muted-foreground">
                            DRY RUN
                          </span>
                        )}
                      </div>
                      {log.errorMessage && (
                        <p className="text-[11px] text-muted-foreground mt-1 max-w-xs truncate" title={log.errorMessage}>
                          {log.errorMessage}
                        </p>
                      )}
                    </td>

                    <td className="md:px-6 md:py-4 whitespace-nowrap font-mono-metric text-xs text-muted-foreground">
                      {new Date(log.sentAt).toLocaleString()}
                    </td>

                    <td className="md:px-6 md:py-4 pt-2 border-t border-border/60 md:border-t-0 text-right whitespace-nowrap">
                      <div className="flex flex-wrap items-center justify-start md:justify-end gap-2">
                        {log.channel === "WHATSAPP" && (
                          <button
                            type="button"
                            disabled={openingWaId === log.id}
                            onClick={() => manualWhatsappMutation.mutate(log.id)}
                            className={`touch-target inline-flex items-center gap-1.5 px-3 rounded-xl border font-mono-metric text-xs font-bold transition-surface active:scale-[0.98] focus-gold disabled:opacity-50 ${
                              isManualWaSent
                                ? "border-[#22C55E]/25 bg-secondary text-[#22C55E] hover:bg-[#22C55E]/15"
                                : "border-[#22C55E]/40 bg-[#22C55E]/[0.12] text-[#22C55E] hover:bg-[#22C55E]/22"
                            }`}
                            aria-label={`Send WhatsApp reminder via wa.me to ${fullName}`}
                          >
                            {openingWaId === log.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                            {isManualWaSent ? "Resend WA" : "WhatsApp"}
                          </button>
                        )}
                        {log.channel === "EMAIL" && hasMemberEmail && (
                          <button
                            type="button"
                            disabled={openingEmailId === log.id}
                            onClick={() => manualEmailMutation.mutate(log.id)}
                            className={`touch-target inline-flex items-center gap-1.5 px-3 rounded-xl border font-mono-metric text-xs font-bold transition-surface active:scale-[0.98] focus-gold disabled:opacity-50 ${
                              isManualEmailSent || isSent
                                ? "border-[#DBA12C]/30 bg-secondary text-[#F2C14E] hover:bg-[#DBA12C]/15"
                                : "border-[#DBA12C]/45 bg-[#DBA12C]/[0.12] text-[#F2C14E] hover:bg-[#DBA12C]/22"
                            }`}
                            aria-label={`Send Email reminder to ${fullName}`}
                          >
                            {openingEmailId === log.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                            {isSent ? "Resend Email" : "Email"}
                          </button>
                        )}
                        {isFailed &&
                        (log.channel === "EMAIL" ||
                          channelStatus?.whatsappAutoConfigured !== false ||
                          !log.errorMessage?.includes("not configured")) ? (
                          <button
                            type="button"
                            disabled={retryingId === log.id}
                            onClick={() => retryMutation.mutate(log.id)}
                            className="touch-target inline-flex items-center gap-1.5 px-3.5 rounded-xl border border-[#DBA12C]/50 bg-[#DBA12C]/12 text-[#F2C14E] hover:bg-[#DBA12C]/22 active:scale-[0.98] font-mono-metric text-xs font-bold transition-surface focus-gold disabled:opacity-50"
                            aria-label={`Retry ${log.channel} reminder`}
                          >
                            {retryingId === log.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                            Retry
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
