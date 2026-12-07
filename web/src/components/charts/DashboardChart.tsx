/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useTheme } from "next-themes";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";

export default function DashboardChart({ data }: { data: any[] }) {
  const { resolvedTheme } = useTheme();
  const isLight = resolvedTheme === "light";

  const lineStroke = isLight ? "#946308" : "#DBA12C";
  const dotFill = isLight ? "#8F5E06" : "#F2C14E";
  const dotStroke = isLight ? "#FFFFFF" : "#0A0A0C";
  const tooltipStyle = isLight
    ? {
        backgroundColor: "rgba(255, 255, 255, 0.96)",
        borderColor: "rgba(10, 10, 12, 0.14)",
        borderRadius: "12px",
        color: "#0A0A0C",
        fontFamily: "var(--font-mono)",
        fontSize: "12px",
      }
    : {
        backgroundColor: "rgba(10, 10, 12, 0.92)",
        borderColor: "rgba(245, 245, 247, 0.12)",
        borderRadius: "12px",
        color: "#F5F5F7",
        fontFamily: "var(--font-mono)",
        fontSize: "12px",
      };

  return (
    <ResponsiveContainer width="100%" height="100%">
      <AreaChart data={data} margin={{ top: 10, right: 12, left: 4, bottom: 0 }}>
        <defs>
          <linearGradient id="colorDashboardRevenue" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor={lineStroke} stopOpacity={isLight ? 0.28 : 0.36} />
            <stop offset="95%" stopColor={dotFill} stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid
          strokeDasharray="3 3"
          stroke="var(--border)"
          vertical={false}
        />
        <XAxis
          dataKey="name"
          stroke="var(--muted-foreground)"
          tick={{ fill: "var(--muted-foreground)" }}
          fontSize={11}
          fontFamily="var(--font-mono)"
          tickLine={false}
          axisLine={false}
        />
        <YAxis
          width={56}
          stroke="var(--muted-foreground)"
          tick={{ fill: "var(--muted-foreground)" }}
          fontSize={11}
          fontFamily="var(--font-mono)"
          tickLine={false}
          axisLine={false}
          tickFormatter={(value) => `₹${value}`}
        />
        <Tooltip
          contentStyle={tooltipStyle}
          itemStyle={{ color: isLight ? "#8F5E06" : "#F2C14E", fontWeight: 700 }}
          labelStyle={{ color: isLight ? "rgba(10, 10, 12, 0.72)" : "rgba(245, 245, 247, 0.65)", marginBottom: "4px" }}
        />
        <Area
          type="monotone"
          dataKey="revenue"
          stroke={lineStroke}
          strokeWidth={2.5}
          fillOpacity={1}
          fill="url(#colorDashboardRevenue)"
          activeDot={{ r: 5, fill: dotFill, stroke: dotStroke, strokeWidth: 2 }}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}
