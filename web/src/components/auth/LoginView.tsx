"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import {
  Lock,
  Mail,
  Eye,
  EyeOff,
  Loader2,
  ArrowUpRight,
  ArrowLeft,
  Server,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { loginUser } from "@/lib/api/auth";
import {
  ApiNetworkError,
  clearRuntimeApiUrl,
  getApiUrl,
  getRuntimeApiOverride,
  isLocalhostApiUrl,
  setRuntimeApiUrl,
  testApiConnection,
} from "@/lib/api/config";
import { setSecureRefreshToken } from "@/lib/native/secure-storage";
import { isNativeRuntime, usePlatform } from "@/utils/platform";
import {
  IS_NATIVE_EXPORT_BUILD,
  isNativeAppShell,
  readStoredAuthRole,
  resolvePostLoginDestination,
} from "@/lib/auth-routing";
import { fetchDashboardStats } from "@/lib/api/dashboard";
import { fetchMembers } from "@/lib/api/members";
import { fetchMyProfile, fetchMyAttendance } from "@/lib/api/portal";
import { clearPersistedQueryCache } from "@/lib/query-persistence";
import { useBranchScope } from "@/lib/branch-context";
import { toast } from "sonner";
import {
  motion,
  useMotionValue,
  useSpring,
  useTransform,
  useReducedMotion,
} from "framer-motion";

const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

export function LoginView() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { refreshBranchScope } = useBranchScope();
  const shouldReduceMotion = useReducedMotion();

  useEffect(() => {
    router.prefetch("/admin/dashboard");
    router.prefetch("/admin/members");
    router.prefetch("/member/dashboard");
  }, [router]);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [focusedField, setFocusedField] = useState<"email" | "password" | null>(null);
  const { isNative } = usePlatform();
  const isNativeApp = isNative || IS_NATIVE_EXPORT_BUILD;
  const [activeServerUrl, setActiveServerUrl] = useState("");
  const [serverInput, setServerInput] = useState("");
  const [hasServerOverride, setHasServerOverride] = useState(false);
  const [isServerPanelOpen, setIsServerPanelOpen] = useState(false);
  const [networkErrorDetected, setNetworkErrorDetected] = useState(false);
  const [testingServer, setTestingServer] = useState(false);
  const [serverStatus, setServerStatus] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    const resolved = getApiUrl();
    const override = getRuntimeApiOverride();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setActiveServerUrl(resolved);
    setServerInput(override || (isLocalhostApiUrl(resolved) ? "" : resolved));
    setHasServerOverride(Boolean(override));
    if (isNativeApp && isLocalhostApiUrl(resolved)) {
      setIsServerPanelOpen(true);
    }

    if (isNativeAppShell() && typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("session_expired") !== "1") {
        const storedRole = readStoredAuthRole();
        if (storedRole) {
          router.replace(resolvePostLoginDestination(storedRole, params.get("redirect")));
        }
      }
    }
  }, [isNativeApp, router]);

  const stageRef = useRef<HTMLDivElement>(null);
  const ctaRef = useRef<HTMLButtonElement>(null);

  // Mouse-tracking parallax motion values for the visual stage
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);
  const smoothX = useSpring(pointerX, { stiffness: 90, damping: 24, mass: 0.8 });
  const smoothY = useSpring(pointerY, { stiffness: 90, damping: 24, mass: 0.8 });

  const photoX = useTransform(smoothX, [-0.5, 0.5], [-18, 18]);
  const photoY = useTransform(smoothY, [-0.5, 0.5], [-14, 14]);
  const reticleX = useTransform(smoothX, [-0.5, 0.5], [14, -14]);
  const reticleY = useTransform(smoothY, [-0.5, 0.5], [10, -10]);
  const kineticX = useTransform(smoothX, [-0.5, 0.5], [-26, 26]);

  // Magnetic micro-offset on primary CTA
  const magX = useMotionValue(0);
  const magY = useMotionValue(0);
  const smoothMagX = useSpring(magX, { stiffness: 220, damping: 18 });
  const smoothMagY = useSpring(magY, { stiffness: 220, damping: 18 });

  const handleStageMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (shouldReduceMotion || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    pointerX.set(nx);
    pointerY.set(ny);
  };

  const handleStageMouseLeave = () => {
    pointerX.set(0);
    pointerY.set(0);
  };

  const handleCtaMouseMove = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (shouldReduceMotion || !ctaRef.current || mutation.isPending) return;
    const rect = ctaRef.current.getBoundingClientRect();
    const offsetX = (e.clientX - rect.left - rect.width / 2) * 0.12;
    const offsetY = (e.clientY - rect.top - rect.height / 2) * 0.18;
    magX.set(offsetX);
    magY.set(offsetY);
  };

  const handleCtaMouseLeave = () => {
    magX.set(0);
    magY.set(0);
  };

  const mutation = useMutation({
    mutationFn: loginUser,
    onSuccess: (data) => {
      clearPersistedQueryCache();
      queryClient.clear();
      localStorage.setItem("lakzee_token", data.data.token);
      localStorage.setItem("lakzee_user", JSON.stringify(data.data.user));
      if (isNativeRuntime() && typeof data.data.refreshToken === "string") {
        void setSecureRefreshToken(data.data.refreshToken);
      }
      const nextBranch =
        data.data.user.role === "SUPER_ADMIN"
          ? "all"
          : data.data.user.branchId || "branch-primary-001";
      refreshBranchScope();

      toast.success("Signed in");

      const requestedRedirect =
        typeof window !== "undefined"
          ? new URLSearchParams(window.location.search).get("redirect")
          : null;
      const targetRoute = resolvePostLoginDestination(data.data.user.role, requestedRedirect);

      if (data.data.user.role === "MEMBER") {
        void queryClient.prefetchQuery({ queryKey: ["myProfile"], queryFn: fetchMyProfile });
        void queryClient.prefetchQuery({ queryKey: ["myAttendance"], queryFn: fetchMyAttendance });
      } else if (data.data.user.role !== "TRAINER") {
        void queryClient.prefetchQuery({
          queryKey: ["dashboardStats", nextBranch],
          queryFn: fetchDashboardStats,
        });
      } else {
        void queryClient.prefetchQuery({
          queryKey: ["members", nextBranch],
          queryFn: () => fetchMembers({ sort: "asc", limit: 100 }),
        });
      }

      router.push(targetRoute);
    },
    onError: (error: Error) => {
      if (error instanceof ApiNetworkError) {
        setNetworkErrorDetected(true);
        setIsServerPanelOpen(true);
      }
      toast.error(error.message || "Sign in failed. Check your email and password.");
    },
  });

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    mutation.mutate({ email, password });
  };

  const handleTestAndSaveServer = async () => {
    setTestingServer(true);
    setServerStatus(null);
    const result = await testApiConnection(serverInput);
    setTestingServer(false);

    if (result.ok) {
      const saved = setRuntimeApiUrl(result.normalizedUrl);
      setActiveServerUrl(saved);
      setServerInput(saved);
      setHasServerOverride(true);
      setNetworkErrorDetected(false);
      setServerStatus({ ok: true, message: result.message });
      toast.success("Server URL verified and saved.");
    } else {
      setServerStatus({ ok: false, message: result.message });
    }
  };

  const handleSaveServerWithoutCheck = () => {
    try {
      const saved = setRuntimeApiUrl(serverInput);
      setActiveServerUrl(saved);
      setServerInput(saved);
      setHasServerOverride(true);
      setServerStatus({ ok: true, message: `Saved ${saved}. Ready to sign in.` });
      toast.success("Server URL saved.");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Invalid URL.";
      setServerStatus({ ok: false, message });
    }
  };

  const handleResetServer = () => {
    clearRuntimeApiUrl();
    const resolved = getApiUrl();
    setActiveServerUrl(resolved);
    setServerInput(isLocalhostApiUrl(resolved) ? "" : resolved);
    setHasServerOverride(false);
    setServerStatus(null);
  };

  const isEmailFloating = focusedField === "email" || email.length > 0;
  const isPasswordFloating = focusedField === "password" || password.length > 0;

  const desktopBrandContent = (
    <div className="inline-flex items-center gap-3.5 group">
      <div className="relative w-11 h-11 rounded-full overflow-hidden border border-[#F5F5F7]/20 group-hover:border-[#DBA12C] transition-colors">
        <Image
          src="/logo.jpg"
          alt="Lakzee Fitness Studio"
          fill
          sizes="44px"
          preload
          className="object-cover"
        />
      </div>
      <div>
        <span className="font-display text-lg font-extrabold tracking-tight text-[#F5F5F7] block leading-none">
          LAKZEE
        </span>
        <span className="font-mono-metric text-[10px] tracking-[0.2em] text-[#F5F5F7]/60 uppercase">
          Studio OS
        </span>
      </div>
    </div>
  );

  const mobileBrandContent = (
    <div className="inline-flex items-center gap-3 group">
      <div className="relative w-11 h-11 rounded-full overflow-hidden border border-[#F5F5F7]/15 group-hover:border-[#DBA12C] transition-colors">
        <Image
          src="/logo.jpg"
          alt="Lakzee Fitness Studio"
          fill
          sizes="44px"
          preload
          className="object-cover"
        />
      </div>
      <div className="lg:hidden">
        <span className="font-display text-base font-extrabold tracking-tight text-[#F5F5F7] block">
          LAKZEE
        </span>
        <span className="font-mono-metric text-[10px] text-[#F5F5F7]/55 uppercase tracking-widest">
          Studio Portal
        </span>
      </div>
    </div>
  );

  return (
    <main
      ref={stageRef}
      data-always-dark="true"
      onMouseMove={handleStageMouseMove}
      onMouseLeave={handleStageMouseLeave}
      className="relative min-h-screen w-full overflow-hidden bg-[#0A0A0C] text-[#F5F5F7] grid grid-cols-1 lg:grid-cols-12"
    >
      {/* Background Immersive Gym Stage (Full-bleed on mobile behind card, 7 cols asymmetric visual left on desktop) */}
      <div className="absolute inset-0 lg:relative lg:col-span-7 overflow-hidden">
        {/* Parallax Gym Photograph Layer */}
        <motion.div
          style={shouldReduceMotion ? undefined : { x: photoX, y: photoY }}
          className="absolute inset-[-32px] will-change-transform"
        >
          <Image
            src="/gym-hero.webp"
            alt="Lakzee Fitness Obsidian strength floor and calibrated barbell rack"
            fill
            preload
            sizes="(max-width: 1024px) 100vw, 62vw"
            className="object-cover object-center scale-105 opacity-60 lg:opacity-85 contrast-110"
          />
        </motion.div>

        {/* Moody Obsidian Gradients so Typography Pops */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#0A0A0C] via-[#0A0A0C]/45 to-[#0A0A0C]/70"
        />
        <div
          aria-hidden="true"
          className="hidden lg:block absolute inset-0 bg-gradient-to-r from-[#0A0A0C]/65 via-transparent to-[#0A0A0C]"
        />

        {/* Subtle Architectural Grid & Geometric Parallax Reticle */}
        <motion.div
          aria-hidden="true"
          style={shouldReduceMotion ? undefined : { x: reticleX, y: reticleY }}
          className="pointer-events-none hidden lg:block absolute inset-8 border border-[#F5F5F7]/[0.06] rounded-2xl"
        >
          <span className="absolute -top-px -left-px w-5 h-[2px] bg-[#DBA12C]" />
          <span className="absolute -top-px -left-px h-5 w-[2px] bg-[#DBA12C]" />
          <span className="absolute -bottom-px -right-px w-5 h-[2px] bg-[#F5F5F7]/30" />
          <span className="absolute -bottom-px -right-px h-5 w-[2px] bg-[#F5F5F7]/30" />
        </motion.div>

        {/* Kinetic Background Watermark Wordmark */}
        <motion.div
          aria-hidden="true"
          style={shouldReduceMotion ? undefined : { x: kineticX }}
          animate={
            shouldReduceMotion
              ? { opacity: 0.04 }
              : { opacity: [0.03, 0.055, 0.03] }
          }
          transition={{ duration: 7, repeat: Infinity, ease: "easeInOut" }}
          className="pointer-events-none hidden lg:flex absolute inset-x-0 top-[26%] select-none overflow-hidden justify-center opacity-[0.04]"
        >
          <span className="font-display text-[clamp(4.75rem,8.5vw,9.25rem)] font-extrabold uppercase tracking-[0.02em] leading-none text-[#F5F5F7] whitespace-nowrap">
            LAKZEE
          </span>
        </motion.div>

        {/* Left Stage Editorial Choreography (Desktop & Wide Screens) */}
        <div className="relative z-10 hidden lg:flex flex-col justify-between h-full p-12 xl:p-16">
          {/* Top Brand Lockup */}
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: EASE_OUT_EXPO }}
            className="flex items-center justify-between"
          >
            {isNativeApp ? (
              desktopBrandContent
            ) : (
              <Link href="/" className="focus-gold rounded-full pr-2">
                {desktopBrandContent}
              </Link>
            )}

            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full apple-glass">
              <span className="w-1.5 h-1.5 rounded-full bg-[#DBA12C]" aria-hidden="true" />
              <span className="font-mono-metric text-[11px] text-[#F5F5F7]/80 tracking-wider uppercase">
                Obsidian Floor 01
              </span>
            </div>
          </motion.div>

          {/* Bottom Staggered Clip-Path Editorial Statement */}
          <div className="max-w-xl space-y-6">
            <motion.div
              initial={shouldReduceMotion ? false : { scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ duration: 0.6, delay: 0.1, ease: EASE_OUT_EXPO }}
              className="origin-left w-12 h-[2px] bg-[#DBA12C]"
            />

            <div className="overflow-hidden">
              <motion.h2
                initial={
                  shouldReduceMotion
                    ? false
                    : { y: "100%", clipPath: "inset(0 0 100% 0)" }
                }
                animate={{ y: "0%", clipPath: "inset(0 0 0% 0)" }}
                transition={{ duration: 0.75, delay: 0.15, ease: EASE_OUT_EXPO }}
                className="font-display text-5xl xl:text-6xl font-extrabold uppercase tracking-[-0.03em] leading-[0.95] text-[#F5F5F7]"
              >
                Built for
                <br />
                measured strength.
              </motion.h2>
            </div>

            <motion.p
              initial={shouldReduceMotion ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.28, ease: EASE_OUT_EXPO }}
              className="text-base text-[#F5F5F7]/72 leading-relaxed max-w-[46ch]"
            >
              Unified access for Lakzee coaching staff and members: attendance passes, programming, and studio metrics in one precision interface.
            </motion.p>

            {/* Monospace Architectural Spec Footer */}
            <motion.div
              initial={shouldReduceMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.38, ease: EASE_OUT_EXPO }}
              className="pt-4 border-t border-[#F5F5F7]/10 grid grid-cols-3 gap-6"
            >
              <div>
                <p className="font-mono-metric text-xs text-[#F2C14E] font-bold">10,000+ SQ FT</p>
                <p className="text-xs text-[#F5F5F7]/55 mt-0.5">Training Floor</p>
              </div>
              <div>
                <p className="font-mono-metric text-xs text-[#F5F5F7] font-bold">05:30 - 22:00</p>
                <p className="text-xs text-[#F5F5F7]/55 mt-0.5">Mon - Sat Access</p>
              </div>
              <div>
                <p className="font-mono-metric text-xs text-[#F5F5F7] font-bold">QR + TELEMETRY</p>
                <p className="text-xs text-[#F5F5F7]/55 mt-0.5">Live Attendance</p>
              </div>
            </motion.div>
          </div>
        </div>
      </div>

      {/* Right Column: Floating Glassmorphic Auth Card */}
      <div className="relative z-20 lg:col-span-5 flex flex-col justify-center items-center px-4 py-8 sm:px-8 lg:px-10 xl:px-14 bg-transparent lg:bg-[#0A0A0C]/60 safe-top safe-bottom [--safe-min-top:2rem] [--safe-min-bottom:2rem] lg:[--safe-min-top:0px] lg:[--safe-min-bottom:0px]">
        {/* Subtle Golden Radial Ambient Glow on Auth Edge */}
        <div
          aria-hidden="true"
          className="pointer-events-none hidden lg:block absolute top-1/3 left-0 -translate-x-1/2 w-64 h-64 rounded-full bg-[#DBA12C]/[0.10] blur-[110px]"
        />

        <motion.div
          initial={shouldReduceMotion ? false : { opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65, delay: 0.12, ease: EASE_OUT_EXPO }}
          className="relative w-full max-w-[430px] rounded-3xl p-7 sm:p-9 apple-glass-elevated shadow-[0_24px_80px_rgba(0,0,0,0.65)]"
        >
          {/* Architectural top Golden Yellow edge bar */}
          <span
            aria-hidden="true"
            className="absolute top-0 left-8 right-8 h-[1px] bg-gradient-to-r from-transparent via-[#F2C14E]/80 to-transparent"
          />

          {/* Compact Brand Header */}
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.2, ease: EASE_OUT_EXPO }}
            className="flex items-center justify-between mb-8"
          >
            {isNativeApp ? (
              mobileBrandContent
            ) : (
              <Link href="/" className="focus-gold rounded-full pr-1">
                {mobileBrandContent}
              </Link>
            )}

            <span className="font-mono-metric text-[11px] uppercase tracking-[0.16em] text-[#F2C14E] px-2.5 py-1 rounded-full bg-[#DBA12C]/15 border border-[#DBA12C]/30">
              Portal Access
            </span>
          </motion.div>

          {/* Clip-Path Revealed Card Heading */}
          <div className="space-y-2 mb-8">
            <div className="overflow-hidden">
              <motion.h1
                initial={
                  shouldReduceMotion
                    ? false
                    : { y: "100%", clipPath: "inset(0 0 100% 0)" }
                }
                animate={{ y: "0%", clipPath: "inset(0 0 0% 0)" }}
                transition={{ duration: 0.65, delay: 0.24, ease: EASE_OUT_EXPO }}
                className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-[#F5F5F7]"
              >
                Sign in
              </motion.h1>
            </div>
            <motion.p
              initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.32, ease: EASE_OUT_EXPO }}
              className="text-sm text-[#F5F5F7]/65"
            >
              Sign in with your Admin, Staff, or Member credentials to continue.
            </motion.p>
          </div>

          {/* Auth Form */}
          <form onSubmit={handleLogin} className="space-y-5">
            {/* Floating Label Email Field */}
            <motion.div
              initial={shouldReduceMotion ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.38, ease: EASE_OUT_EXPO }}
              className="relative"
            >
              <div
                className={`relative flex items-center rounded-xl bg-[#0A0A0C]/65 border transition-surface ${
                  focusedField === "email"
                    ? "border-[#DBA12C] shadow-[0_0_0_3px_rgba(219,161,44,0.2)]"
                    : "border-[#F5F5F7]/14 hover:border-[#F5F5F7]/28"
                }`}
              >
                <Mail
                  className={`ml-4 h-4 w-4 shrink-0 transition-colors ${
                    focusedField === "email" ? "text-[#F2C14E]" : "text-[#F5F5F7]/45"
                  }`}
                  aria-hidden="true"
                />
                <div className="relative flex-1 h-14">
                  <label
                    htmlFor="login-email"
                    className={`pointer-events-none absolute left-3 transition-surface font-medium ${
                      isEmailFloating
                        ? "top-2 text-[11px] tracking-wide"
                        : "top-1/2 -translate-y-1/2 text-sm"
                    } ${
                      focusedField === "email"
                        ? "text-[#F2C14E]"
                        : "text-[#F5F5F7]/60"
                    }`}
                  >
                    Email address
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    inputMode="email"
                    enterKeyHint="next"
                    value={email}
                    onFocus={() => setFocusedField("email")}
                    onBlur={() => setFocusedField(null)}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full h-full bg-transparent pt-5 pb-1.5 pl-3 pr-4 text-sm text-[#F5F5F7] focus:outline-none"
                    autoComplete="email"
                    required
                  />
                </div>
              </div>
            </motion.div>

            {/* Floating Label Password Field */}
            <motion.div
              initial={shouldReduceMotion ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.44, ease: EASE_OUT_EXPO }}
              className="space-y-2"
            >
              <div
                className={`relative flex items-center rounded-xl bg-[#0A0A0C]/65 border transition-surface ${
                  focusedField === "password"
                    ? "border-[#DBA12C] shadow-[0_0_0_3px_rgba(219,161,44,0.2)]"
                    : "border-[#F5F5F7]/14 hover:border-[#F5F5F7]/28"
                }`}
              >
                <Lock
                  className={`ml-4 h-4 w-4 shrink-0 transition-colors ${
                    focusedField === "password" ? "text-[#F2C14E]" : "text-[#F5F5F7]/45"
                  }`}
                  aria-hidden="true"
                />
                <div className="relative flex-1 h-14">
                  <label
                    htmlFor="login-password"
                    className={`pointer-events-none absolute left-3 transition-surface font-medium ${
                      isPasswordFloating
                        ? "top-2 text-[11px] tracking-wide"
                        : "top-1/2 -translate-y-1/2 text-sm"
                    } ${
                      focusedField === "password"
                        ? "text-[#F2C14E]"
                        : "text-[#F5F5F7]/60"
                    }`}
                  >
                    Password
                  </label>
                  <input
                    id="login-password"
                    type={showPassword ? "text" : "password"}
                    enterKeyHint="go"
                    value={password}
                    onFocus={() => setFocusedField("password")}
                    onBlur={() => setFocusedField(null)}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full h-full bg-transparent pt-5 pb-1.5 pl-3 pr-2 text-sm text-[#F5F5F7] focus:outline-none"
                    autoComplete="current-password"
                    required
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="mr-1.5 touch-target rounded-lg text-[#F5F5F7]/55 hover:text-[#F5F5F7] transition-colors focus-gold"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>

              <div className="flex justify-end">
                <Link
                  href="/forgot-password"
                  className="min-h-[44px] inline-flex items-center px-2 text-xs font-medium text-[#F5F5F7]/70 hover:text-[#F2C14E] transition-colors focus-gold rounded-lg"
                >
                  Forgot password?
                </Link>
              </div>
            </motion.div>

            {/* Magnetic + Smooth Fill Golden Yellow Submit CTA */}
            <motion.div
              initial={shouldReduceMotion ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.5, ease: EASE_OUT_EXPO }}
              className="pt-1"
            >
              <motion.button
                ref={ctaRef}
                type="submit"
                disabled={mutation.isPending}
                onMouseMove={handleCtaMouseMove}
                onMouseLeave={handleCtaMouseLeave}
                style={shouldReduceMotion ? undefined : { x: smoothMagX, y: smoothMagY }}
                whileTap={shouldReduceMotion ? undefined : { scale: 0.985 }}
                className="group relative overflow-hidden h-14 w-full rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] font-bold text-sm tracking-wide transition-surface hover:shadow-[0_0_32px_rgba(219,161,44,0.4)] focus-gold touch-target disabled:opacity-70"
              >
                {/* Smooth Chalk White wipe fill overlay on pointer-hover devices only */}
                <span
                  aria-hidden="true"
                  className="absolute inset-0 bg-[#F5F5F7] translate-y-full [@media(hover:hover)]:group-hover:translate-y-0 transition-transform duration-300 ease-out"
                />
                {/* Loading pulse shimmer bar */}
                {mutation.isPending && (
                  <motion.span
                    aria-hidden="true"
                    initial={{ x: "-100%" }}
                    animate={{ x: "100%" }}
                    transition={{ duration: 1.1, repeat: Infinity, ease: "linear" }}
                    className="absolute inset-y-0 w-1/3 bg-[#0A0A0C]/15 skew-x-[-20deg]"
                  />
                )}
                <span className="relative z-10 flex items-center justify-center gap-2 font-display font-extrabold uppercase tracking-wider text-sm">
                  {mutation.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      Authenticating
                    </>
                  ) : (
                    <>
                      Enter Studio
                      <ArrowUpRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" />
                    </>
                  )}
                </span>
              </motion.button>
            </motion.div>
          </form>

          {/* Native / Connection Fallback Server Settings */}
          {(isNativeApp || hasServerOverride || networkErrorDetected || isServerPanelOpen) && (
            <div className="mt-6 rounded-2xl border border-[#F5F5F7]/14 bg-[#0A0A0C]/65 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-medium text-[#F5F5F7]/85 min-w-0">
                  <Server className="w-4 h-4 text-[#DBA12C] shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {isLocalhostApiUrl(activeServerUrl) && isNativeApp
                      ? "Server: Configure URL"
                      : `API · ${activeServerUrl.replace(/^https?:\/\//, "").replace(/\/api$/, "")}`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setIsServerPanelOpen((prev) => !prev)}
                  className="min-h-[44px] inline-flex items-center font-mono-metric text-[11px] uppercase tracking-wider text-[#F2C14E] hover:underline focus-gold rounded-lg px-2.5 shrink-0"
                >
                  {isServerPanelOpen ? "Hide" : "Configure"}
                </button>
              </div>

              {isServerPanelOpen && (
                <div className="space-y-3 pt-3 border-t border-[#F5F5F7]/10">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-sm font-bold text-[#F5F5F7]">
                      API Endpoint
                    </span>
                    <span
                      className={`font-mono-metric text-[10px] uppercase tracking-widest px-2 py-0.5 rounded-full border ${
                        hasServerOverride || !isLocalhostApiUrl(activeServerUrl)
                          ? "text-[#F2C14E] border-[#DBA12C]/35 bg-[#DBA12C]/12"
                          : "text-[#F5F5F7]/60 border-[#F5F5F7]/15 bg-white/5"
                      }`}
                    >
                      {hasServerOverride || !isLocalhostApiUrl(activeServerUrl) ? "Configured" : "Default"}
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="native-api-url"
                      className="block font-mono-metric text-[10px] uppercase tracking-wider text-[#F5F5F7]/60"
                    >
                      Base URL (e.g. <code className="text-[#F2C14E]">https://api.example.com/api</code>)
                    </label>
                    <input
                      id="native-api-url"
                      type="url"
                      inputMode="url"
                      enterKeyHint="done"
                      value={serverInput}
                      onChange={(e) => setServerInput(e.target.value)}
                      placeholder="https://lakzee-backend.onrender.com/api"
                      className="h-11 w-full rounded-xl border border-[#F5F5F7]/16 bg-[#0A0A0C]/85 px-3 text-xs font-mono-metric text-[#F5F5F7] placeholder:text-[#F5F5F7]/35 focus-gold outline-none transition-surface"
                    />
                  </div>

                  {serverStatus && (
                    <div
                      className={`flex items-start gap-2 rounded-lg px-2.5 py-2 text-[11px] ${
                        serverStatus.ok
                          ? "bg-[#22C55E]/15 text-[#22C55E] border border-[#22C55E]/30"
                          : "bg-[#EF4444]/15 text-[#EF4444] border border-[#EF4444]/30"
                      }`}
                    >
                      {serverStatus.ok ? (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                      ) : (
                        <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                      )}
                      <span>{serverStatus.message}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={testingServer || !serverInput.trim()}
                      onClick={handleTestAndSaveServer}
                      className="touch-target px-3.5 rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] active:scale-[0.98] text-[#0A0A0C] font-bold text-xs transition-surface disabled:opacity-50 focus-gold"
                    >
                      {testingServer ? "Connecting..." : "Test & Connect"}
                    </button>
                    <button
                      type="button"
                      disabled={testingServer || !serverInput.trim()}
                      onClick={handleSaveServerWithoutCheck}
                      className="touch-target px-3 rounded-xl border border-[#F5F5F7]/16 text-[#F5F5F7]/90 hover:text-[#F5F5F7] active:scale-[0.98] text-xs font-semibold transition-surface disabled:opacity-50 focus-gold"
                    >
                      Save URL
                    </button>
                  </div>
                  {hasServerOverride && (
                    <button
                      type="button"
                      onClick={handleResetServer}
                      className="w-full touch-target text-[11px] font-mono-metric text-[#F5F5F7]/60 hover:text-[#F5F5F7] underline focus-gold rounded-lg"
                    >
                      Reset to bundled URL
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Footer Navigation */}
          <motion.div
            initial={shouldReduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.5, delay: 0.58 }}
            className="mt-7 pt-5 border-t border-[#F5F5F7]/10 flex items-center justify-between text-xs"
          >
            {isNativeApp ? (
              <span className="text-[#F5F5F7]/60">
                Role-based Admin &amp; Member portal access
              </span>
            ) : (
              <Link
                href="/"
                className="min-h-[44px] inline-flex items-center gap-1.5 px-2 text-[#F5F5F7]/70 hover:text-[#F5F5F7] transition-colors focus-gold rounded-lg"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Back to studio home
              </Link>
            )}
            <span className="font-mono-metric text-[#F5F5F7]/40 text-[11px]">
              v2.0
            </span>
          </motion.div>
        </motion.div>
      </div>
    </main>
  );
}
