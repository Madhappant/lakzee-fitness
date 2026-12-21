"use client";

import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { fetchReports } from "@/lib/api/reports";
import { useBranchScope } from "@/lib/branch-context";
import { TrendingUp, Wallet, Users, CalendarCheck, Loader2 } from "lucide-react";
import dynamic from "next/dynamic";
const Revenue30dModal = dynamic(() => import("@/components/reports/Revenue30dModal").then((m) => m.Revenue30dModal), { ssr: false });
const ThisMonthPaymentsModal = dynamic(() => import("@/components/reports/ThisMonthPaymentsModal").then((m) => m.ThisMonthPaymentsModal), { ssr: false });
const ActiveMembersModal = dynamic(() => import("@/components/reports/ActiveMembersModal").then((m) => m.ActiveMembersModal), { ssr: false });

const ReportsCharts = dynamic(() => import("@/components/charts/ReportsCharts"), {
  ssr: false,
  loading: () => <div className="h-96 flex items-center justify-center text-muted-foreground mt-8">Loading charts...</div>
});
const ProfitLossSection = dynamic(
  () => import("@/components/reports/ProfitLossSection").then((m) => m.ProfitLossSection),
  {
    ssr: false,
    loading: () => <div className="h-72 flex items-center justify-center text-muted-foreground">Loading Profit &amp; Loss analytics...</div>,
  }
);

export default function ReportsPage() {
  const { activeBranchId } = useBranchScope();
  const { data, isLoading } = useQuery({
    queryKey: ["reports", activeBranchId],
    queryFn: fetchReports,
    placeholderData: keepPreviousData,
  });
  const [isRevenue30dModalOpen, setIsRevenue30dModalOpen] = useState(false);
  const [isThisMonthModalOpen, setIsThisMonthModalOpen] = useState(false);
  const [isActiveMembersModalOpen, setIsActiveMembersModalOpen] = useState(false);

  const stats = data?.data || { 
    revenue30d: 0, 
    revenueThisMonth: 0, 
    activeMembers: 0, 
    visits30d: 0,
    dailyRevenue: [],
    dailyVisits: [],
    genderMix: [],
    paymentMix: [],
    dailyRevenue30d: [],
    thisMonthPayments: [],
    activeMembersList: [],
    entireDailyRevenue: []
  };

  return (
    <div className="space-y-8 pb-12">
      <div>
        <h1 className="text-3xl font-bold mb-2">Reports & Analytics</h1>
        <p className="text-muted-foreground">Financial Profit &amp; Loss statement and 30-day performance overview.</p>
      </div>

      <ProfitLossSection />

      {isLoading ? (
        <div className="flex items-center justify-center min-h-[50vh]">
          <Loader2 className="w-8 h-8 animate-spin text-brand-gold" />
        </div>
      ) : (
        <>
          {/* Summary Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {/* 1. Revenue (30D) - Clickable for 30D Graph */}
            <div 
              role="button"
              tabIndex={0}
              aria-label="View 30-day revenue trajectory graph"
              onClick={() => setIsRevenue30dModalOpen(true)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setIsRevenue30dModalOpen(true);
                }
              }}
              className="apple-glass glass-card-interactive p-6 relative overflow-hidden cursor-pointer border-[#22C55E]/30 hover:border-[#22C55E]/55 hover:shadow-xl group focus-gold rounded-2xl"
              title="Click to view 30-day revenue graph"
            >
              <div className="flex justify-between items-start mb-4">
                <div>
                  <h3 className="text-muted-foreground text-xs font-bold tracking-wider mb-1 uppercase group-hover:text-[#22C55E] transition-colors">
                    REVENUE (30D)
                  </h3>
                  <span className="text-[10px] text-muted-foreground group-hover:text-[#22C55E]/80 transition-colors font-medium">
                    Click to view graph ↗
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-[#22C55E]/[0.14] border border-[#22C55E]/30 transition-colors">
                  <TrendingUp className="w-5 h-5 text-[#22C55E]" aria-hidden="true" />
                </div>
              </div>
              <p className="font-mono-metric text-3xl font-bold text-[#22C55E]">₹{stats.revenue30d.toLocaleString()}</p>
            </div>
            
            {/* 2. This Month - Clickable for Members & Payments */}
            <div 
              role="button"
              tabIndex={0}
              aria-label="View this month's members and payments"
              onClick={() => setIsThisMonthModalOpen(true)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setIsThisMonthModalOpen(true);
                }
              }}
              className="apple-glass glass-card-interactive p-6 relative overflow-hidden cursor-pointer border-[#22C55E]/30 hover:border-[#22C55E]/55 hover:shadow-xl group focus-gold rounded-2xl"
              title="Click to view members and payments"
            >
              <div className="flex justify-between items-start mb-4">
                <div>
                  <h3 className="text-muted-foreground text-xs font-bold tracking-wider mb-1 uppercase group-hover:text-[#22C55E] transition-colors">
                    THIS MONTH
                  </h3>
                  <span className="text-[10px] text-muted-foreground group-hover:text-[#22C55E]/80 transition-colors font-medium">
                    Click to view members &amp; payments ↗
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-[#22C55E]/[0.14] border border-[#22C55E]/30 transition-colors">
                  <Wallet className="w-5 h-5 text-[#22C55E]" aria-hidden="true" />
                </div>
              </div>
              <p className="font-mono-metric text-3xl font-bold text-[#22C55E]">₹{stats.revenueThisMonth.toLocaleString()}</p>
            </div>

            {/* 3. Active Members - Clickable for Active Members Details */}
            <div 
              role="button"
              tabIndex={0}
              aria-label="View active members details"
              onClick={() => setIsActiveMembersModalOpen(true)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  setIsActiveMembersModalOpen(true);
                }
              }}
              className="apple-glass glass-card-interactive p-6 relative overflow-hidden cursor-pointer border-[#22C55E]/30 hover:border-[#22C55E]/55 hover:shadow-xl group focus-gold rounded-2xl"
              title="Click to view active members details"
            >
              <div className="flex justify-between items-start mb-4">
                <div>
                  <h3 className="text-muted-foreground text-xs font-bold tracking-wider mb-1 uppercase group-hover:text-[#22C55E] transition-colors">
                    ACTIVE MEMBERS
                  </h3>
                  <span className="text-[10px] text-muted-foreground group-hover:text-[#22C55E]/80 transition-colors font-medium">
                    Click to view details ↗
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-[#22C55E]/[0.14] border border-[#22C55E]/30 transition-colors">
                  <Users className="w-5 h-5 text-[#22C55E]" aria-hidden="true" />
                </div>
              </div>
              <p className="font-mono-metric text-3xl font-bold text-[#22C55E]">{stats.activeMembers.toLocaleString()}</p>
            </div>

            {/* 4. Visits (30D) */}
            <div className="apple-glass p-6 relative overflow-hidden rounded-2xl">
              <div className="flex justify-between items-start mb-4">
                <div>
                  <h3 className="text-muted-foreground text-xs font-bold tracking-wider mb-1 uppercase">VISITS (30D)</h3>
                </div>
                <div className="p-2.5 rounded-xl bg-[#DBA12C]/15 border border-[#DBA12C]/30">
                  <CalendarCheck className="w-5 h-5 text-[#DBA12C]" aria-hidden="true" />
                </div>
              </div>
              <p className="font-mono-metric text-3xl font-bold text-[color:var(--brand-accent-text)]">{stats.visits30d.toLocaleString()}</p>
            </div>
          </div>

          <ReportsCharts stats={stats} />

          {/* Popups */}
          {isRevenue30dModalOpen && (
            <Revenue30dModal
              isOpen={isRevenue30dModalOpen}
              onClose={() => setIsRevenue30dModalOpen(false)}
              data={stats.dailyRevenue30d || []}
              totalRevenue={stats.revenue30d || 0}
            />
          )}

          {isThisMonthModalOpen && (
            <ThisMonthPaymentsModal
              isOpen={isThisMonthModalOpen}
              onClose={() => setIsThisMonthModalOpen(false)}
              payments={stats.thisMonthPayments || []}
              totalRevenue={stats.revenueThisMonth || 0}
            />
          )}

          {isActiveMembersModalOpen && (
            <ActiveMembersModal
              isOpen={isActiveMembersModalOpen}
              onClose={() => setIsActiveMembersModalOpen(false)}
              members={stats.activeMembersList || []}
            />
          )}
        </>
      )}
    </div>
  );
}
