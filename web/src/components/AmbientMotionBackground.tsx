"use client";

import React from "react";

/**
 * Full-app 60fps GPU-composited ambient motion backdrop layered behind `.apple-glass` surfaces.
 * Uses pure radial-gradient falloff + `translate3d`/`scale`/`opacity` transforms (zero blur repaints)
 * and automatically pauses motion when `prefers-reduced-motion: reduce` is enabled.
 */
export function AmbientMotionBackground() {
  return (
    <div
      aria-hidden="true"
      data-testid="ambient-motion-background"
      className="ambient-motion-stage bg-background"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: -1,
        pointerEvents: "none",
        overflow: "hidden",
      }}
    >
      {/* Architectural precision dot matrix */}
      <div className="ambient-dot-grid" />

      {/* Orb 1: Soft Golden Yellow (#DBA12C at ~11% peak opacity) */}
      <div className="ambient-orb ambient-orb-gold-primary" />

      {/* Orb 2: Soft Chalk White (#F5F5F7 at ~5.5% peak opacity) */}
      <div className="ambient-orb ambient-orb-chalk" />

      {/* Orb 3: Warm Golden Amber (#F2C14E / #DBA12C at ~8.5% peak opacity) */}
      <div className="ambient-orb ambient-orb-gold-secondary" />
    </div>
  );
}
