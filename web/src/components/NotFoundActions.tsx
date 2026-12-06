"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { usePlatform } from "@/utils/platform";
import { IS_NATIVE_EXPORT_BUILD } from "@/lib/auth-routing";

export function NotFoundActions() {
  const { isNative } = usePlatform();
  const isNativeApp = isNative || IS_NATIVE_EXPORT_BUILD;

  if (isNativeApp) {
    return (
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
        <Link
          href="/login"
          className="touch-target inline-flex items-center justify-center gap-2 px-5 h-11 rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] font-bold text-sm transition-surface active:scale-[0.98] focus-gold gold-glow-sm"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Back to Sign In
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
      <Link
        href="/"
        className="touch-target inline-flex items-center justify-center gap-2 px-5 h-11 rounded-xl bg-[#DBA12C] hover:bg-[#F2C14E] text-[#0A0A0C] font-bold text-sm transition-surface active:scale-[0.98] focus-gold gold-glow-sm"
      >
        <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        Return Home
      </Link>
      <Link
        href="/login"
        className="touch-target inline-flex items-center justify-center px-5 h-11 rounded-xl border border-[#F5F5F7]/15 bg-[#F5F5F7]/[0.04] text-[#F5F5F7] text-sm font-semibold hover:border-[#DBA12C]/50 transition-surface focus-gold"
      >
        Member &amp; Staff Login
      </Link>
    </div>
  );
}
