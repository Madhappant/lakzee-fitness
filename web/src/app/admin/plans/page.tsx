/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { fetchAdminPlans, createPlan, updatePlan, deletePlan } from "@/lib/api/plans";
import { useBranchScope } from "@/lib/branch-context";
import { SEMANTIC_STYLES } from "@/lib/semantic-colors";
import { Plus, X, Check, Loader2, DollarSign, Edit2, Trash2, Save, EyeOff, Power } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";

type PlanStatusFilter = "ALL" | "ACTIVE" | "INACTIVE";

export default function PlansPage() {
  const queryClient = useQueryClient();
  const { activeBranchId } = useBranchScope();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"ADD" | "EDIT">("ADD");
  const [selectedPlanId, setSelectedPlanId] = useState<string | null>(null);
  const [modalError, setModalError] = useState("");
  const [statusFilter, setStatusFilter] = useState<PlanStatusFilter>("ALL");
  const [togglingPlanId, setTogglingPlanId] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    name: "",
    description: "",
    price: "",
    durationDays: "30",
    isActive: true,
  });

  const { data, isLoading } = useQuery({
    queryKey: ["adminPlans", activeBranchId],
    queryFn: fetchAdminPlans,
  });
  const plans = useMemo(() => data?.data || [], [data?.data]);
  const activeCount = useMemo(() => plans.filter((p: any) => p.isActive).length, [plans]);
  const inactiveCount = plans.length - activeCount;
  const filteredPlans = useMemo(() => {
    if (statusFilter === "ACTIVE") return plans.filter((p: any) => p.isActive);
    if (statusFilter === "INACTIVE") return plans.filter((p: any) => !p.isActive);
    return plans;
  }, [plans, statusFilter]);

  const invalidatePlanQueries = () => {
    queryClient.invalidateQueries({ queryKey: ["adminPlans"] });
    queryClient.invalidateQueries({ queryKey: ["plans"] });
    queryClient.invalidateQueries({ queryKey: ["dashboardStats"] });
  };

  const mutation = useMutation({
    mutationFn: createPlan,
    onSuccess: () => {
      invalidatePlanQueries();
      toast.success("Plan created successfully!");
      setIsModalOpen(false);
      setModalError("");
      setFormData({ name: "", description: "", price: "", durationDays: "30", isActive: true });
    },
    onError: (err: any) => {
      const msg = err.message || "Failed to create plan";
      setModalError(msg);
      toast.error(msg);
    },
  });

  const updateMut = useMutation({
    mutationFn: (data: any) => updatePlan(selectedPlanId!, data),
    onSuccess: () => {
      invalidatePlanQueries();
      toast.success("Plan updated successfully!");
      setIsModalOpen(false);
      setModalError("");
      setFormData({ name: "", description: "", price: "", durationDays: "30", isActive: true });
    },
    onError: (err: any) => {
      const msg = err.message || "Failed to update plan";
      setModalError(msg);
      toast.error(msg);
    },
  });

  const toggleStatusMut = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      updatePlan(id, { isActive }),
    onMutate: ({ id }) => {
      setTogglingPlanId(id);
    },
    onSuccess: (_, variables) => {
      invalidatePlanQueries();
      toast.success(
        variables.isActive
          ? "Plan marked Active (visible to members)"
          : "Plan marked Inactive (hidden from members)"
      );
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to update plan status");
    },
    onSettled: () => {
      setTogglingPlanId(null);
    },
  });

  const deleteMut = useMutation({
    mutationFn: deletePlan,
    onSuccess: () => {
      invalidatePlanQueries();
      toast.success("Plan set to Inactive and hidden from members.");
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to deactivate plan");
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setModalError("");
    const parsedPrice = parseFloat(formData.price);
    const parsedDays = parseInt(formData.durationDays, 10);
    if (isNaN(parsedPrice) || parsedPrice < 0 || isNaN(parsedDays) || parsedDays < 1) {
      setModalError("Please enter valid price (>= 0) and duration (>= 1 day).");
      return;
    }
    const dataToSubmit = {
      ...formData,
      price: parsedPrice,
      durationDays: parsedDays,
    };
    if (modalMode === "EDIT") {
      updateMut.mutate(dataToSubmit);
    } else {
      mutation.mutate(dataToSubmit);
    }
  };

  const handleEdit = (plan: any) => {
    setModalError("");
    setModalMode("EDIT");
    setSelectedPlanId(plan.id);
    setFormData({
      name: plan.name,
      description: plan.description || "",
      price: plan.price.toString(),
      durationDays: plan.durationDays.toString(),
      isActive: Boolean(plan.isActive),
    });
    setIsModalOpen(true);
  };

  const handleDelete = (id: string) => {
    if (window.confirm("Set this plan to Inactive? Inactive plans are hidden from members.")) {
      deleteMut.mutate(id);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold mb-1">Membership Plans</h1>
          <p className="text-muted-foreground text-sm md:text-base">Configure subscription packages, Active/Inactive visibility, and pricing tiers.</p>
        </div>
        <button 
          onClick={() => {
            setModalError("");
            setModalMode("ADD");
            setFormData({ name: "", description: "", price: "", durationDays: "30", isActive: true });
            setIsModalOpen(true);
          }}
          className="touch-target gap-2 px-6 rounded-xl text-[#0A0A0C] bg-[#DBA12C] hover:bg-[#F2C14E] font-bold transition-surface gold-glow-sm focus-gold"
          aria-label="Create new membership plan"
        >
          <Plus className="w-5 h-5" aria-hidden="true" /> Create New Plan
        </button>
      </div>

      {/* Status Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Filter plans by status">
        {(
          [
            { key: "ALL", label: "All Plans", count: plans.length },
            { key: "ACTIVE", label: "Active", count: activeCount },
            { key: "INACTIVE", label: "Inactive", count: inactiveCount },
          ] as const
        ).map((tab) => {
          const isSelected = statusFilter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setStatusFilter(tab.key)}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold border transition-surface focus-gold inline-flex items-center gap-2 cursor-pointer ${
                isSelected
                  ? "bg-brand-gold/15 border-brand-gold/45 text-brand-gold"
                  : "bg-card/60 border-border text-muted-foreground hover:text-foreground hover:border-foreground/20"
              }`}
            >
              <span>{tab.label}</span>
              <span className="px-2 py-0.5 rounded-full text-xs bg-background/70 border border-border/70">
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="w-8 h-8 animate-spin text-brand-gold" />
        </div>
      ) : filteredPlans.length === 0 ? (
        <div className="glass-panel p-10 text-center space-y-2">
          <p className="text-lg font-semibold text-foreground">
            {statusFilter === "INACTIVE"
              ? "No Inactive plans"
              : statusFilter === "ACTIVE"
                ? "No Active plans"
                : "No membership plans yet"}
          </p>
          <p className="text-sm text-muted-foreground">
            {statusFilter === "INACTIVE"
              ? "Plans marked Inactive stay hidden from members and appear here when paused."
              : "Create a membership plan to make it available for subscriptions."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {filteredPlans.map((plan: any, i: number) => (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.05 }}
              key={plan.id}
              className={`glass-panel p-8 relative overflow-hidden group transition-colors ${
                plan.isActive ? "hover:border-brand-gold/50" : "opacity-85 border-border/80"
              }`}
            >
              <div className="absolute top-3.5 right-3.5 flex items-center gap-1.5 z-10">
                <button 
                  type="button"
                  onClick={() => handleEdit(plan)} 
                  className="touch-target flex items-center justify-center bg-card/90 border border-border/80 shadow-sm hover:border-brand-gold/50 hover:bg-brand-gold/20 text-foreground/80 hover:text-brand-gold rounded-xl backdrop-blur-md transition-surface cursor-pointer focus-gold" 
                  title="Edit Plan"
                  aria-label={`Edit ${plan.name} plan`}
                >
                  <Edit2 className="w-4 h-4" aria-hidden="true" />
                </button>
                {plan.isActive && (
                  <button 
                    type="button"
                    onClick={() => handleDelete(plan.id)} 
                    className="touch-target flex items-center justify-center bg-card/90 border border-border/80 shadow-sm hover:border-foreground/40 hover:bg-foreground/10 text-foreground/80 hover:text-foreground rounded-xl backdrop-blur-md transition-surface cursor-pointer focus-gold" 
                    title="Deactivate Plan"
                    aria-label={`Deactivate ${plan.name} plan`}
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </div>
              <div className="absolute top-0 right-0 p-4 opacity-10 group-hover:opacity-5 transition-opacity pointer-events-none">
                <DollarSign className="w-24 h-24 text-brand-gold transform rotate-12" />
              </div>
              
              <h3 className="text-2xl font-bold mb-2 pr-20 text-foreground">{plan.name}</h3>
              <p className="text-muted-foreground text-sm mb-6 min-h-[40px]">{plan.description}</p>
              
              <div className="flex items-baseline gap-1 mb-8">
                <span className="text-4xl font-extrabold text-brand-gold">₹{plan.price}</span>
                <span className="text-muted-foreground font-medium">/ {plan.durationDays} days</span>
              </div>

              <ul className="space-y-4 mb-8">
                <li className="flex items-center gap-3 text-sm text-muted-foreground">
                  <div className="w-5 h-5 rounded-full bg-brand-gold/20 flex items-center justify-center">
                    <Check className="w-3 h-3 text-brand-gold" />
                  </div>
                  Full gym access
                </li>
                {!plan.isActive && (
                  <li className="flex items-center gap-2 text-xs text-muted-foreground">
                    <EyeOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    Hidden from members &amp; renewals
                  </li>
                )}
              </ul>
              
              <div className="pt-4 border-t border-border flex items-center justify-between gap-3">
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${
                    plan.isActive ? SEMANTIC_STYLES.success.badge : SEMANTIC_STYLES.neutral.badge
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      plan.isActive ? SEMANTIC_STYLES.success.dot : SEMANTIC_STYLES.neutral.dot
                    }`}
                  />
                  {plan.isActive ? "Active" : "Inactive"}
                </span>

                <button
                  type="button"
                  disabled={togglingPlanId === plan.id}
                  onClick={() => toggleStatusMut.mutate({ id: plan.id, isActive: !plan.isActive })}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold border border-border bg-card/70 hover:bg-secondary text-foreground inline-flex items-center gap-1.5 transition-surface cursor-pointer focus-gold disabled:opacity-50"
                  aria-label={`Set ${plan.name} plan ${plan.isActive ? "Inactive" : "Active"}`}
                >
                  {togglingPlanId === plan.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Power className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  {plan.isActive ? "Set Inactive" : "Set Active"}
                </button>
              </div>
            </motion.div>
          ))}
        </div>
      )}

      {/* Custom Modal */}
      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              exit={{ opacity: 0 }}
              onClick={() => setIsModalOpen(false)}
              className="absolute inset-0 bg-[#0A0A0C]/75 backdrop-blur-md"
            />
            
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 20 }} 
              animate={{ opacity: 1, scale: 1, y: 0 }} 
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-[calc(100%-1.5rem)] sm:w-full max-w-lg apple-glass-elevated p-5 sm:p-8 rounded-3xl shadow-2xl max-h-[90dvh] overflow-y-auto overscroll-contain"
            >
              <button 
                onClick={() => setIsModalOpen(false)}
                className="absolute top-4 right-4 min-w-[44px] min-h-[44px] flex items-center justify-center text-muted-foreground hover:text-foreground rounded-full hover:bg-foreground/10 transition-colors focus-gold"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>

              <h2 className="text-2xl font-bold mb-6 text-brand-gold">
                {modalMode === "ADD" ? "Create Plan" : "Edit Plan"}
              </h2>

              {modalError && (
                <div role="alert" className="mb-4 p-3 rounded-xl bg-foreground/[0.08] border border-foreground/25 text-foreground text-sm">
                  {modalError}
                </div>
              )}
              
              <form onSubmit={handleSubmit} className="space-y-6">
                <div className="space-y-2">
                  <label htmlFor="plan-name-input" className="text-sm font-medium text-muted-foreground">Plan Name</label>
                  <input id="plan-name-input" required name="name" value={formData.name} onChange={e => setFormData(p => ({...p, name: e.target.value}))} className="w-full bg-card/50 border border-border rounded-xl px-4 py-3 text-foreground focus-gold" placeholder="e.g. Premium Annual" />
                </div>
                
                <div className="space-y-2">
                  <label htmlFor="plan-desc-input" className="text-sm font-medium text-muted-foreground">Description</label>
                  <textarea id="plan-desc-input" name="description" value={formData.description} onChange={e => setFormData(p => ({...p, description: e.target.value}))} className="w-full bg-card/50 border border-border rounded-xl px-4 py-3 text-foreground focus-gold resize-none" rows={2} placeholder="Brief description of perks..." />
                </div>
                
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label htmlFor="plan-price-input" className="text-sm font-medium text-muted-foreground">Price (₹)</label>
                    <input id="plan-price-input" required type="number" step="0.01" name="price" value={formData.price} onChange={e => setFormData(p => ({...p, price: e.target.value}))} className="w-full bg-card/50 border border-border rounded-xl px-4 py-3 text-foreground focus-gold" placeholder="0.00" />
                  </div>
                  <div className="space-y-2">
                    <label htmlFor="plan-duration-input" className="text-sm font-medium text-muted-foreground">Duration (Days)</label>
                    <input id="plan-duration-input" required type="number" name="durationDays" value={formData.durationDays} onChange={e => setFormData(p => ({...p, durationDays: e.target.value}))} className="w-full bg-card/50 border border-border rounded-xl px-4 py-3 text-foreground focus-gold" />
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="block text-sm font-medium text-muted-foreground">Plan Status</span>
                  <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Plan status">
                    <button
                      type="button"
                      role="radio"
                      aria-checked={formData.isActive}
                      onClick={() => setFormData(p => ({ ...p, isActive: true }))}
                      className={`min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-semibold border transition-surface focus-gold cursor-pointer ${
                        formData.isActive
                          ? SEMANTIC_STYLES.success.badge
                          : "bg-card/50 border-border text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      Active
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={!formData.isActive}
                      onClick={() => setFormData(p => ({ ...p, isActive: false }))}
                      className={`min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-semibold border transition-surface focus-gold cursor-pointer ${
                        !formData.isActive
                          ? "bg-foreground/15 border-foreground/30 text-foreground"
                          : "bg-card/50 border-border text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      Inactive
                    </button>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {formData.isActive
                      ? "Active plans are visible to members for purchases and renewals."
                      : "Inactive plans are hidden from members and public checkout."}
                  </p>
                </div>

                <div className="pt-4 border-t border-border flex justify-end gap-3">
                  <button type="button" onClick={() => setIsModalOpen(false)} className="px-5 py-2.5 min-h-[44px] rounded-xl font-medium text-foreground hover:bg-secondary transition-colors focus-gold">
                    Cancel
                  </button>
                  <button type="submit" disabled={mutation.isPending || updateMut.isPending} className="flex items-center gap-2 px-6 py-2.5 rounded-xl text-[#0A0A0C] bg-[#DBA12C] hover:bg-[#F2C14E] font-bold transition-surface gold-glow-sm disabled:opacity-50">
                    {(mutation.isPending || updateMut.isPending) ? <Loader2 className="w-4 h-4 animate-spin" /> : (modalMode === "ADD" ? <Plus className="w-4 h-4" /> : <Save className="w-4 h-4" />)}
                    {modalMode === "ADD" ? "Save Plan" : "Save Changes"}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
