/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import { Camera, Loader2, LogIn, LogOut, Search, X } from "lucide-react";
import {
  checkInMember,
  checkOutMember,
  extractAttendanceInputId,
  fetchTodayAttendance,
  scanAttendanceQr,
} from "@/lib/api/attendance";
import { fetchMembers } from "@/lib/api/members";
import type { ApiResponse, AttendanceRecord, MemberRecord } from "@/lib/api/types";
import { useBranchScope } from "@/lib/branch-context";
import { ensureCameraPermission, triggerHaptic } from "@/lib/native/bridge";

const Scanner = dynamic(
  () => import("@yudiel/react-qr-scanner").then((mod) => mod.Scanner),
  {
    ssr: false,
    loading: () => (
      <div className="flex items-center justify-center h-full w-full bg-muted/20 text-muted-foreground text-sm">
        Initializing camera...
      </div>
    ),
  }
);

const QR_DEBOUNCE_MS = 2500;

export default function AttendancePage() {
  const queryClient = useQueryClient();
  const { activeBranchId } = useBranchScope();

  const [lakzeeId, setLakzeeId] = useState("");
  const [checkOutId, setCheckOutId] = useState("");
  // Single-camera mutex prevents duplicate hardware Scanner streams fighting on mobile/desktop
  const [activeScanner, setActiveScanner] = useState<"NONE" | "IN" | "OUT">("NONE");
  const [scanCooldownActive, setScanCooldownActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const scanLockRef = useRef<{ lastValue: string; lockedUntil: number }>({
    lastValue: "",
    lockedUntil: 0,
  });
  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cooldownTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
      if (cooldownTimerRef.current) clearTimeout(cooldownTimerRef.current);
    };
  }, []);

  const showToast = (type: "success" | "error", text: string) => {
    if (statusTimerRef.current) clearTimeout(statusTimerRef.current);
    setStatusMessage({ type, text });
    statusTimerRef.current = setTimeout(() => setStatusMessage(null), 3200);
  };

  const { data, isLoading } = useQuery({
    queryKey: ["attendance", activeBranchId],
    queryFn: fetchTodayAttendance,
    staleTime: 30_000,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });

  const logs: AttendanceRecord[] = useMemo(() => data?.data ?? [], [data]);

  const { data: membersData } = useQuery({
    queryKey: ["members", activeBranchId],
    queryFn: () => fetchMembers({ sort: "asc", limit: 200 }),
    staleTime: 60_000,
  });

  const datalistMembers = useMemo(() => {
    const rawList: MemberRecord[] = membersData?.data ?? [];
    return rawList.filter((m) => Boolean(m?.memberProfile?.id && m?.memberProfile?.memberId));
  }, [membersData]);

  const applyCheckInToCache = (newLog: AttendanceRecord | undefined) => {
    if (!newLog?.id) return;
    queryClient.setQueryData<ApiResponse<AttendanceRecord[]>>(
      ["attendance", activeBranchId],
      (prev) => {
        if (!prev || !Array.isArray(prev.data)) return prev;
        const filtered = prev.data.filter((item) => item.id !== newLog.id);
        return {
          ...prev,
          data: [newLog, ...filtered],
          meta: {
            ...prev.meta,
            total: filtered.length + 1,
          },
        };
      }
    );
  };

  const applyCheckOutToCache = (updatedLog: AttendanceRecord | undefined) => {
    if (!updatedLog?.id) return;
    queryClient.setQueryData<ApiResponse<AttendanceRecord[]>>(
      ["attendance", activeBranchId],
      (prev) => {
        if (!prev || !Array.isArray(prev.data)) return prev;
        let matched = false;
        const nextRows = prev.data.map((row) => {
          if (row.id === updatedLog.id) {
            matched = true;
            return {
              ...row,
              checkOut: updatedLog.checkOut,
              member: updatedLog.member ?? row.member,
            };
          }
          return row;
        });
        return {
          ...prev,
          data: matched ? nextRows : [updatedLog, ...nextRows],
        };
      }
    );
  };

  const mutation = useMutation({
    mutationFn: (vars: { identifier: string; mode: "manual" | "qr" }) =>
      vars.mode === "qr" ? scanAttendanceQr(vars.identifier) : checkInMember(vars.identifier),
    onSuccess: (res) => {
      applyCheckInToCache(res.data);
      setLakzeeId("");
      setActiveScanner("NONE");
      void triggerHaptic("success");
      showToast("success", res.message || "Member checked in");
      void queryClient.invalidateQueries({ queryKey: ["attendance"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboardStats"] });
      void queryClient.invalidateQueries({ queryKey: ["reports"] });
    },
    onError: (err: Error) => {
      void triggerHaptic("error");
      showToast("error", err.message || "Check-in failed");
    },
  });

  const checkoutMut = useMutation({
    mutationFn: checkOutMember,
    onSuccess: (res) => {
      applyCheckOutToCache(res.data);
      setCheckOutId("");
      setActiveScanner("NONE");
      void triggerHaptic("success");
      showToast("success", res.message || "Member checked out");
      void queryClient.invalidateQueries({ queryKey: ["attendance"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboardStats"] });
      void queryClient.invalidateQueries({ queryKey: ["reports"] });
    },
    onError: (err: Error) => {
      void triggerHaptic("error");
      showToast("error", err.message || "Check-out failed");
    },
  });

  const handleCheckIn = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = extractAttendanceInputId(lakzeeId);
    if (!cleaned || mutation.isPending) return;
    mutation.mutate({ identifier: cleaned, mode: "manual" });
  };

  const handleCheckOut = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = extractAttendanceInputId(checkOutId);
    if (!cleaned || checkoutMut.isPending) return;
    checkoutMut.mutate(cleaned);
  };

  const handleScan = (result: any) => {
    if (activeScanner === "NONE" || mutation.isPending || checkoutMut.isPending) return;
    if (!result || result.length === 0) return;

    const first = result[0];
    const rawScanned =
      typeof first === "string" ? first : first?.rawValue || first?.text || "";
    const normalizedId = extractAttendanceInputId(String(rawScanned));
    if (!normalizedId) return;

    const nowMs = Date.now();
    if (
      nowMs < scanLockRef.current.lockedUntil &&
      (scanLockRef.current.lastValue === normalizedId || nowMs < scanLockRef.current.lockedUntil)
    ) {
      return;
    }

    scanLockRef.current = {
      lastValue: normalizedId,
      lockedUntil: nowMs + QR_DEBOUNCE_MS,
    };
    setScanCooldownActive(true);
    if (cooldownTimerRef.current) clearTimeout(cooldownTimerRef.current);
    cooldownTimerRef.current = setTimeout(() => {
      setScanCooldownActive(false);
    }, QR_DEBOUNCE_MS);

    if (activeScanner === "IN") {
      setLakzeeId(normalizedId);
      mutation.mutate({ identifier: normalizedId, mode: "qr" });
    } else if (activeScanner === "OUT") {
      setCheckOutId(normalizedId);
      checkoutMut.mutate(normalizedId);
    }
  };

  const handleScanError = () => {
    setCameraError("Camera unavailable or permission denied. Close camera or enter ID manually.");
  };

  const toggleScanner = async (target: "IN" | "OUT") => {
    setScanCooldownActive(false);
    setCameraError(null);
    if (activeScanner === target) {
      setActiveScanner("NONE");
      return;
    }
    const granted = await ensureCameraPermission();
    if (!granted) {
      setCameraError("Camera permission denied. Enable camera access in Settings or enter ID manually.");
      setActiveScanner(target);
      return;
    }
    void triggerHaptic("light");
    setActiveScanner(target);
  };

  const activeInsideCount = useMemo(
    () => logs.filter((l) => !l.checkOut).length,
    [logs]
  );

  return (
    <div className="max-w-5xl mx-auto space-y-8 pb-10">
      {statusMessage && (
        <div
          role="status"
          aria-live="polite"
          data-testid="attendance-status-toast"
          className={`fixed top-[max(1.5rem,calc(env(safe-area-inset-top)+0.5rem))] left-1/2 -translate-x-1/2 z-[100] px-6 py-3 shadow-xl rounded-full font-medium text-center transition-opacity ${
            statusMessage.type === "success"
              ? "bg-[#22C55E]/20 border border-[#22C55E]/50 text-[#22C55E] backdrop-blur-md"
              : "bg-[#EF4444]/20 border border-[#EF4444]/50 text-[#EF4444] backdrop-blur-md"
          }`}
        >
          {statusMessage.text}
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold font-display mb-1">Daily Attendance</h1>
          <p className="text-muted-foreground text-sm">
            Instant QR pass check-in, manual member lookup, and live floor presence.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="apple-glass rounded-xl px-4 py-2 text-xs">
            <span className="text-muted-foreground">Active on Floor: </span>
            <span className="font-mono-metric font-bold text-[color:var(--sem-success-text)]">
              {activeInsideCount}
            </span>
          </div>
          <div className="apple-glass rounded-xl px-4 py-2 text-xs">
            <span className="text-muted-foreground">Today: </span>
            <span data-testid="attendance-today-count" className="font-mono-metric font-bold text-[color:var(--brand-accent-text)]">
              {logs.length}
            </span>
          </div>
        </div>
      </div>

      {/* Quick Check-in & Check-out Modules */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 sm:gap-8">
        {/* Check-In Panel */}
        <div className="apple-glass rounded-2xl p-5 sm:p-8 relative overflow-hidden">
          <div className="absolute top-0 right-0 p-8 opacity-5 pointer-events-none">
            <LogIn className="w-40 h-40 text-brand-gold" />
          </div>

          <div className="flex flex-wrap items-center justify-between relative z-10 mb-6 gap-3">
            <h2 className="text-xl font-bold text-brand-gold font-display">Check-in Scanner</h2>
            <button
              type="button"
              onClick={() => toggleScanner("IN")}
              className="touch-target flex items-center gap-2 px-4 rounded-xl bg-muted/50 border border-border hover:bg-muted transition-colors text-sm font-medium focus-gold shrink-0"
            >
              {activeScanner === "IN" ? (
                <>
                  <X className="w-4 h-4" /> Close Camera
                </>
              ) : (
                <>
                  <Camera className="w-4 h-4" /> Scan QR
                </>
              )}
            </button>
          </div>

          {activeScanner === "IN" && (
            <div className="relative z-10 w-full max-w-sm mx-auto mb-6 overflow-hidden rounded-xl border border-brand-gold/30 aspect-square bg-background flex items-center justify-center">
              {cameraError ? (
                <p role="alert" className="p-4 text-center text-xs text-[#EF4444]">
                  {cameraError}
                </p>
              ) : (
                <Scanner
                  key="qr-scanner-in"
                  onScan={handleScan}
                  onError={handleScanError}
                  formats={["qr_code"]}
                  sound={false}
                  allowMultiple
                  scanDelay={QR_DEBOUNCE_MS}
                  paused={scanCooldownActive || mutation.isPending}
                />
              )}
            </div>
          )}

          <form onSubmit={handleCheckIn} className="flex flex-col sm:flex-row gap-3 relative z-10">
            <div className="flex-1 relative">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-brand-gold/50" />
              <input
                required
                aria-label="Member ID, QR token, or name for check-in"
                type="text"
                list="members-datalist"
                placeholder="Scan QR, enter ID (001), or Name"
                value={lakzeeId}
                onChange={(e) => setLakzeeId(e.target.value)}
                className="w-full bg-card/50 border border-brand-gold/30 rounded-xl pl-12 pr-4 py-3.5 text-base font-mono-metric text-brand-gold focus:border-brand-gold focus:ring-1 focus:ring-brand-gold outline-none transition-surface"
              />
              <datalist id="members-datalist">
                {datalistMembers.map((m) => (
                  <option
                    key={m.memberProfile!.id}
                    value={`${m.memberProfile!.memberId} - ${m.firstName} ${m.lastName}`}
                  />
                ))}
              </datalist>
            </div>
            <button
              type="submit"
              disabled={mutation.isPending}
              className="flex items-center justify-center gap-2 px-6 min-h-[48px] rounded-xl text-[#0A0A0C] bg-[#DBA12C] hover:bg-[#F2C14E] font-bold transition-surface gold-glow-sm disabled:opacity-50 focus-gold w-full sm:w-auto shrink-0"
            >
              {mutation.isPending ? (
                <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
              ) : (
                <LogIn className="w-5 h-5" aria-hidden="true" />
              )}
              Check In
            </button>
          </form>
        </div>

        {/* Check-Out Panel */}
        <div className="apple-glass rounded-2xl p-5 sm:p-8 relative overflow-hidden">
          <div className="absolute top-0 right-0 p-8 opacity-5 pointer-events-none">
            <LogOut className="w-40 h-40 text-foreground" />
          </div>

          <div className="flex flex-wrap items-center justify-between relative z-10 mb-6 gap-3">
            <h2 className="text-xl font-bold text-foreground font-display">Check-out Scanner</h2>
            <button
              type="button"
              onClick={() => toggleScanner("OUT")}
              className="touch-target flex items-center gap-2 px-4 rounded-xl bg-muted/50 border border-border hover:bg-muted transition-colors text-sm font-medium focus-gold shrink-0"
            >
              {activeScanner === "OUT" ? (
                <>
                  <X className="w-4 h-4" /> Close Camera
                </>
              ) : (
                <>
                  <Camera className="w-4 h-4" /> Scan QR
                </>
              )}
            </button>
          </div>

          {activeScanner === "OUT" && (
            <div className="relative z-10 w-full max-w-sm mx-auto mb-6 overflow-hidden rounded-xl border border-foreground/30 aspect-square bg-background flex items-center justify-center">
              {cameraError ? (
                <p role="alert" className="p-4 text-center text-xs text-[#EF4444]">
                  {cameraError}
                </p>
              ) : (
                <Scanner
                  key="qr-scanner-out"
                  onScan={handleScan}
                  onError={handleScanError}
                  formats={["qr_code"]}
                  sound={false}
                  allowMultiple
                  scanDelay={QR_DEBOUNCE_MS}
                  paused={scanCooldownActive || checkoutMut.isPending}
                />
              )}
            </div>
          )}

          <form onSubmit={handleCheckOut} className="flex flex-col sm:flex-row gap-3 relative z-10">
            <div className="flex-1 relative">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
              <input
                required
                aria-label="Member ID, QR token, or name for check-out"
                type="text"
                list="members-datalist"
                placeholder="Scan QR, enter ID (001), or Name"
                value={checkOutId}
                onChange={(e) => setCheckOutId(e.target.value)}
                className="w-full bg-card/50 border border-border rounded-xl pl-12 pr-4 py-3.5 text-base font-mono-metric text-foreground focus:border-[#DBA12C] focus:ring-1 focus:ring-[#DBA12C] outline-none transition-surface"
              />
            </div>
            <button
              type="submit"
              disabled={checkoutMut.isPending}
              className="flex items-center justify-center gap-2 px-6 min-h-[48px] rounded-xl text-[#0A0A0C] bg-[#F5F5F7] hover:bg-white border border-border font-bold transition-surface shadow-sm disabled:opacity-50 focus-gold w-full sm:w-auto shrink-0"
            >
              {checkoutMut.isPending ? (
                <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
              ) : (
                <LogOut className="w-5 h-5" aria-hidden="true" />
              )}
              Check Out
            </button>
          </form>
        </div>
      </div>

      {/* Today's Log Table (solid surface avoids expensive backdrop blur repaints across rows) */}
      <div className="rounded-2xl border border-border bg-card overflow-hidden shadow-lg">
        <div className="p-5 sm:p-6 border-b border-border flex items-center justify-between">
          <h2 className="text-lg font-bold font-display">
            Today&apos;s Check-ins ({logs.length})
          </h2>
          <span className="text-sm font-mono-metric text-muted-foreground">
            {new Date().toLocaleDateString()}
          </span>
        </div>

        <div className="overflow-x-auto custom-scrollbar">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/50 border-b border-border text-muted-foreground">
              <tr>
                <th className="px-6 py-4 font-medium">Check In</th>
                <th className="px-6 py-4 font-medium">Check Out</th>
                <th className="px-6 py-4 font-medium">Lakzee ID</th>
                <th className="px-6 py-4 font-medium">Member Name</th>
                <th className="px-6 py-4 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading &&
                [...Array(4)].map((_, i) => (
                  <tr key={`skeleton-${i}`} className="border-b border-border/50">
                    <td className="px-6 py-4">
                      <div className="h-4 w-16 bg-muted/60 animate-pulse rounded" />
                    </td>
                    <td className="px-6 py-4">
                      <div className="h-4 w-16 bg-muted/60 animate-pulse rounded" />
                    </td>
                    <td className="px-6 py-4">
                      <div className="h-4 w-24 bg-muted/60 animate-pulse rounded" />
                    </td>
                    <td className="px-6 py-4">
                      <div className="h-4 w-32 bg-muted/60 animate-pulse rounded" />
                    </td>
                    <td className="px-6 py-4">
                      <div className="h-6 w-20 bg-muted/60 animate-pulse rounded-full" />
                    </td>
                  </tr>
                ))}

              {!isLoading && logs.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-6 py-12 text-center text-muted-foreground">
                    No check-ins yet today.
                  </td>
                </tr>
              )}

              {logs.map((log) => (
                <tr key={log.id} className="hover:bg-muted/35 transition-colors">
                  <td className="px-6 py-4 font-mono-metric text-foreground">
                    {new Date(log.checkIn).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </td>
                  <td className="px-6 py-4 font-mono-metric text-muted-foreground">
                    {log.checkOut
                      ? new Date(log.checkOut).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })
                      : "--:--"}
                  </td>
                  <td className="px-6 py-4 font-mono-metric font-semibold text-brand-gold">
                    {log.member?.memberId}
                  </td>
                  <td className="px-6 py-4 font-medium text-foreground">
                    {log.member?.user?.firstName} {log.member?.user?.lastName}
                  </td>
                  <td className="px-6 py-4">
                    <span
                      className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-medium border ${
                        log.checkOut
                          ? "bg-muted/50 text-muted-foreground border-border"
                          : "bg-[#22C55E]/[0.14] text-[#22C55E] border-[#22C55E]/30"
                      }`}
                    >
                      {log.checkOut ? "Checked Out" : "Active"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
