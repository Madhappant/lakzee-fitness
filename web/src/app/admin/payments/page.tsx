/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { Suspense, useState, useMemo, useDeferredValue } from "react";
import { useSearchParams } from "next/navigation";
import { keepPreviousData, useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { fetchSubscriptions, createSubscription, fetchPaymentStats, updateSubscription, deleteSubscription } from "@/lib/api/subscriptions";
import { approveUpiPayment, downloadPaymentReceipt, fetchOnlinePayments, rejectUpiPayment } from "@/lib/api/payments";
import { fetchMembers } from "@/lib/api/members";
import { fetchPlans } from "@/lib/api/plans";
import { useBranchScope } from "@/lib/branch-context";
import { readStoredAuthRole } from "@/lib/auth-routing";
import { SEMANTIC_STYLES, getMembershipSemantic } from "@/lib/semantic-colors";
import { Plus, X, Loader2, Calendar as CalendarIcon, CheckCircle2, CalendarRange, Wallet, ListTree, Edit2, Trash2, Save, Search, Download, Smartphone, Check, XCircle, Copy, ChevronDown } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import type { PaymentModalType } from "@/components/payments/PaymentDetailsModal";

const PaymentDetailsModal = dynamic(
  () => import("@/components/payments/PaymentDetailsModal").then((mod) => mod.PaymentDetailsModal),
  { ssr: false }
);

function PaymentsPageContent() {
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const { activeBranchId } = useBranchScope();
  const actorRole = readStoredAuthRole();
  const canDelete = actorRole === "SUPER_ADMIN" || actorRole === "BRANCH_ADMIN" || actorRole === "ADMIN";
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"ASSIGN" | "EDIT">("ASSIGN");
  const [selectedSubId, setSelectedSubId] = useState<string | null>(null);
  const [activeDetailsModal, setActiveDetailsModal] = useState<PaymentModalType | null>(null);
  const [modalError, setModalError] = useState("");
  const [formData, setFormData] = useState({
    memberId: "",
    planId: "",
    startDate: new Date().toISOString().split('T')[0], // Today's date by default
    status: "ACTIVE",
    paymentStatus: "PAID",
    paymentMethod: "CASH",
    balanceAmount: "",
  });

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All Status");
  const [paymentFilter, setPaymentFilter] = useState("All Payments");
  const [activeTab, setActiveTab] = useState<"SUBSCRIPTIONS" | "ONLINE">(() =>
    searchParams.get("tab") === "ONLINE" ? "ONLINE" : "SUBSCRIPTIONS"
  );
  const [onlineStatusFilter, setOnlineStatusFilter] = useState<
    "ALL" | "PENDING_VERIFICATION" | "CAPTURED" | "FAILED"
  >("ALL");
  const [downloadingReceiptId, setDownloadingReceiptId] = useState<string | null>(null);
  const [verifyingPaymentId, setVerifyingPaymentId] = useState<string | null>(null);
  const [rejectTargetId, setRejectTargetId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("Payment not received in UPI / Bank statement");

  // Fetching Data
  const { data: subsData, isLoading: loadingSubs, isError: subsError } = useQuery({ 
    queryKey: ["subscriptions", activeBranchId], 
    queryFn: () => fetchSubscriptions(),
    placeholderData: keepPreviousData,
  });
  const { data: onlinePaymentsData, isLoading: loadingOnline } = useQuery({
    queryKey: ["onlinePayments", activeBranchId],
    queryFn: () => fetchOnlinePayments({ limit: 150 }),
    placeholderData: keepPreviousData,
  });
  const { data: statsData } = useQuery({
    queryKey: ["paymentStats", activeBranchId],
    queryFn: fetchPaymentStats,
    placeholderData: keepPreviousData,
  });
  const { data: membersData } = useQuery({
    queryKey: ["members", activeBranchId],
    queryFn: () => fetchMembers({ sort: "asc" }),
  });
  const { data: plansData } = useQuery({ queryKey: ["plans", activeBranchId], queryFn: fetchPlans });

  const subscriptions = useMemo(() => subsData?.data ?? [], [subsData?.data]);
  const onlineTransactions = useMemo(() => onlinePaymentsData?.data ?? [], [onlinePaymentsData?.data]);
  const stats = statsData?.data || { todaysCollection: 0, thisMonth: 0, totalRecords: 0, totalPending: 0 };
  const members = membersData?.data || [];
  const plans = plansData?.data || [];
  const deferredSearch = useDeferredValue(searchQuery);

  const pendingVerificationCount = useMemo(
    () => onlineTransactions.filter((p) => p.status === "PENDING_VERIFICATION").length,
    [onlineTransactions]
  );

  const filteredOnlineTransactions = useMemo(() => {
    const q = deferredSearch.toLowerCase().trim();
    return onlineTransactions.filter((pay) => {
      if (onlineStatusFilter !== "ALL") {
        if (onlineStatusFilter === "CAPTURED") {
          if (pay.status !== "CAPTURED" && pay.status !== "COMPLETED") return false;
        } else if (pay.status !== onlineStatusFilter) {
          return false;
        }
      }
      const fullName = `${pay.member?.user?.firstName || ""} ${pay.member?.user?.lastName || ""}`.toLowerCase();
      const memberCode = (pay.member?.memberId || "").toLowerCase();
      const invoice = (pay.invoiceNumber || "").toLowerCase();
      const planName = (pay.plan?.name || "").toLowerCase();
      const method = (pay.method || "").toLowerCase();
      const txn = (pay.utrNumber || pay.razorpayPaymentId || pay.razorpayOrderId || pay.transactionId || "").toLowerCase();
      return (
        !q ||
        fullName.includes(q) ||
        memberCode.includes(q) ||
        invoice.includes(q) ||
        planName.includes(q) ||
        method.includes(q) ||
        txn.includes(q)
      );
    });
  }, [onlineTransactions, deferredSearch, onlineStatusFilter]);

  const handleDownloadReceipt = async (paymentId: string, invoiceNumber?: string | null) => {
    setDownloadingReceiptId(paymentId);
    try {
      await downloadPaymentReceipt(paymentId, `Receipt-${invoiceNumber || paymentId.slice(0, 8)}.pdf`);
      toast.success("Receipt PDF downloaded");
    } catch (err: any) {
      toast.error(err?.message || "Failed to download PDF receipt");
    } finally {
      setDownloadingReceiptId(null);
    }
  };

  const filteredSubscriptions = useMemo(() => {
    const q = deferredSearch.toLowerCase().trim();
    return subscriptions.filter((sub: any) => {
      const firstName = sub.member?.user?.firstName || "";
      const lastName = sub.member?.user?.lastName || "";
      const fullName = `${firstName} ${lastName}`.toLowerCase();
      const memberId = (sub.member?.memberId || "").toLowerCase();
      const email = (sub.member?.user?.email || "").toLowerCase();
      const phone = (sub.member?.user?.phone || "").toLowerCase();
      const planName = (sub.plan?.name || "").toLowerCase();
      const method = (sub.paymentMethod || "").toLowerCase();

      const matchesSearch = !q || 
        fullName.includes(q) || 
        memberId.includes(q) || 
        email.includes(q) || 
        phone.includes(q) || 
        planName.includes(q) || 
        method.includes(q);

      let matchesStatus = true;
      if (statusFilter === "Active") matchesStatus = sub.status === "ACTIVE";
      if (statusFilter === "Expired") matchesStatus = sub.status === "EXPIRED";

      let matchesPayment = true;
      if (paymentFilter === "Paid") matchesPayment = sub.paymentStatus === "PAID";
      if (paymentFilter === "Pending") matchesPayment = sub.paymentStatus === "PENDING";

      return matchesSearch && matchesStatus && matchesPayment;
    });
  }, [subscriptions, deferredSearch, statusFilter, paymentFilter]);

  const invalidateFinanceQueries = () => {
    queryClient.invalidateQueries({ queryKey: ["subscriptions"] });
    queryClient.invalidateQueries({ queryKey: ["paymentStats"] });
    queryClient.invalidateQueries({ queryKey: ["onlinePayments"] });
    queryClient.invalidateQueries({ queryKey: ["dashboardStats"] });
    queryClient.invalidateQueries({ queryKey: ["reports"] });
    queryClient.invalidateQueries({ queryKey: ["reports-pnl"] });
    queryClient.invalidateQueries({ queryKey: ["members"] });
    queryClient.invalidateQueries({ queryKey: ["notifications"] });
  };

  const approveUpiMut = useMutation({
    mutationFn: (paymentId: string) => approveUpiPayment(paymentId),
    onMutate: (id) => setVerifyingPaymentId(id),
    onSuccess: (res) => {
      invalidateFinanceQueries();
      toast.success(
        `UPI Payment approved (${res.data.payment.invoiceNumber || "Activated"}) & WhatsApp receipt dispatched`
      );
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to approve UPI payment");
    },
    onSettled: () => setVerifyingPaymentId(null),
  });

  const rejectUpiMut = useMutation({
    mutationFn: ({ paymentId, reason }: { paymentId: string; reason: string }) =>
      rejectUpiPayment(paymentId, reason),
    onMutate: ({ paymentId }) => setVerifyingPaymentId(paymentId),
    onSuccess: () => {
      invalidateFinanceQueries();
      setRejectTargetId(null);
      toast.success("UPI submission marked as rejected");
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to reject UPI submission");
    },
    onSettled: () => setVerifyingPaymentId(null),
  });

  const mutation = useMutation({
    mutationFn: createSubscription,
    onSuccess: () => {
      invalidateFinanceQueries();
      toast.success("Plan assigned successfully!");
      setIsModalOpen(false);
      setModalError("");
      setFormData({ memberId: "", planId: "", startDate: new Date().toISOString().split('T')[0], status: "ACTIVE", paymentStatus: "PAID", paymentMethod: "CASH", balanceAmount: "" });
    },
    onError: (err: any) => {
      const msg = err.message || "Failed to assign subscription";
      setModalError(msg);
      toast.error(msg);
    },
  });

  const updateMut = useMutation({
    mutationFn: (data: any) => updateSubscription(selectedSubId!, data),
    onSuccess: () => {
      invalidateFinanceQueries();
      toast.success("Subscription updated successfully!");
      setIsModalOpen(false);
      setModalError("");
      setFormData({ memberId: "", planId: "", startDate: new Date().toISOString().split('T')[0], status: "ACTIVE", paymentStatus: "PAID", paymentMethod: "CASH", balanceAmount: "" });
    },
    onError: (err: any) => {
      const msg = err.message || "Failed to update subscription";
      setModalError(msg);
      toast.error(msg);
    },
  });

  const deleteMut = useMutation({
    mutationFn: deleteSubscription,
    onSuccess: () => {
      invalidateFinanceQueries();
      toast.success("Subscription deleted");
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to delete subscription");
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setModalError("");
    if (modalMode === "EDIT") {
      updateMut.mutate(formData);
    } else {
      mutation.mutate(formData);
    }
  };

  const handlePlanOrDateChange = (field: 'planId' | 'startDate', value: string) => {
    setFormData(prev => {
      const newData = { ...prev, [field]: value };
      const plan = plans.find((p: any) => p.id === newData.planId);
      
      if (plan && newData.startDate) {
        const start = new Date(newData.startDate);
        if (!isNaN(start.getTime())) {
          const end = new Date(start);
          end.setDate(end.getDate() + plan.durationDays);
          
          const today = new Date();
          today.setHours(0, 0, 0, 0);

          if (end >= today && newData.status === 'EXPIRED') {
             newData.status = 'ACTIVE';
          } else if (end < today && newData.status === 'ACTIVE') {
             newData.status = 'EXPIRED';
          }
        }
      }
      return newData;
    });
  };

  const handleEdit = (sub: any) => {
    setModalError("");
    setModalMode("EDIT");
    setSelectedSubId(sub.id);
    setFormData({
      memberId: sub.memberId,
      planId: sub.planId,
      startDate: sub.startDate && !isNaN(new Date(sub.startDate).getTime()) ? new Date(sub.startDate).toISOString().split('T')[0] : "",
      status: sub.status,
      paymentStatus: sub.paymentStatus || "PAID",
      paymentMethod: sub.paymentMethod || "CASH",
      balanceAmount: sub.paymentStatus === "PENDING" ? sub.balanceAmount || "" : "",
    });
    setIsModalOpen(true);
  };

  const handleDelete = (id: string) => {
    if (window.confirm("Are you sure you want to delete this subscription?")) {
      deleteMut.mutate(id);
    }
  };

  return (
    <div className="space-y-8">
      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        <div 
          role="button"
          tabIndex={0}
          aria-label="View Today's Collection members and payments"
          onClick={() => setActiveDetailsModal("TODAY")}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              setActiveDetailsModal("TODAY");
            }
          }}
          className="apple-glass glass-card-interactive p-6 relative overflow-hidden group border-[#22C55E]/30 hover:border-[#22C55E]/55 hover:shadow-xl cursor-pointer focus-gold rounded-2xl"
        >
          <div className="flex justify-between items-start mb-4 relative z-10">
            <h3 className="text-muted-foreground text-xs font-bold tracking-wider mb-1 uppercase">Today&apos;s Collection</h3>
            <Wallet className="w-5 h-5 text-[#22C55E]" aria-hidden="true" />
          </div>
          <p className="font-mono-metric text-3xl font-bold text-[#22C55E]">₹{stats.todaysCollection.toLocaleString()}</p>
          <p className="text-xs text-muted-foreground mt-2 group-hover:text-[#22C55E] transition-colors font-medium">Click to view members &amp; payments →</p>
        </div>
        
        <div 
          role="button"
          tabIndex={0}
          aria-label="View This Month's members and payments"
          onClick={() => setActiveDetailsModal("THIS_MONTH")}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              setActiveDetailsModal("THIS_MONTH");
            }
          }}
          className="glass-panel glass-card-interactive p-6 border border-[#22C55E]/30 relative overflow-hidden group hover:border-[#22C55E]/55 hover:shadow-xl cursor-pointer focus-gold rounded-2xl"
        >
          <div className="flex justify-between items-start mb-4 relative z-10">
            <h3 className="text-muted-foreground text-xs font-bold tracking-wider mb-1 uppercase">This Month</h3>
            <CalendarRange className="w-5 h-5 text-[#22C55E]" aria-hidden="true" />
          </div>
          <p className="font-mono-metric text-3xl font-bold text-[#22C55E]">₹{stats.thisMonth.toLocaleString()}</p>
          <p className="text-xs text-muted-foreground mt-2 group-hover:text-[#22C55E] transition-colors font-medium">Click to view members &amp; payments →</p>
        </div>

        <div 
          role="button"
          tabIndex={0}
          aria-label="View pending payment members"
          onClick={() => setActiveDetailsModal("PENDING")}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              setActiveDetailsModal("PENDING");
            }
          }}
          className="apple-glass glass-card-interactive p-6 relative overflow-hidden group border-[#EF4444]/30 hover:border-[#EF4444]/55 hover:shadow-xl cursor-pointer focus-gold rounded-2xl"
        >
          <div className="flex justify-between items-start mb-4 relative z-10">
            <h3 className="text-muted-foreground text-xs font-bold tracking-wider mb-1 uppercase">Pending Amount</h3>
            <Wallet className="w-5 h-5 text-[#EF4444]" aria-hidden="true" />
          </div>
          <p className="font-mono-metric text-3xl font-bold text-[#EF4444]">₹{(stats.totalPending || 0).toLocaleString()}</p>
          <p className="text-xs text-muted-foreground mt-2 group-hover:text-[#EF4444] transition-colors font-medium">Click to view pending members →</p>
        </div>

        <div 
          role="button"
          tabIndex={0}
          aria-label="View all record details"
          onClick={() => setActiveDetailsModal("TOTAL")}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              setActiveDetailsModal("TOTAL");
            }
          }}
          className="glass-panel glass-card-interactive p-6 border border-border relative overflow-hidden group hover:border-brand-gold/60 hover:bg-brand-gold/5 hover:shadow-xl hover:shadow-brand-gold/10 cursor-pointer focus-gold rounded-2xl"
        >
          <div className="flex justify-between items-start mb-4 relative z-10">
            <h3 className="text-muted-foreground text-xs font-bold tracking-wider mb-1 uppercase">Total Records</h3>
            <ListTree className="w-5 h-5 text-white/50 group-hover:text-brand-gold transition-colors" aria-hidden="true" />
          </div>
          <p className="font-mono-metric text-3xl font-bold text-foreground">{stats.totalRecords.toLocaleString()}</p>
          <p className="text-xs text-muted-foreground mt-2 group-hover:text-brand-gold transition-colors font-medium">Click to view all record details →</p>
        </div>
      </div>

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold mb-1">Payments & Subscriptions</h1>
          <p className="text-muted-foreground text-sm md:text-base">Manage member active subscriptions, revenue intake, and billing.</p>
        </div>
        <button 
          onClick={() => {
            setModalError("");
            setModalMode("ASSIGN");
            setFormData({ memberId: "", planId: "", startDate: new Date().toISOString().split('T')[0], status: "ACTIVE", paymentStatus: "PAID", paymentMethod: "CASH", balanceAmount: "" });
            setIsModalOpen(true);
          }}
          className="touch-target gap-2 px-6 rounded-xl text-[#0A0A0C] bg-[#DBA12C] hover:bg-[#F2C14E] font-bold transition-surface gold-glow-sm focus-gold w-full sm:w-auto"
        >
          <Plus className="w-5 h-5" aria-hidden="true" /> Assign Plan
        </button>
      </div>

      {/* View Switcher & Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveTab("SUBSCRIPTIONS")}
          className={`touch-target px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider border transition-colors ${
            activeTab === "SUBSCRIPTIONS"
              ? "bg-[#DBA12C] text-[#0A0A0C] border-[#DBA12C]"
              : "bg-secondary/60 text-muted-foreground border-border hover:text-foreground"
          }`}
        >
          Subscriptions Ledger
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("ONLINE")}
          className={`touch-target inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold uppercase tracking-wider border transition-colors ${
            activeTab === "ONLINE"
              ? "bg-[#DBA12C] text-[#0A0A0C] border-[#DBA12C]"
              : "bg-secondary/60 text-muted-foreground border-border hover:text-foreground"
          }`}
        >
          <Smartphone className="w-3.5 h-3.5" aria-hidden="true" />
          UPI QR &amp; Online Transactions ({onlineTransactions.length})
          {pendingVerificationCount > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-[#FACC15] text-[#0A0A0C] font-mono-metric text-[10px] font-extrabold">
              {pendingVerificationCount} Verify
            </span>
          )}
        </button>
      </div>

      {/* Filters & Search */}
      <div className="glass-panel p-4 flex flex-col md:flex-row gap-4 items-center justify-between">
        <div className="relative w-full md:w-96">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <input 
            type="text" 
            placeholder="Search by member, plan, ID, or phone..." 
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-card/50 border border-border rounded-lg pl-10 pr-4 py-2 text-sm text-foreground focus:border-brand-gold/50 outline-none transition-colors"
          />
        </div>
        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
          <div className="relative w-full sm:w-auto">
            <select 
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value)}
              className="bg-card/50 border border-border rounded-lg pl-4 pr-9 py-2 text-sm text-foreground focus-gold w-full sm:w-auto cursor-pointer appearance-none"
            >
              <option>All Payments</option>
              <option>Paid</option>
              <option>Pending</option>
            </select>
            <ChevronDown className="w-4 h-4 text-muted-foreground pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          </div>
          <div className="relative w-full sm:w-auto">
            <select 
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="bg-card/50 border border-border rounded-lg pl-4 pr-9 py-2 text-sm text-foreground focus-gold w-full sm:w-auto cursor-pointer appearance-none"
            >
              <option>All Status</option>
              <option>Active</option>
              <option>Expired</option>
            </select>
            <ChevronDown className="w-4 h-4 text-muted-foreground pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          </div>
          {(searchQuery || statusFilter !== "All Status" || paymentFilter !== "All Payments") && (
            <button
              onClick={() => {
                setSearchQuery("");
                setStatusFilter("All Status");
                setPaymentFilter("All Payments");
              }}
              className="text-xs text-brand-gold hover:underline px-2 py-1 font-medium transition-colors"
            >
              Reset Filters
            </button>
          )}
        </div>
      </div>

      {activeTab === "ONLINE" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { key: "ALL", label: `All (${onlineTransactions.length})` },
                { key: "PENDING_VERIFICATION", label: `Pending Verification (${pendingVerificationCount})` },
                { key: "CAPTURED", label: "Verified / Captured" },
                { key: "FAILED", label: "Failed / Rejected" },
              ] as const
            ).map((pill) => (
              <button
                key={pill.key}
                type="button"
                onClick={() => setOnlineStatusFilter(pill.key)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                  onlineStatusFilter === pill.key
                    ? "bg-[#DBA12C]/20 border-[#DBA12C] text-[#F2C14E]"
                    : "bg-secondary/40 border-border text-muted-foreground hover:text-foreground"
                }`}
              >
                {pill.label}
              </button>
            ))}
          </div>

          <div className="glass-panel overflow-hidden border border-border">
            <div className="xl:overflow-x-auto custom-scrollbar">
              <table className="block xl:table w-full text-left text-sm">
                <thead className="hidden xl:table-header-group bg-muted/50 border-b border-border text-muted-foreground text-xs uppercase tracking-wider">
                  <tr>
                    <th className="px-6 py-4 font-medium">Invoice No.</th>
                    <th className="px-6 py-4 font-medium">Member</th>
                    <th className="px-6 py-4 font-medium">Plan &amp; Validity</th>
                    <th className="px-6 py-4 font-medium">Method / UTR Ref</th>
                    <th className="px-6 py-4 font-medium">Amount</th>
                    <th className="px-6 py-4 font-medium">Status</th>
                    <th className="px-6 py-4 font-medium text-right">Actions / Receipt</th>
                  </tr>
                </thead>
                <tbody className="flex flex-col gap-3 p-3 xl:p-0 xl:table-row-group xl:divide-y xl:divide-border">
                  {loadingOnline && (
                    <tr className="block xl:table-row">
                      <td colSpan={7} className="block xl:table-cell px-6 py-12 text-center">
                        <Loader2 className="w-7 h-7 animate-spin text-[#DBA12C] mx-auto" />
                      </td>
                    </tr>
                  )}
                  {!loadingOnline && filteredOnlineTransactions.length === 0 && (
                    <tr className="block xl:table-row">
                      <td colSpan={7} className="block xl:table-cell px-6 py-12 text-center text-muted-foreground">
                        No payment transactions match your current filter.
                      </td>
                    </tr>
                  )}
                  {filteredOnlineTransactions.map((pay) => {
                    const isSettled = pay.status === "CAPTURED" || pay.status === "COMPLETED";
                    const isAwaitingUtr = pay.status === "PENDING_VERIFICATION";
                    const refValue = pay.utrNumber || pay.razorpayPaymentId || pay.razorpayOrderId || pay.transactionId;
                    return (
                      <tr
                        key={pay.id}
                        className="flex flex-col gap-2.5 rounded-2xl border border-border bg-secondary/20 p-4 xl:table-row xl:rounded-none xl:border-0 xl:bg-transparent xl:p-0 hover:bg-muted/40 transition-colors"
                      >
                        <td className="xl:px-6 xl:py-4 font-mono-metric text-xs font-bold text-[#F2C14E]">
                          {pay.invoiceNumber || (isAwaitingUtr ? "AWAITING" : "PENDING")}
                        </td>
                        <td className="xl:px-6 xl:py-4">
                          <p className="font-semibold text-foreground">
                            {pay.member?.user?.firstName} {pay.member?.user?.lastName}
                          </p>
                          <p className="font-mono-metric text-xs text-muted-foreground">
                            #{pay.member?.memberId || "N/A"}
                          </p>
                        </td>
                        <td className="xl:px-6 xl:py-4">
                          <p className="font-medium text-foreground">{pay.plan?.name || "Membership"}</p>
                          {pay.newExpiryDate && (
                            <p className="font-mono-metric text-xs text-muted-foreground mt-0.5">
                              Valid until {new Date(pay.newExpiryDate).toLocaleDateString("en-IN")}
                            </p>
                          )}
                          {pay.rejectionReason && (
                            <p className="text-[11px] text-[#EF4444] mt-0.5">{pay.rejectionReason}</p>
                          )}
                        </td>
                        <td className="xl:px-6 xl:py-4">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono-metric text-xs font-bold uppercase text-foreground">
                              {pay.method}
                            </span>
                            {pay.upiAccountUsed && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-secondary text-[#F2C14E] border border-border font-mono">
                                {pay.upiAccountUsed}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5">
                            <p className="font-mono-metric text-[11px] text-muted-foreground truncate max-w-[160px]">
                              {refValue || "Counter Settlement"}
                            </p>
                            {refValue && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (!navigator.clipboard?.writeText) {
                                    toast.error("Clipboard unavailable on this device.");
                                    return;
                                  }
                                  navigator.clipboard
                                    .writeText(refValue)
                                    .then(() => toast.success(`Copied ref: ${refValue}`))
                                    .catch(() => toast.error("Unable to copy reference."));
                                }}
                                aria-label={`Copy reference ${refValue}`}
                                className="touch-target text-muted-foreground hover:text-[#F2C14E] rounded-lg"
                              >
                                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </td>
                        <td className={`xl:px-6 xl:py-4 font-mono-metric font-bold ${isSettled ? "text-[#22C55E]" : isAwaitingUtr ? "text-[#FACC15]" : "text-[#EF4444]"}`}>
                          ₹{Number(pay.amount || 0).toLocaleString("en-IN")}
                        </td>
                        <td className="xl:px-6 xl:py-4">
                          <span
                            className={`inline-flex items-center px-3 py-1 rounded-full font-mono-metric text-xs font-bold border ${
                              isSettled
                                ? SEMANTIC_STYLES.success.badge
                                : isAwaitingUtr
                                ? SEMANTIC_STYLES.warning.badge
                                : SEMANTIC_STYLES.danger.badge
                            }`}
                          >
                            {isSettled ? "Captured" : isAwaitingUtr ? "Verify UTR" : pay.status}
                          </span>
                        </td>
                        <td className="xl:px-6 xl:py-4 pt-2 border-t border-border/60 xl:border-t-0 text-right">
                          {isAwaitingUtr ? (
                            <div className="flex flex-wrap items-center justify-start xl:justify-end gap-2">
                              <button
                                type="button"
                                disabled={verifyingPaymentId === pay.id}
                                onClick={() => approveUpiMut.mutate(pay.id)}
                                className="touch-target inline-flex items-center gap-1 rounded-xl border border-[#22C55E]/40 bg-[#22C55E]/15 px-3 text-xs font-bold text-[#22C55E] hover:bg-[#22C55E]/25 transition-colors disabled:opacity-50"
                              >
                                {verifyingPaymentId === pay.id ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                                ) : (
                                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                )}
                                Approve &amp; Activate
                              </button>
                              <button
                                type="button"
                                disabled={verifyingPaymentId === pay.id}
                                onClick={() => {
                                  setRejectTargetId(pay.id);
                                  setRejectReason("Payment not received in UPI / Bank statement");
                                }}
                                className="touch-target inline-flex items-center gap-1 rounded-xl border border-[#EF4444]/40 bg-[#EF4444]/15 px-3 text-xs font-bold text-[#EF4444] hover:bg-[#EF4444]/25 transition-colors disabled:opacity-50"
                              >
                                <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                                Reject
                              </button>
                            </div>
                          ) : isSettled ? (
                            <button
                              type="button"
                              disabled={downloadingReceiptId === pay.id}
                              onClick={() => handleDownloadReceipt(pay.id, pay.invoiceNumber)}
                              className="touch-target inline-flex items-center gap-1.5 rounded-xl border border-[#DBA12C]/40 bg-[#DBA12C]/15 px-3 text-xs font-bold text-[#F2C14E] hover:bg-[#DBA12C]/25 transition-colors disabled:opacity-50"
                              title="Download PDF Receipt"
                            >
                              {downloadingReceiptId === pay.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                              ) : (
                                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                              )}
                              Download Receipt
                            </button>
                          ) : (
                            <span className="text-xs text-muted-foreground">-</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : (
      /* Subscriptions Table (Single-DOM Responsive Cards <xl -> Table >=xl) */
      <div className="glass-panel overflow-hidden">
        <div className="xl:overflow-x-auto custom-scrollbar">
          <table className="block xl:table w-full text-left text-sm">
            <thead className="hidden xl:table-header-group bg-muted/50 border-b border-border text-muted-foreground">
              <tr>
                <th className="px-6 py-4 font-medium">Member</th>
                <th className="px-6 py-4 font-medium">Plan Name</th>
                <th className="px-6 py-4 font-medium">Amount</th>
                <th className="px-6 py-4 font-medium">Start Date</th>
                <th className="px-6 py-4 font-medium">Expiry Date</th>
                <th className="px-6 py-4 font-medium">Payment</th>
                <th className="px-6 py-4 font-medium">Status</th>
                <th className="px-6 py-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="flex flex-col gap-3 p-3 xl:p-0 xl:table-row-group xl:divide-y xl:divide-border">
              {loadingSubs && (
                <tr className="block xl:table-row">
                  <td colSpan={8} className="block xl:table-cell px-6 py-12 text-center">
                    <Loader2 className="w-8 h-8 animate-spin text-brand-gold mx-auto mb-4" />
                  </td>
                </tr>
              )}

              {subsError && (
                <tr className="block xl:table-row">
                  <td colSpan={8} className="block xl:table-cell px-6 py-12 text-center text-muted-foreground">
                    Failed to load subscription records. Please refresh or sign in again.
                  </td>
                </tr>
              )}

              {!loadingSubs && !subsError && subscriptions.length === 0 && (
                <tr className="block xl:table-row">
                  <td colSpan={8} className="block xl:table-cell px-6 py-12 text-center text-muted-foreground">
                    No active subscriptions found.
                  </td>
                </tr>
              )}

              {!loadingSubs && subscriptions.length > 0 && filteredSubscriptions.length === 0 && (
                <tr className="block xl:table-row">
                  <td colSpan={8} className="block xl:table-cell px-6 py-12 text-center text-muted-foreground">
                    <p className="text-base font-semibold mb-1 text-foreground">No matching subscriptions found</p>
                    <p className="text-xs mb-3 text-muted-foreground">Try adjusting your search query or filter criteria.</p>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery("");
                        setStatusFilter("All Status");
                        setPaymentFilter("All Payments");
                      }}
                      className="touch-target px-4 rounded-lg border border-brand-gold text-brand-gold hover:bg-brand-gold/10 text-xs font-semibold transition-colors focus-gold"
                    >
                      Clear Filters
                    </button>
                  </td>
                </tr>
              )}

              {filteredSubscriptions.map((sub: any, i: number) => {
                const subSemantic = getMembershipSemantic(sub);
                const subToneStyle = SEMANTIC_STYLES[subSemantic.tone];
                const isPending = sub.paymentStatus === "PENDING";
                const isPaid = !isPending;
                const hasBalanceDue = isPending;
                const effectiveBalance = isPending
                  ? Number(sub.balanceAmount || 0) > 0
                    ? Number(sub.balanceAmount)
                    : Number(sub.plan?.price || 0)
                  : 0;

                return (
                  <motion.tr 
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: Math.min(i, 8) * 0.02 }}
                    key={sub.id} 
                    className="flex flex-col gap-2.5 rounded-2xl border border-border bg-secondary/20 p-4 xl:table-row xl:rounded-none xl:border-0 xl:bg-transparent xl:p-0 hover:bg-muted/50 transition-colors"
                  >
                    <td className="xl:px-6 xl:py-4 font-medium">
                      <div className="flex items-center gap-3">
                        <div className="w-8 h-8 rounded-full bg-brand-gold/10 text-brand-gold flex items-center justify-center font-bold text-xs border border-brand-gold/20 shrink-0">
                          {sub.member?.user?.firstName?.charAt(0)}{sub.member?.user?.lastName?.charAt(0)}
                        </div>
                        <div className="min-w-0">
                          <p className="text-foreground truncate">{sub.member?.user?.firstName} {sub.member?.user?.lastName}</p>
                          <p className="text-brand-gold text-xs font-mono-metric">{sub.member?.memberId}</p>
                        </div>
                      </div>
                    </td>
                    <td className="xl:px-6 xl:py-4 text-foreground font-medium">{sub.plan?.name}</td>
                    <td className="xl:px-6 xl:py-4 font-mono-metric font-bold">
                      <span className={isPaid ? "text-[#22C55E]" : "text-[#EF4444]"}>
                        ₹{sub.plan?.price}
                      </span>
                    </td>
                    <td className="xl:px-6 xl:py-4 text-muted-foreground">
                      <div className="flex items-center gap-2 text-xs xl:text-sm">
                        <CalendarIcon className="w-4 h-4 text-muted-foreground shrink-0" aria-hidden="true" />
                        <span>Start: {new Date(sub.startDate).toLocaleDateString()}</span>
                      </div>
                    </td>
                    <td className={`xl:px-6 xl:py-4 font-medium text-xs xl:text-sm ${
                      subSemantic.tone === "warning"
                        ? "text-[#FACC15]"
                        : subSemantic.tone === "danger"
                        ? "text-[#EF4444]"
                        : "text-foreground"
                    }`}>
                      <span className="xl:hidden text-muted-foreground font-normal">Expires: </span>
                      {new Date(sub.endDate).toLocaleDateString()}
                    </td>
                    <td className="xl:px-6 xl:py-4">
                      <div className="flex flex-wrap items-center xl:flex-col xl:items-start gap-2 xl:gap-1">
                        <span
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border ${
                            !hasBalanceDue
                              ? SEMANTIC_STYLES.success.badge
                              : SEMANTIC_STYLES.danger.badge
                          }`}
                        >
                          {sub.paymentStatus || 'PAID'}
                        </span>
                        {sub.paymentMethod && (
                          <span className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider pl-1">
                            Via {sub.paymentMethod.replace('_', ' ')}
                          </span>
                        )}
                        {hasBalanceDue && effectiveBalance > 0 && (
                          <span className="text-[11px] text-[#EF4444] font-bold uppercase tracking-wider pl-1 mt-1">
                            Bal: ₹{effectiveBalance}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="xl:px-6 xl:py-4">
                      <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border ${subToneStyle.badge}`}>
                        {subSemantic.tone === "success" && <CheckCircle2 className="w-3 h-3" aria-hidden="true" />}
                        {subSemantic.label}
                      </span>
                    </td>
                    <td className="xl:px-6 xl:py-4 pt-2 border-t border-border/60 xl:border-t-0 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button 
                          type="button"
                          onClick={() => handleEdit(sub)}
                          className="touch-target text-muted-foreground hover:text-brand-gold transition-colors rounded-xl hover:bg-brand-gold/10 focus-gold"
                          title="Edit Subscription"
                          aria-label={`Edit subscription for ${sub.member?.user?.firstName || "member"}`}
                        >
                          <Edit2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                        {canDelete && (
                          <button 
                            type="button"
                            onClick={() => handleDelete(sub.id)}
                            className="touch-target text-muted-foreground hover:text-foreground transition-colors rounded-xl hover:bg-secondary focus-gold"
                            title="Delete Subscription"
                            aria-label={`Delete subscription for ${sub.member?.user?.firstName || "member"}`}
                          >
                            <Trash2 className="w-4 h-4" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </td>
                  </motion.tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {/* Assign Plan Modal */}
      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 safe-modal">
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              exit={{ opacity: 0 }}
              onClick={() => setIsModalOpen(false)}
              className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            />
            
            <motion.div 
              role="dialog"
              aria-modal="true"
              aria-label={modalMode === "ASSIGN" ? "Assign Subscription" : "Edit Subscription"}
              initial={{ opacity: 0, scale: 0.95, y: 20 }} 
              animate={{ opacity: 1, scale: 1, y: 0 }} 
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-[calc(100%-1.5rem)] sm:w-full max-w-lg apple-glass-elevated p-5 sm:p-8 rounded-3xl shadow-2xl max-h-[90dvh] overflow-y-auto overscroll-contain"
            >
              <div className="flex items-center justify-between gap-3 mb-6">
                <h2 className="text-xl sm:text-2xl font-bold text-[color:var(--brand-accent-text)]">
                  {modalMode === "ASSIGN" ? "Assign Subscription" : "Edit Subscription"}
                </h2>
                <button 
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  aria-label="Close modal"
                  className="shrink-0 min-w-[44px] min-h-[44px] flex items-center justify-center text-muted-foreground hover:text-foreground rounded-full hover:bg-foreground/10 transition-colors focus-gold"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {modalError && (
                <div role="alert" className="mb-4 p-3 rounded-xl bg-foreground/[0.08] border border-foreground/25 text-foreground text-sm">
                  {modalError}
                </div>
              )}
              
              <form onSubmit={handleSubmit} className="space-y-6">
                <div className="space-y-2">
                  <label className="text-sm font-medium text-muted-foreground">Select Member</label>
                  <div className="relative">
                    <select 
                      required 
                      disabled={modalMode === "EDIT"}
                      name="memberId" 
                      value={formData.memberId} 
                      onChange={e => setFormData(p => ({...p, memberId: e.target.value}))} 
                      className="w-full bg-card/50 border border-border rounded-xl pl-4 pr-10 py-3 text-foreground focus-gold appearance-none disabled:opacity-50"
                    >
                      <option value="" disabled>-- Select a member --</option>
                      {members.filter((m: any) => Boolean(m.memberProfile?.id)).map((m: any) => (
                        <option key={m.memberProfile.id} value={m.memberProfile.id}>
                          {m.memberProfile.memberId} - {m.firstName} {m.lastName}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-4 h-4 text-muted-foreground pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  </div>
                </div>
                
                <div className="space-y-2">
                  <label className="text-sm font-medium text-muted-foreground">Select Plan</label>
                  <div className="relative">
                    <select 
                      required 
                      name="planId" 
                      value={formData.planId} 
                      onChange={e => handlePlanOrDateChange('planId', e.target.value)} 
                      className="w-full bg-card/50 border border-border rounded-xl pl-4 pr-10 py-3 text-foreground focus-gold appearance-none"
                    >
                      <option value="" disabled>-- Select a plan --</option>
                      {plans.map((p: any) => (
                        <option key={p.id} value={p.id}>
                          {p.name} (₹{p.price} for {p.durationDays} days)
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-4 h-4 text-muted-foreground pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  </div>
                </div>
                
                <div className="space-y-2">
                  <label className="text-sm font-medium text-muted-foreground">Start Date</label>
                  <input 
                    required 
                    type="date" 
                    name="startDate" 
                    value={formData.startDate} 
                    onChange={e => handlePlanOrDateChange('startDate', e.target.value)} 
                    className="w-full bg-card/50 border border-border rounded-xl px-4 py-3 text-foreground focus-gold" 
                  />
                  <p className="text-xs text-muted-foreground mt-1">Expiry date will be calculated automatically based on the plan&apos;s duration.</p>
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium text-muted-foreground">Subscription Status</label>
                  <div className="relative">
                    <select 
                      required 
                      name="status" 
                      value={formData.status} 
                      onChange={e => setFormData(p => ({...p, status: e.target.value}))} 
                      className="w-full bg-card/50 border border-border rounded-xl pl-4 pr-10 py-3 text-foreground focus-gold appearance-none"
                    >
                      <option value="ACTIVE">ACTIVE</option>
                      <option value="EXPIRED">EXPIRED</option>
                      <option value="CANCELLED">CANCELLED</option>
                      <option value="FROZEN">FROZEN</option>
                    </select>
                    <ChevronDown className="w-4 h-4 text-muted-foreground pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium text-muted-foreground">Payment Status</label>
                  <div className="relative">
                    <select 
                      required 
                      name="paymentStatus" 
                      value={formData.paymentStatus} 
                      onChange={e => setFormData(p => ({...p, paymentStatus: e.target.value}))} 
                      className="w-full bg-card/50 border border-border rounded-xl pl-4 pr-10 py-3 text-foreground focus-gold appearance-none"
                    >
                      <option value="PAID">PAID</option>
                      <option value="PENDING">PENDING</option>
                    </select>
                    <ChevronDown className="w-4 h-4 text-muted-foreground pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium text-muted-foreground">Payment Method</label>
                  <div className="relative">
                    <select 
                      required 
                      name="paymentMethod" 
                      value={formData.paymentMethod} 
                      onChange={e => setFormData(p => ({...p, paymentMethod: e.target.value}))} 
                      className="w-full bg-card/50 border border-border rounded-xl pl-4 pr-10 py-3 text-foreground focus-gold appearance-none"
                    >
                      <option value="CASH">Cash</option>
                      <option value="UPI">UPI</option>
                      <option value="CREDIT_CARD">Credit Card</option>
                      <option value="DEBIT_CARD">Debit Card</option>
                      <option value="BANK_TRANSFER">Bank Transfer</option>
                    </select>
                    <ChevronDown className="w-4 h-4 text-muted-foreground pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  </div>
                </div>

                {formData.paymentStatus === 'PENDING' && (
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-muted-foreground">Balance Amount (₹)</label>
                    <input 
                      required 
                      type="number"
                      min="0"
                      name="balanceAmount" 
                      value={formData.balanceAmount} 
                      onChange={e => setFormData(p => ({...p, balanceAmount: e.target.value}))} 
                      className="w-full bg-card/50 border border-border rounded-xl px-4 py-3 text-foreground focus:border-brand-gold/50 outline-none"
                      placeholder="Enter pending balance amount"
                    />
                  </div>
                )}

                <div className="pt-4 border-t border-border flex flex-col sm:flex-row justify-end gap-3">
                  <button type="button" onClick={() => setIsModalOpen(false)} className="w-full sm:w-auto px-5 py-3 rounded-xl font-medium text-foreground hover:bg-white/5 transition-colors order-2 sm:order-1 border border-border sm:border-transparent">
                    Cancel
                  </button>
                  <button type="submit" disabled={mutation.isPending || updateMut.isPending} className="w-full sm:w-auto flex items-center justify-center gap-2 px-6 py-3 rounded-xl text-[#0A0A0C] bg-[#DBA12C] hover:bg-[#F2C14E] font-bold transition-surface gold-glow-sm disabled:opacity-50 order-1 sm:order-2 focus-gold">
                    {(mutation.isPending || updateMut.isPending) ? <Loader2 className="w-4 h-4 animate-spin" /> : (modalMode === "ASSIGN" ? <Plus className="w-4 h-4" /> : <Save className="w-4 h-4" />)}
                    {modalMode === "ASSIGN" ? "Assign Plan" : "Save Changes"}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <PaymentDetailsModal
        isOpen={activeDetailsModal !== null}
        onClose={() => setActiveDetailsModal(null)}
        type={activeDetailsModal}
        subscriptions={subscriptions}
      />

      {/* Reject UPI Submission Dialog */}
      <AnimatePresence>
        {rejectTargetId && (
          <div className="fixed inset-0 z-[105] flex items-center justify-center p-4 safe-modal">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setRejectTargetId(null)}
              className="absolute inset-0 bg-black/80 backdrop-blur-sm"
            />
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Reject UPI Submission"
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              className="relative w-full max-w-md apple-glass-elevated p-6 rounded-3xl shadow-2xl space-y-4"
            >
              <h3 className="text-lg font-bold text-[#EF4444]">Reject UPI Payment Claim</h3>
              <p className="text-xs text-muted-foreground">
                Provide a brief reason (visible in the member&apos;s record &amp; audit trail).
              </p>
              <input
                type="text"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Reason for rejection"
                className="w-full bg-card/60 border border-border rounded-xl px-4 py-2.5 text-sm text-foreground focus-gold outline-none"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRejectTargetId(null)}
                  className="px-4 py-2 rounded-xl border border-border text-xs font-semibold text-foreground hover:bg-muted"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={rejectUpiMut.isPending || rejectReason.trim().length < 3}
                  onClick={() =>
                    rejectUpiMut.mutate({ paymentId: rejectTargetId, reason: rejectReason.trim() })
                  }
                  className="px-4 py-2 rounded-xl bg-[#EF4444] text-white text-xs font-bold hover:opacity-90 disabled:opacity-50"
                >
                  Confirm Reject
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function PaymentsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-[50vh]">
          <Loader2 className="w-8 h-8 animate-spin text-[#DBA12C]" aria-hidden="true" />
        </div>
      }
    >
      <PaymentsPageContent />
    </Suspense>
  );
}
