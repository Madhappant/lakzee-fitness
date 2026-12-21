/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useState, useEffect, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, TrendingUp, Calendar, Zap, IndianRupee } from "lucide-react";
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts";

interface DailyPoint {
  date: string;
  name: string;
  fullDate?: string;
  revenue: number;
  count?: number;
}

interface Revenue30dModalProps {
  isOpen: boolean;
  onClose: () => void;
  data: DailyPoint[];
  totalRevenue: number;
}

export function Revenue30dModal({
  isOpen,
  onClose,
  data = [],
  totalRevenue = 0,
}: Revenue30dModalProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    let timer: NodeJS.Timeout | undefined;
    if (isOpen) {
      timer = setTimeout(() => setMounted(true), 80);
    }
    return () => {
      if (timer) clearTimeout(timer);
      setMounted(false);
    };
  }, [isOpen]);

  const { peakRevenue, peakDayName, avgRevenue, earningDays } = useMemo(() => {
    let maxRev = 0;
    let maxDay = "N/A";
    let daysWithRevenue = 0;

    data.forEach((item) => {
      if (item.revenue > maxRev) {
        maxRev = item.revenue;
        maxDay = item.fullDate || item.name;
      }
      if (item.revenue > 0) {
        daysWithRevenue++;
      }
    });

    const avg = data.length > 0 ? Math.round(totalRevenue / data.length) : 0;

    return {
      peakRevenue: maxRev,
      peakDayName: maxDay,
      avgRevenue: avg,
      earningDays: daysWithRevenue,
    };
  }, [data, totalRevenue]);

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-[#0A0A0C]/75 backdrop-blur-md z-50"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            className="fixed left-[50%] top-[50%] z-50 w-[calc(100%-1.5rem)] sm:w-full max-w-4xl translate-x-[-50%] translate-y-[-50%] p-5 sm:p-6 md:p-8 rounded-3xl apple-glass-elevated shadow-2xl overflow-y-auto overscroll-contain custom-scrollbar flex flex-col max-h-[92dvh]"
          >
            {/* Header */}
            <div className="flex justify-between items-center mb-6 shrink-0">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-brand-gold/10 border border-brand-gold/20">
                  <TrendingUp className="w-6 h-6 text-brand-gold" />
                </div>
                <div>
                  <h2 className="text-xl md:text-2xl font-bold text-foreground">
                    Daily Revenue Trajectory
                  </h2>
                  <p className="text-xs md:text-sm text-muted-foreground mt-0.5">
                    30 Days Timeline • Revenue performance overview
                  </p>
                </div>
              </div>
              <button
                onClick={onClose}
                className="p-2 rounded-xl hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                title="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Metrics Grid */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4 mb-6 shrink-0">
              <div className="p-4 rounded-xl bg-muted/40 border border-[#22C55E]/30">
                <div className="flex items-center gap-2 text-muted-foreground text-xs font-semibold uppercase mb-1">
                  <IndianRupee className="w-3.5 h-3.5 text-[#22C55E]" />
                  Total 30D
                </div>
                <p className="text-xl md:text-2xl font-extrabold text-[#22C55E]">
                  ₹{totalRevenue.toLocaleString()}
                </p>
              </div>

              <div className="p-4 rounded-xl bg-muted/40 border border-border">
                <div className="flex items-center gap-2 text-muted-foreground text-xs font-semibold uppercase mb-1">
                  <Zap className="w-3.5 h-3.5 text-foreground/80" />
                  Daily Average
                </div>
                <p className="text-xl md:text-2xl font-extrabold text-foreground">
                  ₹{avgRevenue.toLocaleString()}
                </p>
              </div>

              <div className="p-4 rounded-xl bg-muted/40 border border-[#22C55E]/30">
                <div className="flex items-center gap-2 text-muted-foreground text-xs font-semibold uppercase mb-1">
                  <TrendingUp className="w-3.5 h-3.5 text-[#22C55E]" />
                  Peak Day
                </div>
                <p className="text-xl md:text-2xl font-extrabold text-[#22C55E]">
                  ₹{peakRevenue.toLocaleString()}
                </p>
                <p className="text-[10px] text-muted-foreground truncate mt-0.5" title={peakDayName}>
                  {peakDayName}
                </p>
              </div>

              <div className="p-4 rounded-xl bg-muted/40 border border-border">
                <div className="flex items-center gap-2 text-muted-foreground text-xs font-semibold uppercase mb-1">
                  <Calendar className="w-3.5 h-3.5 text-[#DBA12C]" />
                  Active Days
                </div>
                <p className="text-xl md:text-2xl font-extrabold text-foreground">
                  {earningDays} <span className="text-xs font-normal text-muted-foreground">/ 30</span>
                </p>
              </div>
            </div>

            {/* Interactive Graph */}
            <div className="w-full p-4 rounded-xl bg-muted/20 border border-border flex flex-col shrink-0">
              <div className="flex justify-between items-center mb-3">
                <span className="text-xs font-semibold tracking-wider uppercase text-muted-foreground">
                  Daily Revenue Trajectory
                </span>
                <span className="text-xs text-brand-gold font-medium">
                  30 Days Timeline
                </span>
              </div>
              <div className="w-full h-[320px] md:h-[360px] relative">
                {mounted ? (
                  <ResponsiveContainer key={`rev30-${isOpen}-${data.length}`} width="100%" height={340}>
                    <AreaChart data={data} margin={{ top: 10, right: 12, left: 8, bottom: 0 }}>
                      <defs>
                        <linearGradient id="colorRevenue30dModal" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#DBA12C" stopOpacity={0.4} />
                          <stop offset="95%" stopColor="#F2C14E" stopOpacity={0.0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                      <XAxis
                        dataKey="name"
                        stroke="var(--muted-foreground)"
                        fontSize={11}
                        tickLine={false}
                        axisLine={false}
                      />
                      <YAxis
                        width={58}
                        stroke="var(--muted-foreground)"
                        fontSize={11}
                        tickLine={false}
                        axisLine={false}
                        domain={[0, (dataMax: number) => (dataMax > 0 ? dataMax : 1000)]}
                        tickFormatter={(value) => `₹${value}`}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "var(--card)",
                          borderColor: "var(--border)",
                          borderRadius: "10px",
                          color: "var(--foreground)",
                          boxShadow: "0 10px 25px rgba(0,0,0,0.2)",
                        }}
                        itemStyle={{ color: "var(--brand-accent-text)", fontWeight: "bold" }}
                        formatter={(value: any) => [`₹${Number(value).toLocaleString()}`, "Revenue"]}
                        labelFormatter={(label, payload) => {
                          const item = payload?.[0]?.payload;
                          return item?.fullDate || label;
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="revenue"
                        stroke="#DBA12C"
                        strokeWidth={3}
                        fillOpacity={1}
                        fill="url(#colorRevenue30dModal)"
                        isAnimationActive={false}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-muted-foreground text-sm">
                    Loading graph...
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
