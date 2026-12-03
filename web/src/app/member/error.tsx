"use client";

import { useEffect } from "react";
import { reportClientError } from "@/lib/telemetry";
import { ErrorFallbackCard } from "@/components/ErrorFallbackCard";

export default function MemberSectionError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    reportClientError(error);
  }, [error]);

  return (
    <ErrorFallbackCard
      title="Member Portal Interrupted"
      subtitle="We recorded diagnostics safely without losing your account state. Retry or return to your portal."
      digest={error.digest}
      onReset={reset}
      fallbackHref="/member/dashboard"
      fallbackLabel="Return to Portal"
    />
  );
}
