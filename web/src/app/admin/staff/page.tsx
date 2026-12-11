/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { fetchStaff, assignRole, revokeRole } from "@/lib/api/staff";
import { useBranchScope } from "@/lib/branch-context";
import { ShieldCheck, Loader2, UserMinus, ChevronDown } from "lucide-react";
import { toast } from "sonner";

export default function StaffPage() {
  const queryClient = useQueryClient();
  const { activeBranchId } = useBranchScope();
  const [formData, setFormData] = useState({ userId: "", role: "RECEPTIONIST" });

  const { data, isLoading } = useQuery({ queryKey: ["staff", activeBranchId], queryFn: fetchStaff });
  const staff = data?.data || [];

  const assignMutation = useMutation({
    mutationFn: () => assignRole(formData.userId, formData.role),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["staff"] });
      setFormData({ userId: "", role: "RECEPTIONIST" });
      toast.success("Role assigned successfully!");
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to assign role. Ensure the ID is correct.");
    }
  });

  const revokeMutation = useMutation({
    mutationFn: revokeRole,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["staff"] })
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.userId) return;
    assignMutation.mutate();
  };

  return (
    <div className="space-y-8 max-w-5xl mx-auto pb-12">
      <div>
        <h1 className="text-3xl font-bold mb-2">Staff & Roles</h1>
        <p className="text-muted-foreground">Assign roles to users. Ask each staff member to sign up first, then paste their UUID or Lakzee ID (LZ-XXXX) from their Profile page.</p>
      </div>

      {/* Assignment Form */}
      <form onSubmit={handleSubmit} className="glass-panel p-6 border border-border space-y-6">
        <div className="space-y-2">
          <label className="text-sm font-medium text-muted-foreground">User UUID or Lakzee ID</label>
          <input 
            required
            value={formData.userId}
            onChange={(e) => setFormData(prev => ({ ...prev, userId: e.target.value }))}
            placeholder="e.g. 8b8d... or LZ-1234" 
            className="w-full bg-card/50 border border-border rounded-lg px-4 py-3 text-foreground focus-gold font-mono transition-surface"
          />
        </div>
        
        <div className="space-y-2">
          <label className="text-sm font-medium text-muted-foreground">Role</label>
          <div className="relative">
            <select 
              value={formData.role}
              onChange={(e) => setFormData(prev => ({ ...prev, role: e.target.value }))}
              className="w-full bg-card/50 border border-border rounded-lg pl-4 pr-10 py-3 text-foreground focus-gold appearance-none transition-surface"
              aria-label="Role"
            >
              <option value="RECEPTIONIST">receptionist</option>
              <option value="TRAINER">trainer</option>
              <option value="STAFF">staff</option>
              <option value="BRANCH_ADMIN">branch_admin</option>
              <option value="ADMIN">admin</option>
              <option value="SUPER_ADMIN">super_admin</option>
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
          Assign
        </button>
      </form>

      {/* Staff Table (Single-DOM Responsive Card on Mobile/Tablet -> Table on Desktop) */}
      <div className="glass-panel overflow-hidden border border-border">
        <div className="lg:overflow-x-auto custom-scrollbar">
          <table className="block lg:table w-full text-left text-sm">
            <thead className="hidden lg:table-header-group bg-muted/50 border-b border-border text-muted-foreground">
              <tr>
                <th className="px-6 py-4 font-medium">User</th>
                <th className="px-6 py-4 font-medium">Role</th>
                <th className="px-6 py-4 font-medium">Assigned</th>
                <th className="px-6 py-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="flex flex-col gap-3 p-3 lg:p-0 lg:table-row-group lg:divide-y lg:divide-border">
              {isLoading && (
                <tr className="block lg:table-row">
                  <td colSpan={4} className="block lg:table-cell px-6 py-12 text-center"><Loader2 className="w-6 h-6 animate-spin text-brand-gold mx-auto" /></td>
                </tr>
              )}
              {staff.map((user: any) => (
                <tr
                  key={user.id}
                  className="flex flex-col gap-2.5 rounded-2xl border border-border bg-secondary/20 p-4 lg:table-row lg:rounded-none lg:border-0 lg:bg-transparent lg:p-0 hover:bg-muted/50 transition-colors group"
                >
                  <td className="lg:px-6 lg:py-4 font-mono text-muted-foreground break-all lg:break-normal">{user.id}</td>
                  <td className="lg:px-6 lg:py-4">
                    <span className="inline-flex px-3 py-1 rounded-full text-xs font-medium bg-brand-gold/20 text-brand-gold border border-brand-gold/30 lowercase">
                      {user.role}
                    </span>
                  </td>
                  <td className="lg:px-6 lg:py-4 text-muted-foreground">{new Date(user.roleAssignedAt || user.updatedAt).toLocaleDateString()}</td>
                  <td className="lg:px-6 lg:py-4 pt-2 border-t border-border/60 lg:border-t-0 text-right">
                    <button 
                      type="button"
                      onClick={() => revokeMutation.mutate(user.id)}
                      className="touch-target inline-flex items-center gap-2 px-4 rounded-xl text-muted-foreground hover:text-foreground hover:bg-secondary active:scale-[0.98] transition-colors focus-gold"
                      aria-label={`Revoke role for user ${user.id}`}
                    >
                      <UserMinus className="w-4 h-4" aria-hidden="true" /> Revoke
                    </button>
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
