/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Download,
  ExternalLink,
  Loader2,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  ArrowLeft,
  Calendar,
  MessageCircle,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";
import { getAuthToken } from "@/lib/api/config";
import { fetchPlans } from "@/lib/api/plans";
import { fetchMyProfile, fetchMySubscriptions } from "@/lib/api/portal";
import {
  buildStudioSupportWhatsAppUrl,
  createPublicRenewalOrder,
  createPublicRenewalUpiIntent,
  createRazorpayOrder,
  createUpiIntent,
  downloadPaymentReceipt,
  downloadPublicRenewalReceipt,
  fetchBranchUpiConfig,
  fetchPublicRenewalContext,
  submitPublicRenewalUpiPayment,
  submitUpiPayment,
  verifyPublicRenewalPayment,
  verifyRazorpayPayment,
} from "@/lib/api/payments";
import { openRazorpayCheckout } from "@/lib/razorpay-checkout";
import { isExpiringWithinDays } from "@/lib/semantic-colors";
import { usePlatform } from "@/utils/platform";
import { IS_NATIVE_EXPORT_BUILD } from "@/lib/auth-routing";
import { openExternalUrl } from "@/lib/native/bridge";
import type {
  PaymentTransactionRecord,
  PublicRenewalContext,
  UpiAccountSlot,
  UpiIntentResponse,
} from "@/lib/api/types";

function RenewCheckoutContent() {
  const searchParams = useSearchParams();
  const { isNative } = usePlatform();
  const isNativeApp = isNative || IS_NATIVE_EXPORT_BUILD;
  const token = searchParams.get("token")?.trim() || "";
  const preselectedPlanParam = searchParams.get("planId")?.trim() || "";

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [razorpayError, setRazorpayError] = useState("");
  const [context, setContext] = useState<PublicRenewalContext | null>(null);
  const [needsLogin, setNeedsLogin] = useState(false);

  const [selectedPlanId, setSelectedPlanId] = useState<string>("");
  const [renderNowMs] = useState<number>(() => Date.now());
  const [activeSlot, setActiveSlot] = useState<UpiAccountSlot>("PRIMARY");
  const [qrViewMode, setQrViewMode] = useState<"IMAGE" | "DYNAMIC">("IMAGE");
  const [upiIntent, setUpiIntent] = useState<UpiIntentResponse | null>(null);
  const [loadingUpiIntent, setLoadingUpiIntent] = useState(false);
  const [utrNumber, setUtrNumber] = useState("");
  const [submittingUtr, setSubmittingUtr] = useState(false);
  const [submittedUpiResult, setSubmittedUpiResult] = useState<{
    payment: PaymentTransactionRecord;
    utrNumber: string;
    upiAccountUsed: UpiAccountSlot;
  } | null>(null);

  const [processingPayment, setProcessingPayment] = useState(false);
  const [capturedResult, setCapturedResult] = useState<{
    payment: PaymentTransactionRecord;
    invoiceNumber?: string;
    newExpiryDate?: string | null;
  } | null>(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  useEffect(() => {
    let active = true;

    async function load() {
      setLoading(true);
      setErrorMsg("");
      setNeedsLogin(false);

      try {
        if (token) {
          const res = await fetchPublicRenewalContext(token);
          if (!active) return;
          const ctx = res.data;
          setContext(ctx);
          setSelectedPlanId(preselectedPlanParam || ctx.selectedPlanId || ctx.plans[0]?.id || "");
        } else {
          const authToken = getAuthToken();
          if (!authToken) {
            if (!active) return;
            setNeedsLogin(true);
            setLoading(false);
            return;
          }

          const [profileRes, subsRes, plansRes, upiCfgRes] = await Promise.all([
            fetchMyProfile(),
            fetchMySubscriptions(),
            fetchPlans(),
            fetchBranchUpiConfig().catch(() => null),
          ]);
          if (!active) return;

          const profile = profileRes.data;
          const subs = Array.isArray(subsRes.data) ? subsRes.data : [];
          const plansList = Array.isArray(plansRes.data) ? plansRes.data : [];
          const latest = subs[0] || null;

          const preselectedIsActive = preselectedPlanParam
            ? plansList.some((p: any) => p.id === preselectedPlanParam)
            : false;
          const latestIsActive = latest?.planId
            ? plansList.some((p: any) => p.id === latest.planId)
            : false;

          const normalizedCtx: PublicRenewalContext = {
            member: {
              id: profile.id,
              memberId: profile.memberId,
              name: `${profile.user?.firstName || ""} ${profile.user?.lastName || ""}`.trim() || "Member",
              branchId: profile.branchId || "branch-primary-001",
              branchName: profile.branch?.name || "Lakzee Fitness Studio",
            },
            currentSubscription: latest
              ? {
                  planId: latest.planId,
                  planName: latest.plan?.name || "Membership Plan",
                  endDate: latest.endDate,
                  isActive: latest.status === "ACTIVE" && new Date(latest.endDate).getTime() > Date.now(),
                }
              : null,
            selectedPlanId:
              (preselectedIsActive ? preselectedPlanParam : null) ||
              (latestIsActive ? latest?.planId : null) ||
              plansList[0]?.id ||
              null,
            paymentConfig: upiCfgRes?.data,
            plans: plansList.map((p: any) => ({
              id: p.id,
              name: p.name,
              description: p.description,
              price: Number(p.price),
              priceInPaise: p.priceInPaise ?? Math.round(Number(p.price) * 100),
              durationDays: Number(p.durationDays),
              gstPercentage: Number(p.taxPercent ?? p.gstPercentage ?? 18),
            })),
          };

          setContext(normalizedCtx);
          setSelectedPlanId(
            normalizedCtx.selectedPlanId || normalizedCtx.plans[0]?.id || ""
          );
        }
      } catch (err: any) {
        if (!active) return;
        setErrorMsg(err?.message || "Unable to load membership renewal details.");
      } finally {
        if (active) setLoading(false);
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [token, preselectedPlanParam]);

  const selectedPlan = useMemo(
    () => context?.plans.find((p) => p.id === selectedPlanId) || null,
    [context, selectedPlanId]
  );

  const paymentMode = context?.paymentConfig?.mode ?? "UPI_DIRECT";
  const showDirectUpi = paymentMode === "UPI_DIRECT" || paymentMode === "BOTH";
  const showRazorpay = paymentMode === "RAZORPAY" || paymentMode === "BOTH";

  useEffect(() => {
    let active = true;
    if (!context || !selectedPlan || !showDirectUpi) {
      return;
    }

    async function loadIntent() {
      setLoadingUpiIntent(true);
      try {
        const res = token
          ? await createPublicRenewalUpiIntent(token, {
              planId: selectedPlan!.id,
              accountSlot: activeSlot,
            })
          : await createUpiIntent({
              memberId: context!.member.id,
              planId: selectedPlan!.id,
              accountSlot: activeSlot,
            });
        if (!active) return;
        setUpiIntent(res.data);
      } catch {
        if (!active) return;
        setUpiIntent(null);
      } finally {
        if (active) setLoadingUpiIntent(false);
      }
    }

    void loadIntent();
    return () => {
      active = false;
    };
  }, [context, selectedPlan, showDirectUpi, token, activeSlot]);

  const activeAccount = useMemo(() => {
    const fallbackPrimary = context?.paymentConfig?.primary ?? null;
    const fallbackSecondary = context?.paymentConfig?.secondary ?? null;
    const fromIntent =
      activeSlot === "SECONDARY"
        ? upiIntent?.secondary ?? upiIntent?.primary
        : upiIntent?.primary ?? upiIntent?.secondary;
    if (fromIntent) return fromIntent;

    const cfgAcct =
      activeSlot === "SECONDARY"
        ? fallbackSecondary ?? fallbackPrimary
        : fallbackPrimary ?? fallbackSecondary;
    if (!cfgAcct || !selectedPlan) return null;

    const cleanPayee = (cfgAcct.payeeName || "Lakzee Fitness").trim().slice(0, 50);
    const cleanNote = `Lakzee #${context?.member.memberId || ""} ${selectedPlan.name}`.trim().slice(0, 50);
    const cleanRef = `LKZ${(context?.member.memberId || "MEM").replace(/[^A-Za-z0-9]/g, "")}`.slice(0, 20);

    const query = [
      `pa=${encodeURIComponent(cfgAcct.upiId)}`,
      `pn=${encodeURIComponent(cleanPayee)}`,
      `mc=0000`,
      `mode=02`,
      `purpose=00`,
      `tr=${encodeURIComponent(cleanRef)}`,
      `am=${encodeURIComponent(Number(selectedPlan.price).toFixed(2))}`,
      `cu=INR`,
      `tn=${encodeURIComponent(cleanNote)}`,
    ].join("&");

    return {
      ...cfgAcct,
      upiUri: `upi://pay?${query}`,
    };
  }, [activeSlot, upiIntent, context, selectedPlan]);

  const hasSecondaryAccount = Boolean(upiIntent?.secondary || context?.paymentConfig?.secondary);

  const upiQueryString = useMemo(() => {
    if (!activeAccount?.upiUri) return "";
    return activeAccount.upiUri.replace(/^upi:\/\/pay\?/, "");
  }, [activeAccount]);

  const previewNewExpiry = useMemo(() => {
    if (!selectedPlan) return null;
    const now = renderNowMs;
    const currentEnd = context?.currentSubscription?.endDate
      ? new Date(context.currentSubscription.endDate).getTime()
      : 0;
    const baseMs = context?.currentSubscription?.isActive && currentEnd > now ? currentEnd : now;
    return new Date(baseMs + selectedPlan.durationDays * 86_400_000);
  }, [context, selectedPlan, renderNowMs]);

  const handleCopyUpiId = async () => {
    if (!activeAccount?.upiId) return;
    try {
      await navigator.clipboard.writeText(activeAccount.upiId);
      toast.success(`UPI ID copied: ${activeAccount.upiId}`);
    } catch {
      toast.info(`Pay to UPI ID: ${activeAccount.upiId}`);
    }
  };

  const handleSubmitUtr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!context || !selectedPlan) return;

    const cleanUtr = utrNumber.trim().replace(/\s+/g, "").toUpperCase();
    if (cleanUtr.length < 8) {
      setErrorMsg("Enter a valid 8–30 character UPI Ref / 12-digit UTR number from your payment app.");
      return;
    }

    setSubmittingUtr(true);
    setErrorMsg("");

    try {
      const accountUsed: UpiAccountSlot = activeAccount?.slot || activeSlot;
      const res = token
        ? await submitPublicRenewalUpiPayment(token, {
            planId: selectedPlan.id,
            utrNumber: cleanUtr,
            upiAccountUsed: accountUsed,
          })
        : await submitUpiPayment({
            memberId: context.member.id,
            planId: selectedPlan.id,
            utrNumber: cleanUtr,
            upiAccountUsed: accountUsed,
          });

      setSubmittedUpiResult({
        payment: res.data.payment,
        utrNumber: cleanUtr,
        upiAccountUsed: accountUsed,
      });
      toast.success("UTR submitted! Admin will verify and activate your membership.");
    } catch (err: any) {
      const msg = err?.message || "Failed to submit UPI reference number.";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSubmittingUtr(false);
    }
  };

  const handlePayNowRazorpay = async () => {
    if (!context || !selectedPlan) {
      toast.error("Please select a membership plan to continue.");
      return;
    }
    if (Number(selectedPlan.price) < 1) {
      const msg = "Minimum payable amount for Razorpay checkout is ₹1.00.";
      setRazorpayError(msg);
      toast.error(msg);
      return;
    }

    setProcessingPayment(true);
    setRazorpayError("");

    try {
      const orderRes = token
        ? await createPublicRenewalOrder(token, selectedPlan.id)
        : await createRazorpayOrder({ memberId: context.member.id, planId: selectedPlan.id });

      const order = orderRes.data;
      if (!order.keyId) {
        const msg = "Razorpay API key is not configured on the backend server yet.";
        setRazorpayError(msg);
        toast.error(msg);
        setProcessingPayment(false);
        return;
      }

      await openRazorpayCheckout({
        keyId: order.keyId,
        orderId: order.orderId,
        amountInPaise: order.amountInPaise,
        currency: order.currency,
        name: "Lakzee Fitness Studio",
        description: `${order.plan.name} (${order.plan.durationDays} Days)`,
        prefill: {
          name: order.member.name,
          email: order.member.email,
          contact: order.member.phone,
        },
        notes: {
          memberCode: order.member.memberId,
          branchId: order.member.branchId,
        },
        onSuccess: async (rzpResponse) => {
          try {
            const verifyRes = token
              ? await verifyPublicRenewalPayment(token, {
                  razorpay_order_id: rzpResponse.razorpay_order_id,
                  razorpay_payment_id: rzpResponse.razorpay_payment_id,
                  razorpay_signature: rzpResponse.razorpay_signature,
                  method: "upi",
                })
              : await verifyRazorpayPayment({
                  razorpay_order_id: rzpResponse.razorpay_order_id,
                  razorpay_payment_id: rzpResponse.razorpay_payment_id,
                  razorpay_signature: rzpResponse.razorpay_signature,
                  method: "upi",
                });

            const confirmedPayment = verifyRes.data.payment;
            setCapturedResult({
              payment: confirmedPayment,
              invoiceNumber: confirmedPayment.invoiceNumber || verifyRes.data.invoice?.invoiceNumber,
              newExpiryDate: confirmedPayment.newExpiryDate || verifyRes.data.subscription?.endDate,
            });
            toast.success("Payment confirmed! Membership validity extended.");
          } catch (verifyErr: any) {
            const msg = verifyErr?.message || "Payment verification failed.";
            setRazorpayError(msg);
            toast.error(msg);
          } finally {
            setProcessingPayment(false);
          }
        },
        onFailure: (failureMsg) => {
          setRazorpayError(failureMsg);
          toast.error(failureMsg);
          setProcessingPayment(false);
        },
        onDismiss: () => {
          setProcessingPayment(false);
        },
      });
    } catch (err: any) {
      const msg = err?.message || "Could not create Razorpay payment order.";
      setRazorpayError(msg);
      toast.error(msg);
      setProcessingPayment(false);
    }
  };

  const handleDownloadReceipt = async () => {
    if (!capturedResult?.payment?.id) return;
    setDownloadingPdf(true);
    try {
      const filename = `Receipt-${capturedResult.invoiceNumber || capturedResult.payment.id}.pdf`;
      if (token) {
        await downloadPublicRenewalReceipt(token, capturedResult.payment.id, filename);
      } else {
        await downloadPaymentReceipt(capturedResult.payment.id, filename);
      }
      toast.success("Receipt PDF downloaded.");
    } catch (err: any) {
      toast.error(err?.message || "Failed to download PDF receipt.");
    } finally {
      setDownloadingPdf(false);
    }
  };

  if (loading) {
    return (
      <div data-always-dark="true" className="dark min-h-screen bg-transparent text-[#F5F5F7] flex items-center justify-center p-6">
        <Loader2 className="w-8 h-8 animate-spin text-[#DBA12C]" aria-hidden="true" />
      </div>
    );
  }

  if (needsLogin) {
    return (
      <div data-always-dark="true" className="dark min-h-screen bg-transparent text-[#F5F5F7] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-3xl apple-glass p-8 text-center space-y-5">
          <div className="w-12 h-12 rounded-2xl bg-[#DBA12C]/15 border border-[#DBA12C]/35 text-[#F2C14E] flex items-center justify-center mx-auto">
            <ShieldCheck className="w-6 h-6" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-bold text-[#F5F5F7]">Sign In to Renew</h1>
          <p className="text-sm text-[#F5F5F7]/70">
            Log in with your member credentials or open the signed renewal link sent to your WhatsApp or email.
          </p>
          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <Link
              href="/login?redirect=/renew"
              className="flex-1 touch-target justify-center rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] font-bold text-sm px-5 py-3 transition-surface focus-gold gold-glow-sm"
            >
              Sign In &amp; Continue
            </Link>
            {!isNativeApp && (
              <Link
                href="/"
                className="touch-target justify-center rounded-xl border border-[#F5F5F7]/20 text-[#F5F5F7] text-sm px-5 py-3 hover:bg-[#F5F5F7]/5 transition-colors focus-gold"
              >
                Home
              </Link>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (!context) {
    return (
      <div data-always-dark="true" className="dark min-h-screen bg-transparent text-[#F5F5F7] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-3xl apple-glass p-8 text-center space-y-4">
          <h1 className="text-2xl font-bold text-[#F5F5F7]">Renewal Link Unavailable</h1>
          <p className="text-sm text-[#F5F5F7]/75">{errorMsg || "This renewal link has expired or is invalid."}</p>
          <Link
            href="/login"
            className="inline-flex touch-target items-center justify-center rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] font-bold text-sm px-6 py-3 focus-gold gold-glow-sm"
          >
            Sign In to Member Portal
          </Link>
        </div>
      </div>
    );
  }

  const showingStaticQrImage =
    qrViewMode === "IMAGE" && Boolean(activeAccount?.qrImageUrl);

  return (
    <div data-always-dark="true" className="dark relative min-h-screen bg-transparent text-[#F5F5F7] py-10 px-4 sm:px-6 overflow-x-hidden">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -top-24 right-1/4 h-96 w-96 rounded-full bg-[#DBA12C]/12 blur-[120px]"
      />
      <div className="relative z-10 max-w-5xl mx-auto space-y-8">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#F5F5F7]/12 pb-5">
          <div>
            <p className="font-mono-metric text-[11px] uppercase tracking-[0.2em] text-[#F2C14E]">
              LAKZEE FITNESS STUDIO · {context.member.branchName}
            </p>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight mt-1 text-[#F5F5F7]">
              Online Membership Renewal
            </h1>
          </div>
          {!token && (
            <Link
              href="/member/subscriptions"
              className="touch-target inline-flex items-center gap-2 rounded-xl border border-[#F5F5F7]/15 px-4 py-2 text-sm text-[#F5F5F7]/85 hover:border-[#DBA12C]/50 hover:text-[#F2C14E] transition-colors focus-gold"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              Back to Subscriptions
            </Link>
          )}
        </div>

        {/* Pending Verification Confirmation Card (Direct UPI QR UTR Submitted) */}
        {submittedUpiResult ? (
          <div className="rounded-3xl apple-glass border-[#DBA12C]/45 p-6 sm:p-8 space-y-6">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-[#FACC15]/[0.14] border border-[#FACC15]/30 text-[#FACC15] flex items-center justify-center shrink-0">
                <Clock className="w-6 h-6" aria-hidden="true" />
              </div>
              <div>
                <span className="inline-block px-3 py-1 rounded-full bg-[#FACC15]/[0.14] border border-[#FACC15]/30 text-[#FACC15] font-mono-metric text-xs font-bold uppercase tracking-wider">
                  Pending Admin Verification
                </span>
                <h2 className="text-2xl font-bold text-[#F5F5F7] mt-2">UPI Reference Received</h2>
                <p className="text-sm text-[#F5F5F7]/75 mt-1">
                  Your UTR reference has been logged for verification. Once the gym team confirms receipt in PhonePe/Bank, your plan activates and your PDF GST receipt will be dispatched automatically.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-xl border border-[#F5F5F7]/12 p-5">
              <div>
                <p className="text-xs uppercase tracking-wider text-[#F5F5F7]/60">UTR Reference</p>
                <p className="font-mono-metric text-sm font-bold text-[#F2C14E] mt-1 break-all">
                  {submittedUpiResult.utrNumber}
                </p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-wider text-[#F5F5F7]/60">Amount Submitted</p>
                <p className="font-mono-metric text-sm font-bold text-[#22C55E] mt-1">
                  ₹{Number(submittedUpiResult.payment.amount || selectedPlan?.price || 0).toLocaleString("en-IN")}
                </p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-wider text-[#F5F5F7]/60">QR Account Paid</p>
                <p className="font-mono-metric text-sm font-bold text-[#F5F5F7] mt-1">
                  {submittedUpiResult.upiAccountUsed === "SECONDARY" ? "Backup QR (Secondary)" : "Primary QR (Main)"}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-3 pt-1">
              {(() => {
                const screenshotWaUrl = buildStudioSupportWhatsAppUrl({
                  studioWhatsapp: context.paymentConfig?.supportWhatsapp,
                  memberName: context.member.name,
                  memberCode: context.member.memberId,
                  planName: selectedPlan?.name,
                  amountInr: Number(submittedUpiResult.payment.amount || selectedPlan?.price || 0),
                  utrNumber: submittedUpiResult.utrNumber,
                  accountUsed:
                    submittedUpiResult.upiAccountUsed === "SECONDARY"
                      ? `Secondary Backup QR (${context.paymentConfig?.secondary?.payeeName || "Backup"})`
                      : `Primary QR (${context.paymentConfig?.primary?.payeeName || "Main"})`,
                });
                return (
                  <a
                    href={screenshotWaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => {
                      e.preventDefault();
                      void openExternalUrl(screenshotWaUrl);
                    }}
                    className="touch-target inline-flex items-center justify-center gap-2 rounded-xl border border-[#22C55E]/40 bg-[#22C55E]/[0.14] text-[#22C55E] hover:bg-[#22C55E]/25 font-bold text-sm px-5 py-3 transition-surface focus-gold"
                  >
                    <MessageCircle className="w-4 h-4" aria-hidden="true" />
                    Send Screenshot on WhatsApp
                  </a>
                );
              })()}
              {!token && (
                <Link
                  href="/member/subscriptions"
                  className="touch-target inline-flex items-center justify-center rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] font-bold text-sm px-6 py-3 transition-surface focus-gold gold-glow-sm"
                >
                  View My Subscriptions
                </Link>
              )}
            </div>
          </div>
        ) : capturedResult ? (
          /* Captured Success Receipt Card (Razorpay instant capture) */
          <div className="rounded-3xl apple-glass border-[#DBA12C]/45 p-6 sm:p-8 space-y-6">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-[#22C55E]/[0.14] border border-[#22C55E]/30 text-[#22C55E] flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
              </div>
              <div>
                <span className="inline-block px-3 py-1 rounded-full bg-[#22C55E]/[0.14] border border-[#22C55E]/30 text-[#22C55E] font-mono-metric text-xs font-bold uppercase tracking-wider">
                  Payment Captured
                </span>
                <h2 className="text-2xl font-bold text-[#F5F5F7] mt-2">Membership Renewed Successfully</h2>
                <p className="text-sm text-[#F5F5F7]/75 mt-1">
                  Your GST tax receipt PDF has been generated and dispatched to your registered channels.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-xl border border-[#F5F5F7]/12 p-5">
              <div>
                <p className="text-xs uppercase tracking-wider text-[#F5F5F7]/60">Invoice No.</p>
                <p className="font-mono-metric text-sm font-bold text-[#F2C14E] mt-1">
                  {capturedResult.invoiceNumber || "CONFIRMED"}
                </p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-wider text-[#F5F5F7]/60">Amount Paid</p>
                <p className="font-mono-metric text-sm font-bold text-[#22C55E] mt-1">
                  ₹{Number(capturedResult.payment.amount || 0).toLocaleString("en-IN")}
                </p>
              </div>
              <div>
                <p className="text-xs uppercase tracking-wider text-[#F5F5F7]/60">New Valid Until</p>
                <p className="font-mono-metric text-sm font-bold text-[#F2C14E] mt-1">
                  {capturedResult.newExpiryDate
                    ? new Date(capturedResult.newExpiryDate).toLocaleDateString("en-IN", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      })
                    : "Active"}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={handleDownloadReceipt}
                disabled={downloadingPdf}
                className="touch-target inline-flex items-center gap-2 rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] font-bold text-sm px-6 py-3 transition-surface disabled:opacity-60 focus-gold gold-glow-sm"
              >
                {downloadingPdf ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Download className="w-4 h-4" aria-hidden="true" />
                )}
                Download Receipt (PDF)
              </button>
              <Link
                href="/member/subscriptions"
                className="touch-target inline-flex items-center justify-center rounded-xl border border-[#F5F5F7]/20 text-[#F5F5F7] text-sm font-semibold px-6 py-3 hover:bg-[#F5F5F7]/5 transition-colors focus-gold"
              >
                Open Member Portal
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
            {/* Left 3 Columns: Member Summary + Plan Selection */}
            <div className="lg:col-span-3 space-y-6">
              <div className="rounded-2xl apple-glass p-6 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-xs uppercase tracking-wider text-[#F5F5F7]/55">Renewing For Member</p>
                  <p className="text-xl font-bold text-[#F5F5F7] mt-1">
                    {context.member.name}{" "}
                    <span className="font-mono-metric text-sm text-[#F2C14E] ml-2">
                      #{context.member.memberId}
                    </span>
                  </p>
                </div>
                {context.currentSubscription ? (
                  <div className="text-left sm:text-right">
                    <p className="text-xs uppercase tracking-wider text-[#F5F5F7]/55">Current Plan</p>
                    <p className="text-sm font-semibold text-[#F5F5F7] mt-1">
                      {context.currentSubscription.planName} ·{" "}
                      <span
                        className={
                          !context.currentSubscription.isActive
                            ? "text-[#EF4444]"
                            : isExpiringWithinDays(context.currentSubscription.endDate, "ACTIVE", 7)
                              ? "text-[#FACC15]"
                              : "text-[#22C55E]"
                        }
                      >
                        {context.currentSubscription.isActive ? "Expires" : "Expired"}{" "}
                        {new Date(context.currentSubscription.endDate).toLocaleDateString("en-IN", {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                        })}
                      </span>
                    </p>
                  </div>
                ) : (
                  <span className="px-3 py-1 rounded-full border border-[#F5F5F7]/15 text-xs text-[#F5F5F7]/70">
                    New Membership Cycle
                  </span>
                )}
              </div>

              <div className="space-y-3">
                <h2 className="text-lg font-bold text-[#F5F5F7]">Select Renewal Plan</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {context.plans.map((plan) => {
                    const isSelected = plan.id === selectedPlanId;
                    return (
                      <button
                        key={plan.id}
                        type="button"
                        onClick={() => setSelectedPlanId(plan.id)}
                        className={`text-left rounded-2xl p-5 apple-glass transition-surface focus-gold ${
                          isSelected
                            ? "border-[#DBA12C] bg-[#DBA12C]/12 ring-1 ring-[#DBA12C]/40"
                            : "hover:border-[#F5F5F7]/35"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-bold text-base text-[#F5F5F7]">{plan.name}</h3>
                          <span className="font-mono-metric text-xs px-2.5 py-0.5 rounded-full border border-[#F5F5F7]/15 text-[#F5F5F7]/80">
                            {plan.durationDays}d
                          </span>
                        </div>
                        <p className="font-mono-metric text-2xl font-bold text-[#F2C14E] mt-3">
                          ₹{plan.price.toLocaleString("en-IN")}
                        </p>
                        <p className="text-xs text-[#F5F5F7]/65 mt-1">
                          Incl. {plan.gstPercentage}% GST · {plan.description || "Full studio & QR check-in access"}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Right 2 Columns: Direct UPI QR Checkout & Optional Razorpay */}
            <div className="lg:col-span-2 rounded-3xl apple-glass-elevated p-6 space-y-5 h-fit">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-bold text-[#F5F5F7]">Order &amp; Pay</h2>
                {showDirectUpi && (
                  <span className="font-mono-metric text-[10px] px-2.5 py-1 rounded-full bg-[#22C55E]/[0.14] text-[#22C55E] border border-[#22C55E]/30 font-bold uppercase">
                    0% Fee UPI
                  </span>
                )}
              </div>

              {selectedPlan ? (
                <div className="space-y-2.5 text-sm rounded-2xl bg-[#F5F5F7]/[0.03] border border-[#F5F5F7]/10 p-4">
                  <div className="flex justify-between text-[#F5F5F7]/75">
                    <span>Plan</span>
                    <span className="font-semibold text-[#F5F5F7]">{selectedPlan.name}</span>
                  </div>
                  <div className="flex justify-between text-[#F5F5F7]/75">
                    <span>Duration</span>
                    <span className="font-mono-metric text-[#F5F5F7]">{selectedPlan.durationDays} Days</span>
                  </div>
                  {previewNewExpiry && (
                    <div className="flex justify-between text-[#F5F5F7]/75">
                      <span className="flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-[#DBA12C]" aria-hidden="true" />
                        Valid Until
                      </span>
                      <span className="font-mono-metric font-bold text-[#F2C14E]">
                        {previewNewExpiry.toLocaleDateString("en-IN", {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                        })}
                      </span>
                    </div>
                  )}
                  <div className="border-t border-[#F5F5F7]/12 pt-3 flex justify-between items-baseline">
                    <span className="font-semibold text-[#F5F5F7]">Pay Exact Amount</span>
                    <span className="font-mono-metric text-2xl font-bold text-[#F2C14E]">
                      ₹{selectedPlan.price.toLocaleString("en-IN")}
                    </span>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-[#F5F5F7]/65">Select a plan to view pricing.</p>
              )}

              {showDirectUpi && selectedPlan && activeAccount && (
                <div className="space-y-4">
                  {/* Primary vs Secondary QR Switcher */}
                  {hasSecondaryAccount && (
                    <div className="grid grid-cols-2 gap-2" role="group" aria-label="Select UPI QR account">
                      <button
                        type="button"
                        onClick={() => setActiveSlot("PRIMARY")}
                        className={`px-3 py-2 rounded-xl text-xs font-bold border transition-surface text-center ${
                          activeSlot === "PRIMARY"
                            ? "bg-[#DBA12C] text-[#0A0A0C] border-[#DBA12C]"
                            : "bg-secondary/40 text-[#F5F5F7]/80 border-border hover:border-[#DBA12C]/40"
                        }`}
                      >
                        1. Primary QR
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveSlot("SECONDARY")}
                        className={`px-3 py-2 rounded-xl text-xs font-bold border transition-surface text-center ${
                          activeSlot === "SECONDARY"
                            ? "bg-[#DBA12C] text-[#0A0A0C] border-[#DBA12C]"
                            : "bg-secondary/40 text-[#F5F5F7]/80 border-border hover:border-[#DBA12C]/40"
                        }`}
                      >
                        2. Backup QR
                      </button>
                    </div>
                  )}

                  {/* Clickable Scannable QR Card */}
                  <div className="rounded-2xl border border-[#DBA12C]/35 bg-[#0A0A0C]/80 p-4 text-center space-y-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#F2C14E]">
                        {activeAccount.slot === "PRIMARY" ? "Primary QR (Main)" : "Secondary Backup QR"}
                      </span>
                      <span className="text-[#F5F5F7]/70 truncate max-w-[160px]">{activeAccount.payeeName}</span>
                    </div>

                    <a
                      href={activeAccount.upiUri}
                      aria-label={`Tap QR code to pay ${selectedPlan.price} INR via Google Pay, PhonePe, or UPI App`}
                      className="group block rounded-2xl overflow-hidden border border-[#F5F5F7]/15 hover:border-[#DBA12C] transition-surface bg-black p-2 focus-gold"
                    >
                      {loadingUpiIntent ? (
                        <div className="h-56 flex items-center justify-center">
                          <Loader2 className="w-6 h-6 animate-spin text-[#DBA12C]" />
                        </div>
                      ) : showingStaticQrImage && activeAccount.qrImageUrl ? (
                        <Image
                          src={activeAccount.qrImageUrl}
                          alt={`${activeAccount.payeeName} UPI Payment QR Code`}
                          width={320}
                          height={440}
                          loading="eager"
                          unoptimized
                          className="w-full max-w-[230px] mx-auto h-auto rounded-xl object-contain"
                        />
                      ) : (
                        <div className="bg-white p-4 rounded-xl inline-block mx-auto">
                          <QRCodeSVG value={activeAccount.upiUri || ""} size={190} />
                        </div>
                      )}
                      <span className="mt-2 inline-flex items-center justify-center gap-1.5 text-xs font-bold text-[#F2C14E] group-hover:underline">
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        Tap QR to Open GPay / PhonePe / UPI App
                      </span>
                    </a>

                    {/* QR View Mode Toggle (Official PhonePe QR vs Amount-Locked QR) */}
                    {activeAccount.qrImageUrl && (
                      <div className="flex items-center justify-center gap-2 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setQrViewMode("IMAGE")}
                          className={`px-2.5 py-1 rounded-lg border transition-colors ${
                            qrViewMode === "IMAGE"
                              ? "border-[#DBA12C] bg-[#DBA12C]/15 text-[#F2C14E] font-semibold"
                              : "border-border text-[#F5F5F7]/65 hover:text-[#F5F5F7]"
                          }`}
                        >
                          Official QR Photo
                        </button>
                        <button
                          type="button"
                          onClick={() => setQrViewMode("DYNAMIC")}
                          className={`px-2.5 py-1 rounded-lg border transition-colors ${
                            qrViewMode === "DYNAMIC"
                              ? "border-[#DBA12C] bg-[#DBA12C]/15 text-[#F2C14E] font-semibold"
                              : "border-border text-[#F5F5F7]/65 hover:text-[#F5F5F7]"
                          }`}
                        >
                          <QrCode className="w-3 h-3 inline mr-1" aria-hidden="true" />
                          Auto-Fill ₹{selectedPlan.price} QR
                        </button>
                      </div>
                    )}

                    {/* Direct UPI App Redirect Pills */}
                    {upiQueryString && (
                      <div className="grid grid-cols-3 gap-2 pt-1">
                        <a
                          href={`tez://upi/pay?${upiQueryString}`}
                          className="touch-target rounded-xl border border-border bg-secondary/40 hover:border-[#DBA12C]/50 text-xs font-bold text-[#F5F5F7] justify-center"
                        >
                          Google Pay
                        </a>
                        <a
                          href={`phonepe://pay?${upiQueryString}`}
                          className="touch-target rounded-xl border border-border bg-secondary/40 hover:border-[#DBA12C]/50 text-xs font-bold text-[#F5F5F7] justify-center"
                        >
                          PhonePe
                        </a>
                        <a
                          href={`paytmmp://pay?${upiQueryString}`}
                          className="touch-target rounded-xl border border-border bg-secondary/40 hover:border-[#DBA12C]/50 text-xs font-bold text-[#F5F5F7] justify-center"
                        >
                          Paytm
                        </a>
                      </div>
                    )}

                    {/* Copy UPI ID + Secondary Fallback Prompt */}
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#F5F5F7]/10 text-xs">
                      <span className="font-mono text-[#F5F5F7]/80 truncate">{activeAccount.upiId}</span>
                      <button
                        type="button"
                        onClick={handleCopyUpiId}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#DBA12C]/15 text-[#F2C14E] font-semibold border border-[#DBA12C]/30 hover:bg-[#DBA12C]/25 shrink-0"
                      >
                        <Copy className="w-3 h-3" aria-hidden="true" /> Copy UPI ID
                      </button>
                    </div>

                    {hasSecondaryAccount && activeSlot === "PRIMARY" && (
                      <button
                        type="button"
                        onClick={() => setActiveSlot("SECONDARY")}
                        className="w-full py-2 px-3 rounded-xl border border-[#FACC15]/30 bg-[#FACC15]/[0.08] text-[#FACC15] text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-[#FACC15]/[0.14] transition-colors"
                      >
                        <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                        First QR not working? Switch to Secondary QR
                      </button>
                    )}
                  </div>

                  {/* Step 2: Enter UTR / Transaction Reference */}
                  <form onSubmit={handleSubmitUtr} className="space-y-3 pt-1">
                    <div>
                      <label htmlFor="upi-utr-input" className="block text-xs font-semibold text-[#F5F5F7]/85 mb-1.5">
                        Step 2: Enter 12-Digit UTR / UPI Ref ID after paying ₹{selectedPlan.price.toLocaleString("en-IN")}
                      </label>
                      <input
                        id="upi-utr-input"
                        type="text"
                        required
                        minLength={8}
                        maxLength={30}
                        value={utrNumber}
                        onChange={(e) => setUtrNumber(e.target.value)}
                        placeholder="e.g. 433712345678"
                        className="w-full bg-card/60 border border-border rounded-xl px-4 py-3 text-sm font-mono uppercase text-foreground focus-gold outline-none"
                      />
                    </div>

                    {errorMsg && (
                      <div role="alert" className="rounded-xl border border-[#EF4444]/35 bg-[#EF4444]/[0.12] px-4 py-2.5 text-xs text-[#EF4444]">
                        {errorMsg}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={!selectedPlan || submittingUtr}
                      className="w-full touch-target inline-flex items-center justify-center gap-2 rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] font-bold text-sm px-5 py-3.5 transition-surface disabled:opacity-50 focus-gold gold-glow-sm"
                    >
                      {submittingUtr ? (
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                      )}
                      {submittingUtr ? "Submitting UTR..." : "Submit UPI Payment & Activate"}
                    </button>
                  </form>
                </div>
              )}

              {showRazorpay && (
                <div className="space-y-3 pt-2 border-t border-[#F5F5F7]/12">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[#F5F5F7]/70">
                    <span>Instant Gateway Checkout (UPI / Cards / NetBanking)</span>
                    {context?.paymentConfig?.razorpay?.testMode && (
                      <span className="font-mono-metric px-2 py-0.5 rounded-full bg-[#FACC15]/15 text-[#FACC15] border border-[#FACC15]/30 font-semibold uppercase">
                        Test Mode
                      </span>
                    )}
                  </div>
                  {razorpayError && (
                    <div role="alert" className="rounded-xl border border-[#EF4444]/35 bg-[#EF4444]/[0.12] px-4 py-3 text-xs text-[#EF4444]">
                      {razorpayError}
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={!selectedPlan || processingPayment}
                    onClick={handlePayNowRazorpay}
                    className={`w-full touch-target inline-flex items-center justify-center gap-2 rounded-xl font-bold text-sm px-5 py-3.5 transition-surface disabled:opacity-50 focus-gold ${
                      showDirectUpi
                        ? "border border-[#DBA12C]/45 bg-[#DBA12C]/10 text-[#F2C14E] hover:bg-[#DBA12C]/20"
                        : "bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] gold-glow-sm"
                    }`}
                  >
                    {processingPayment ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Smartphone className="w-4 h-4" aria-hidden="true" />
                    )}
                    {processingPayment ? "Processing Checkout..." : "Pay via UPI / Razorpay"}
                  </button>
                </div>
              )}

              <div className="pt-1 space-y-2 text-xs text-[#F5F5F7]/60">
                <p className="flex items-center gap-2">
                  <CreditCard className="w-3.5 h-3.5 text-[#DBA12C]" aria-hidden="true" />
                  Supports GPay, PhonePe, Paytm, BHIM UPI &amp; Bank Apps
                </p>
                <p className="flex items-center gap-2">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#DBA12C]" aria-hidden="true" />
                  Authoritative pricing verified on server · Instant PDF &amp; WhatsApp receipt on approval
                </p>
                <div className="pt-2 border-t border-[#F5F5F7]/10">
                  {(() => {
                    const helpWaUrl = buildStudioSupportWhatsAppUrl({
                      studioWhatsapp: context.paymentConfig?.supportWhatsapp,
                      memberName: context.member.name,
                      memberCode: context.member.memberId,
                      planName: selectedPlan?.name,
                      amountInr: selectedPlan?.price,
                    });
                    return (
                      <a
                        href={helpWaUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => {
                          e.preventDefault();
                          void openExternalUrl(helpWaUrl);
                        }}
                        className="inline-flex items-center gap-2 text-xs font-semibold text-[#22C55E] hover:underline focus-gold rounded"
                      >
                        <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                        Need help paying? Chat with Studio WhatsApp
                      </a>
                    );
                  })()}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function RenewPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-transparent text-[#F5F5F7] flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-[#DBA12C]" aria-hidden="true" />
        </div>
      }
    >
      <RenewCheckoutContent />
    </Suspense>
  );
}
