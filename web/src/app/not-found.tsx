import Link from "next/link";
import { ArrowLeft, Compass } from "lucide-react";

export default function NotFoundPage() {
  return (
    <main className="min-h-screen w-full bg-[#0A0A0C] text-[#F5F5F7] flex items-center justify-center p-6">
      <div className="max-w-lg w-full rounded-3xl apple-glass p-7 sm:p-9 space-y-6">
        <div className="flex items-center justify-between gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#DBA12C]/15 border border-[#DBA12C]/35 flex items-center justify-center">
            <Compass className="w-5 h-5 text-[#DBA12C]" aria-hidden="true" />
          </div>
          <span className="font-mono-metric text-[11px] uppercase tracking-[0.18em] px-2.5 py-1 rounded-full bg-[#F5F5F7]/[0.06] border border-[#F5F5F7]/15 text-[#F5F5F7]/80">
            404 · Not Found
          </span>
        </div>

        <div className="space-y-2">
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-[#F5F5F7]">
            Page Not Found
          </h1>
          <p className="text-sm text-[#F5F5F7]/70 leading-relaxed">
            This route does not exist or may have moved. Head back to Lakzee Fitness Studio to continue.
          </p>
        </div>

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
      </div>
    </main>
  );
}
