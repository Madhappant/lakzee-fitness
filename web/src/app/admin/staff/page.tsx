/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { fetchStaff, assignRole, revokeRole } from "@/lib/api/staff";
import { useBranchScope } from "@/lib/branch-context";
import { ShieldCheck, Loader2, UserMinus, ChevronDown, AlertTriangle } from "lucide-react";
import { toast } from "sonner";

const ROLE_LABELS: Record<string, string> = {
  RECEPTIONIST: "Receptionist",
  TRAINER: "Trainer",
  STAFF: "Staff",
  BRANCH_ADMIN: "Branch Admin",
  ADMIN: "Admin",
  SUPER_ADMIN: "Super Admin",
};

function formatRoleDate(raw: string | null | undefined): string {
  if (!raw) return "—";
  const d = new Date(raw);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("en-IN");
}

export default function StaffPage() {
  const queryClient = useQueryClient();
  const { activeBranchId } = useBranchScope();
  const [formData, setFormData] = useState({ userId: "", role: "RECEPTIONIST" });
  const [confirmRevokeUser, setConfirmRevokeUser] = useState<any | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["staff", activeBranchId],
    queryFn: fetchStaff,
    placeholderData: keepPreviousData,
  });
  const staff = data?.data || [];

  const assignMutation = useMutation({
    mutationFn: () => assignRole(formData.userId, formData.role),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["staff"] });
      setFormData({ userId: "", role: "RECEPTIONIST" });
      toast.success("Role assigned successfully.");
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to assign role. Ensure the ID is correct.");
    },
  });

  const revokeMutation = useMutation({
    mutationFn: revokeRole,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["staff"] });
      setConfirmRevokeUser(null);
      toast.success("Staff role revoked.");
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to revoke staff role.");
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.userId.trim()) return;
    assignMutation.mutate();
  };

  return (
    <div className="space-y-8 max-w-5xl mx-auto pb-12">
      <div>
        <h1 className="text-3xl font-bold mb-2">Staff &amp; Roles</h1>
        <p className="text-muted-foreground">
          Assign roles to users. Ask each staff member to sign up first, then paste their UUID or Lakzee ID (LZ-XXXX) from their Profile page.
        </p>
      </div>

      {/* Assignment Form */}
      <form onSubmit={handleSubmit} className="glass-panel p-6 border border-border space-y-6">
        <div className="space-y-2">
          <label htmlFor="staff-user-id" className="text-sm font-medium text-muted-foreground">
            User UUID or Lakzee ID
          </label>
          <input
            id="staff-user-id"
            required
            value={formData.userId}
            onChange={(e) => setFormData((prev) => ({ ...prev, userId: e.target.value }))}
            placeholder="e.g. 8b8d... or LZ-1234"
            className="w-full bg-card/50 border border-border rounded-lg px-4 py-3 text-foreground focus-gold font-mono transition-surface"
          />
        </div>

        <div className="space-y-2">
          <label htmlFor="staff-role-select" className="text-sm font-medium text-muted-foreground">
            Role
          </label>
          <div className="relative">
            <select
              id="staff-role-select"
              value={formData.role}
              onChange={(e) => setFormData((prev) => ({ ...prev, role: e.target.value }))}
              className="w-full bg-card/50 border border-border rounded-lg pl-4 pr-10 py-3 text-foreground focus-gold appearance-none transition-surface"
            >
              <option value="RECEPTIONIST">Receptionist</option>
              <option value="TRAINER">Trainer</option>
              <option value="STAFF">Staff</option>
              <option value="BRANCH_ADMIN">Branch Admin</option>
              <option value="ADMIN">Admin</option>
              <option value="SUPER_ADMIN">Super Admin</option>
            </select>
            <ChevronDown className="w-4 h-4 text-muted-foreground pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
          </div>
        </div>

        <button
          type="submit"
          disabled={assignMutation.isPending}
          className="w-full min-h-[48px] flex items-center justify-center gap-2 px-6 py-3 rounded-xl text-[#0A0A0C] bg-[#DBA12C] hover:bg-[#F2C14E] font-bold active:scale-[0.98] transition-surface disabled:opacity-50 focus-gold gold-glow-sm touch-target"
        >
          {assignMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
          Assign Role
        </button>
      </form>

      {/* Staff Table */}
      <div className="glass-panel overflow-hidden border border-border">
        <div className="lg:overflow-x-auto custom-scrollbar">
          <table className="block lg:table w-full text-left text-sm">
            <thead className="hidden lg:table-header-group bg-muted/50 border-b border-border text-muted-foreground">
              <tr>
                <th className="px-6 py-4 font-medium">Staff Member</th>
                <th className="px-6 py-4 font-medium">Role</th>
                <th className="px-6 py-4 font-medium">Assigned</th>
                <th className="px-6 py-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="flex flex-col gap-3 p-3 lg:p-0 lg:table-row-group lg:divide-y lg:divide-border">
              {isLoading && (
                <tr className="block lg:table-row">
                  <td colSpan={4} className="block lg:table-cell px-6 py-12 text-center">
                    <Loader2 className="w-6 h-6 animate-spin text-[color:var(--brand-accent-text)] mx-auto" />
                  </td>
                </tr>
              )}
              {isError && (
                <tr className="block lg:table-row">
                  <td colSpan={4} className="block lg:table-cell px-6 py-10 text-center space-y-3">
                    <p className="text-sm text-[color:var(--sem-danger-text)] flex items-center justify-center gap-2">
                      <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                      Failed to load staff accounts.
                    </p>
                    <button
                      type="button"
                      onClick={() => void refetch()}
                      className="touch-target px-4 rounded-xl border border-border bg-secondary text-foreground text-xs font-semibold hover:border-[#DBA12C]/50 focus-gold"
                    >
                      Retry
                    </button>
                  </td>
                </tr>
              )}
              {!isLoading && !isError && staff.length === 0 && (
                <tr className="block lg:table-row">
                  <td colSpan={4} className="block lg:table-cell px-6 py-12 text-center text-muted-foreground">
                    No staff roles assigned yet.
                  </td>
                </tr>
              )}
              {staff.map((user: any) => {
                const displayName = [user.firstName, user.lastName].filter(Boolean).join(" ").trim();
                const roleLabel = ROLE_LABELS[user.role] || user.role;
                return (
                  <tr
                    key={user.id}
                    className="flex flex-col gap-2.5 rounded-2xl border border-border bg-secondary/20 p-4 lg:table-row lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0 hover:bg-muted/50 transition-colors group"
                  >
                    <td className="lg:px-6 lg:py-4">
                      <div className="font-semibold text-foreground">{displayName || "Staff Account"}</div>
                      {user.email && (
                        <div className="text-xs text-muted-foreground">{user.email}</div>
                      )}
                      <div className="font-mono text-[11px] text-muted-foreground/80 break-all lg:break-normal mt-0.5">
                        {user.id}
                      </div>
                    </td>
                    <td className="lg:px-6 lg:py-4">
                      <span className="inline-flex px-3 py-1 rounded-full text-xs font-semibold bg-[#DBA12C]/15 text-[color:var(--brand-accent-text)] border border-[#DBA12C]/30">
                        {roleLabel}
                      </span>
                    </td>
                    <td className="lg:px-6 lg:py-4 text-muted-foreground">
                      {formatRoleDate(user.roleAssignedAt || user.updatedAt)}
                    </td>
                    <td className="lg:px-6 lg:py-4 pt-2 border-t border-border/60 lg:border-t-0 text-right">
                      <button
                        type="button"
                        onClick={() => setConfirmRevokeUser(user)}
                        className="touch-target inline-flex items-center gap-2 px-4 rounded-xl text-muted-foreground hover:text-[color:var(--sem-danger-text)] hover:bg-[var(--sem-danger-bg)] active:scale-[0.98] transition-colors focus-gold"
                        aria-label={`Revoke role for ${displayName || user.email || user.id}`}
                      >
                        <UserMinus className="w-4 h-4" aria-hidden="true" /> Revoke
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {confirmRevokeUser && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm role revocation"
        >
          <div className="apple-glass-elevated rounded-2xl max-w-md w-full p-6 space-y-4">
            <h2 className="text-lg font-bold text-foreground">Revoke Staff Role?</h2>
            <p className="text-sm text-muted-foreground">
              This will downgrade{" "}
              <strong className="text-foreground">
                {[confirmRevokeUser.firstName, confirmRevokeUser.lastName].filter(Boolean).join(" ") ||
                  confirmRevokeUser.email ||
                  confirmRevokeUser.id}
              </strong>{" "}
              back to a regular Member account and sign out their active sessions.
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmRevokeUser(null)}
                className="touch-target px-4 rounded-xl border border-border bg-secondary text-foreground text-sm font-semibold focus-gold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={revokeMutation.isPending}
                onClick={() => revokeMutation.mutate(confirmRevokeUser.id)}
                className="touch-target px-4 rounded-xl bg-[#B91C1C] hover:bg-[#991B1B] text-white text-sm font-semibold disabled:opacity-50 focus-gold"
              >
                {revokeMutation.isPending ? "Revoking…" : "Revoke Role"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
