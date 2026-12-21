"use client";

import { useState, useEffect } from "react";
import Image from "next/image";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { fetchSettings, updateSettings } from "@/lib/api/settings";
import { fetchBranchUpiConfig } from "@/lib/api/payments";
import type { OnlinePaymentMode } from "@/lib/api/types";
import { useBranchScope } from "@/lib/branch-context";
import { Save, Loader2, Building, Settings2, BellRing, QrCode, Smartphone, ShieldCheck, AlertTriangle, ChevronDown } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { toast } from "sonner";

const MILESTONE_OPTIONS = [
  { day: "7", label: "7 Days Left" },
  { day: "3", label: "3 Days Left" },
  { day: "1", label: "1 Day Left" },
  { day: "0", label: "Expired Today" },
] as const;

export default function SettingsPage() {
  const queryClient = useQueryClient();
  const { activeBranchId } = useBranchScope();
  const [formData, setFormData] = useState({
    gymName: "",
    branch: "",
    workingHours: "",
    gstNumber: "",
    contactEmail: "",
    contactPhone: "+91 8072360246",
    address: "",
    whatsappRemindersEnabled: true,
    emailRemindersEnabled: true,
    reminderMilestones: "7,3,1,0",
    onlinePaymentMode: "BOTH" as OnlinePaymentMode,
    upiId: "9087689926-xdda@axl",
    upiPayeeName: "Sakthivel Dharman",
    upiQrImageUrl: "/qr/upi-primary.jpg",
    secondaryUpiId: "9087520750-3@ybl",
    secondaryUpiPayeeName: "D SAKTHIVEL",
    secondaryUpiQrImageUrl: "/qr/upi-secondary.jpg",
  });
  
  const [successMessage, setSuccessMessage] = useState("");

  const { data, isLoading } = useQuery({
    queryKey: ["settings", activeBranchId],
    queryFn: fetchSettings,
  });
  const { data: gatewayStatusRes } = useQuery({
    queryKey: ["branchUpiConfig", activeBranchId],
    queryFn: fetchBranchUpiConfig,
  });
  const razorpayStatus = gatewayStatusRes?.data?.razorpay;

  useEffect(() => {
    if (data?.data) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setFormData({
        gymName: data.data.gymName || "",
        branch: data.data.branch || "",
        workingHours: data.data.workingHours || "",
        gstNumber: data.data.gstNumber || "",
        contactEmail: data.data.contactEmail || "",
        contactPhone: data.data.contactPhone || "+91 8072360246",
        address: data.data.address || "",
        whatsappRemindersEnabled: data.data.whatsappRemindersEnabled ?? true,
        emailRemindersEnabled: data.data.emailRemindersEnabled ?? true,
        reminderMilestones: data.data.reminderMilestones || "7,3,1,0",
        onlinePaymentMode: data.data.onlinePaymentMode || "BOTH",
        upiId: data.data.upiId ?? "9087689926-xdda@axl",
        upiPayeeName: data.data.upiPayeeName ?? "Sakthivel Dharman",
        upiQrImageUrl: data.data.upiQrImageUrl ?? "/qr/upi-primary.jpg",
        secondaryUpiId: data.data.secondaryUpiId ?? "9087520750-3@ybl",
        secondaryUpiPayeeName: data.data.secondaryUpiPayeeName ?? "D SAKTHIVEL",
        secondaryUpiQrImageUrl: data.data.secondaryUpiQrImageUrl ?? "/qr/upi-secondary.jpg",
      });
    }
  }, [data]);

  const mutation = useMutation({
    mutationFn: updateSettings,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["settings"] });
      queryClient.invalidateQueries({ queryKey: ["branchUpiConfig"] });
      setSuccessMessage("Settings updated successfully!");
      toast.success("Settings saved.");
      window.setTimeout(() => setSuccessMessage(""), 3000);
    },
    onError: (err: unknown) => {
      toast.error(err instanceof Error ? err.message : "Failed to save settings.");
    },
  });

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setFormData(prev => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    mutation.mutate(formData);
  };

  const activeMilestonesSet = new Set(
    (formData.reminderMilestones || "7,3,1,0")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
  );

  const toggleMilestoneDay = (day: string) => {
    const next = new Set(activeMilestonesSet);
    if (next.has(day)) {
      if (next.size <= 1) {
        toast.info("Keep at least one expiry reminder milestone enabled.");
        return;
      }
      next.delete(day);
    } else {
      next.add(day);
    }
    const ordered = ["7", "3", "1", "0"].filter((d) => next.has(d)).join(",");
    setFormData((prev) => ({ ...prev, reminderMilestones: ordered }));
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Loader2 className="w-8 h-8 animate-spin text-brand-gold" />
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-8 pb-12">
      <div className="flex items-center gap-4">
        <div className="p-3 rounded-xl bg-brand-gold/10 text-brand-gold border border-brand-gold/20">
          <Settings2 className="w-8 h-8" />
        </div>
        <div>
          <h1 className="text-3xl font-bold">System Settings</h1>
          <p className="text-muted-foreground">Configure global parameters for Lakzee Fitness Studio.</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-8">
        <fieldset disabled={mutation.isPending} className="space-y-8 group disabled:opacity-70 transition-opacity">
        
        {/* Core Identity */}
        <div className="glass-panel p-6 sm:p-8 space-y-6">
          <h2 className="text-xl font-semibold border-b border-border pb-4 text-brand-gold flex items-center gap-2">
            <Building className="w-5 h-5" /> Gym Identity
          </h2>
          
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div className="space-y-2">
              <label className="text-sm font-medium text-muted-foreground">Gym Name</label>
              <input required name="gymName" value={formData.gymName} onChange={handleChange} className="w-full bg-card/50 border border-border rounded-xl px-4 py-3 text-foreground focus-gold outline-none transition-surface" />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium text-muted-foreground">Branch / Location Name</label>
              <input name="branch" value={formData.branch} onChange={handleChange} placeholder="e.g. Downtown Metro" className="w-full bg-card/50 border border-border rounded-xl px-4 py-3 text-foreground focus-gold outline-none transition-surface" />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium text-muted-foreground">GST Identification Number</label>
              <input name="gstNumber" value={formData.gstNumber} onChange={handleChange} className="w-full bg-card/50 border border-border rounded-xl px-4 py-3 text-foreground focus-gold outline-none font-mono uppercase transition-surface" />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium text-muted-foreground">Working Hours</label>
              <input name="workingHours" value={formData.workingHours} onChange={handleChange} placeholder="e.g. 5:00 AM - 11:00 PM" className="w-full bg-card/50 border border-border rounded-xl px-4 py-3 text-foreground focus-gold outline-none transition-surface" />
            </div>
          </div>
        </div>

        {/* Contact Information */}
        <div className="glass-panel p-6 sm:p-8 space-y-6">
          <h2 className="text-xl font-semibold border-b border-border pb-4 text-brand-gold">Contact Information</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div className="space-y-2">
              <label className="text-sm font-medium text-muted-foreground">Official Email</label>
              <input type="email" name="contactEmail" value={formData.contactEmail} onChange={handleChange} className="w-full bg-card/50 border border-border rounded-xl px-4 py-3 text-foreground focus-gold outline-none transition-surface" />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium text-muted-foreground">Support &amp; WhatsApp Phone (wa.me)</label>
              <input type="tel" name="contactPhone" value={formData.contactPhone} onChange={handleChange} placeholder="+91 8072360246" className="w-full bg-card/50 border border-border rounded-xl px-4 py-3 text-foreground focus-gold outline-none transition-surface" />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <label className="text-sm font-medium text-muted-foreground">Complete Address</label>
              <textarea name="address" rows={3} value={formData.address} onChange={handleChange} className="w-full bg-card/50 border border-border rounded-xl px-4 py-3 text-foreground focus-gold outline-none transition-surface resize-none"></textarea>
            </div>
          </div>
        </div>

        {/* Automated Expiry Reminders (Branch Scoped) */}
        <div className="glass-panel p-6 sm:p-8 space-y-6">
          <h2 className="text-xl font-semibold border-b border-border pb-4 text-[#F2C14E] flex items-center gap-2">
            <BellRing className="w-5 h-5" aria-hidden="true" /> Automated Expiry Reminders
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="flex items-center justify-between p-4 rounded-xl bg-secondary/40 border border-border cursor-pointer">
              <div>
                <p className="text-sm font-semibold text-foreground">WhatsApp Reminders</p>
                <p className="text-xs text-muted-foreground mt-0.5">Meta Cloud API / Webhook templates</p>
              </div>
              <input
                type="checkbox"
                checked={formData.whatsappRemindersEnabled}
                onChange={(e) =>
                  setFormData((prev) => ({ ...prev, whatsappRemindersEnabled: e.target.checked }))
                }
                aria-label="Enable WhatsApp expiry reminders"
                className="w-5 h-5 accent-[#DBA12C] cursor-pointer"
              />
            </label>

            <label className="flex items-center justify-between p-4 rounded-xl bg-secondary/40 border border-border cursor-pointer">
              <div>
                <p className="text-sm font-semibold text-foreground">Email Reminders</p>
                <p className="text-xs text-muted-foreground mt-0.5">Resend / SMTP renewal alerts</p>
              </div>
              <input
                type="checkbox"
                checked={formData.emailRemindersEnabled}
                onChange={(e) =>
                  setFormData((prev) => ({ ...prev, emailRemindersEnabled: e.target.checked }))
                }
                aria-label="Enable Email expiry reminders"
                className="w-5 h-5 accent-[#DBA12C] cursor-pointer"
              />
            </label>
          </div>

          <div className="space-y-2.5">
            <p className="text-sm font-medium text-muted-foreground">Active Notification Milestones</p>
            <div className="flex flex-wrap gap-2">
              {MILESTONE_OPTIONS.map((opt) => {
                const selected = activeMilestonesSet.has(opt.day);
                return (
                  <button
                    key={opt.day}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleMilestoneDay(opt.day)}
                    className={`touch-target px-4 rounded-xl text-xs font-mono-metric font-bold border transition-surface focus-gold ${
                      selected
                        ? "bg-[#DBA12C] text-[#0A0A0C] border-[#DBA12C]"
                        : "bg-secondary/50 text-muted-foreground border-border hover:text-foreground"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Direct UPI QR & Online Payments (0% Platform Fee) */}
        <div className="glass-panel p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
            <h2 className="text-xl font-semibold text-[#F2C14E] flex items-center gap-2">
              <QrCode className="w-5 h-5" aria-hidden="true" /> Direct UPI QR &amp; Online Payments (₹0 Fee)
            </h2>
            <span className="font-mono-metric text-[11px] px-3 py-1 rounded-full bg-[#22C55E]/[0.14] text-[#22C55E] border border-[#22C55E]/30 font-bold">
              0% PLATFORM FEE
            </span>
          </div>

          <div className="space-y-2">
            <label htmlFor="onlinePaymentMode" className="text-sm font-medium text-muted-foreground">
              Active Checkout Mode
            </label>
            <div className="relative w-full sm:max-w-md">
              <select
                id="onlinePaymentMode"
                name="onlinePaymentMode"
                value={formData.onlinePaymentMode}
                onChange={(e) =>
                  setFormData((prev) => ({
                    ...prev,
                    onlinePaymentMode: e.target.value as OnlinePaymentMode,
                  }))
                }
                className="w-full bg-card/50 border border-border rounded-xl pl-4 pr-10 py-3 text-foreground focus-gold transition-surface appearance-none"
              >
                <option value="BOTH">Both Direct UPI QR &amp; Razorpay (Recommended)</option>
                <option value="UPI_DIRECT">Direct UPI QR / UPI App Redirect (₹0 Fee Only)</option>
                <option value="RAZORPAY">Razorpay Gateway Only</option>
              </select>
              <ChevronDown className="w-4 h-4 text-muted-foreground pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
            </div>

            {razorpayStatus && (
              <div className="pt-2">
                {razorpayStatus.configured || razorpayStatus.mockMode ? (
                  <div className="inline-flex flex-wrap items-center gap-2 rounded-xl border border-[#22C55E]/30 bg-[#22C55E]/[0.08] px-3.5 py-2 text-xs text-[#22C55E]">
                    <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="font-semibold">
                      {razorpayStatus.mockMode
                        ? "Razorpay Simulator Active (E2E Mock Mode)"
                        : razorpayStatus.testMode
                        ? `Razorpay Test Mode Ready (${razorpayStatus.keyIdPrefix || "rzp_test_..."})`
                        : `Razorpay Live Gateway Connected (${razorpayStatus.keyIdPrefix || "rzp_live_..."})`}
                    </span>
                    {formData.onlinePaymentMode === "UPI_DIRECT" && (
                      <button
                        type="button"
                        onClick={() => setFormData((prev) => ({ ...prev, onlinePaymentMode: "BOTH" }))}
                        className="ml-1 underline font-bold text-[#F2C14E] hover:opacity-80"
                      >
                        Switch mode to Both (QR + Razorpay)
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-2 rounded-xl border border-[#FACC15]/30 bg-[#FACC15]/[0.08] px-3.5 py-2 text-xs text-[#FACC15]">
                    <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>
                      Razorpay keys are not set on the backend server yet (add <code>RAZORPAY_KEY_ID</code> &amp; <code>RAZORPAY_KEY_SECRET</code> in backend env).
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Primary & Secondary QR Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Primary UPI Account */}
            <div className="p-5 rounded-2xl bg-secondary/35 border border-[#DBA12C]/35 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-[#F2C14E] flex items-center gap-2">
                  <Smartphone className="w-4 h-4" aria-hidden="true" /> Primary QR (Default Main)
                </span>
                <span className="text-[10px] font-mono-metric uppercase px-2 py-0.5 rounded bg-[#DBA12C]/15 text-[#F2C14E] border border-[#DBA12C]/30">
                  Shown First
                </span>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="text-xs font-medium text-muted-foreground">Primary UPI ID (VPA)</label>
                  <input
                    name="upiId"
                    value={formData.upiId}
                    onChange={handleChange}
                    placeholder="e.g. 9087689926-xdda@axl"
                    className="mt-1 w-full bg-card/50 border border-border rounded-xl px-3.5 py-2.5 text-sm font-mono text-foreground focus-gold outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground">Primary Payee Name</label>
                  <input
                    name="upiPayeeName"
                    value={formData.upiPayeeName}
                    onChange={handleChange}
                    placeholder="Sakthivel Dharman"
                    className="mt-1 w-full bg-card/50 border border-border rounded-xl px-3.5 py-2.5 text-sm text-foreground focus-gold outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground">Primary QR Image Path / URL</label>
                  <input
                    name="upiQrImageUrl"
                    value={formData.upiQrImageUrl}
                    onChange={handleChange}
                    placeholder="/qr/upi-primary.jpg"
                    className="mt-1 w-full bg-card/50 border border-border rounded-xl px-3.5 py-2.5 text-xs font-mono text-foreground focus-gold outline-none"
                  />
                </div>
              </div>

              {formData.upiId && (
                <div className="flex items-center gap-4 pt-2 border-t border-border/60">
                  {formData.upiQrImageUrl ? (
                    <Image
                      src={formData.upiQrImageUrl}
                      alt="Primary UPI QR preview"
                      width={80}
                      height={112}
                      unoptimized
                      className="w-20 h-28 object-cover rounded-xl border border-border shrink-0"
                    />
                  ) : (
                    <div className="p-2 bg-white rounded-xl shrink-0">
                      <QRCodeSVG
                        value={`upi://pay?pa=${encodeURIComponent(formData.upiId)}&pn=${encodeURIComponent(formData.upiPayeeName || formData.gymName || "Gym")}&cu=INR`}
                        size={72}
                      />
                    </div>
                  )}
                  <div className="text-xs text-muted-foreground space-y-1 min-w-0">
                    <p className="font-semibold text-foreground truncate">{formData.upiPayeeName || "Primary Account"}</p>
                    <p className="font-mono text-[#F2C14E] truncate">{formData.upiId}</p>
                    <p>Scanned or tapped first by all members on /renew.</p>
                  </div>
                </div>
              )}
            </div>

            {/* Secondary Backup UPI Account */}
            <div className="p-5 rounded-2xl bg-secondary/25 border border-border space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-foreground flex items-center gap-2">
                  <QrCode className="w-4 h-4 text-muted-foreground" aria-hidden="true" /> Secondary QR (Backup Fallback)
                </span>
                <span className="text-[10px] font-mono-metric uppercase px-2 py-0.5 rounded bg-muted text-muted-foreground border border-border">
                  If Primary Fails
                </span>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="text-xs font-medium text-muted-foreground">Secondary UPI ID (VPA)</label>
                  <input
                    name="secondaryUpiId"
                    value={formData.secondaryUpiId}
                    onChange={handleChange}
                    placeholder="e.g. 9087520750-3@ybl"
                    className="mt-1 w-full bg-card/50 border border-border rounded-xl px-3.5 py-2.5 text-sm font-mono text-foreground focus-gold outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground">Secondary Payee Name</label>
                  <input
                    name="secondaryUpiPayeeName"
                    value={formData.secondaryUpiPayeeName}
                    onChange={handleChange}
                    placeholder="D SAKTHIVEL"
                    className="mt-1 w-full bg-card/50 border border-border rounded-xl px-3.5 py-2.5 text-sm text-foreground focus-gold outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-muted-foreground">Secondary QR Image Path / URL</label>
                  <input
                    name="secondaryUpiQrImageUrl"
                    value={formData.secondaryUpiQrImageUrl}
                    onChange={handleChange}
                    placeholder="/qr/upi-secondary.jpg"
                    className="mt-1 w-full bg-card/50 border border-border rounded-xl px-3.5 py-2.5 text-xs font-mono text-foreground focus-gold outline-none"
                  />
                </div>
              </div>

              {formData.secondaryUpiId && (
                <div className="flex items-center gap-4 pt-2 border-t border-border/60">
                  {formData.secondaryUpiQrImageUrl ? (
                    <Image
                      src={formData.secondaryUpiQrImageUrl}
                      alt="Secondary UPI QR preview"
                      width={80}
                      height={112}
                      unoptimized
                      className="w-20 h-28 object-cover rounded-xl border border-border shrink-0"
                    />
                  ) : (
                    <div className="p-2 bg-white rounded-xl shrink-0">
                      <QRCodeSVG
                        value={`upi://pay?pa=${encodeURIComponent(formData.secondaryUpiId)}&pn=${encodeURIComponent(formData.secondaryUpiPayeeName || formData.gymName || "Gym")}&cu=INR`}
                        size={72}
                      />
                    </div>
                  )}
                  <div className="text-xs text-muted-foreground space-y-1 min-w-0">
                    <p className="font-semibold text-foreground truncate">{formData.secondaryUpiPayeeName || "Backup Account"}</p>
                    <p className="font-mono text-foreground/85 truncate">{formData.secondaryUpiId}</p>
                    <p>Members can switch to this 1-tap backup QR if primary hits a limit.</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-end gap-4">
          {successMessage && (
            <span role="status" aria-live="polite" className="text-[#F2C14E] font-medium text-sm mr-2">{successMessage}</span>
          )}
          <button 
            type="submit" 
            disabled={mutation.isPending}
            className="flex items-center gap-2 px-8 py-3 rounded-xl text-[#0A0A0C] bg-[#DBA12C] hover:bg-[#F2C14E] font-bold active:scale-[0.98] transition-surface gold-glow-sm disabled:opacity-50 focus-gold touch-target"
          >
            {mutation.isPending ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
            {mutation.isPending ? "Saving..." : "Save Configuration"}
          </button>
        </div>
        </fieldset>
      </form>
    </div>
  );
}
