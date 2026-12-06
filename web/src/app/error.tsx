"use client";

import { useEffect } from "react";
import { reportClientError } from "@/lib/telemetry";
import { ErrorFallbackCard } from "@/components/ErrorFallbackCard";
import { usePlatform } from "@/utils/platform";
import { IS_NATIVE_EXPORT_BUILD } from "@/lib/auth-routing";

export default function AppSegmentError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { isNative } = usePlatform();
  const isNativeApp = isNative || IS_NATIVE_EXPORT_BUILD;

  useEffect(() => {
    reportClientError(error);
  }, [error]);

  return (
    <ErrorFallbackCard
      digest={error.digest}
      onReset={reset}
      fallbackHref={isNativeApp ? "/login" : "/"}
      fallbackLabel={isNativeApp ? "Sign In" : "Studio Home"}
    />
  );
}
