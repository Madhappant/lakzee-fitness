"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { QueryClient, QueryClientProvider, isServer } from "@tanstack/react-query";
import { MotionConfig } from "framer-motion";
import { ThemeProvider } from "next-themes";
import { TelemetryObserver } from "@/components/TelemetryObserver";
import { NativeRuntimeBridge } from "@/components/NativeRuntimeBridge";
import { BranchProvider } from "@/lib/branch-context";
import {
  hydrateQueryCacheFromStorage,
  subscribeQueryCachePersistence,
} from "@/lib/query-persistence";

const SWR_STALE_TIME_MS = 45 * 1000;
const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // 0ms cached renders on navigation/reopen, followed by silent background revalidation
        staleTime: SWR_STALE_TIME_MS,
        gcTime: 30 * 60 * 1000,
        refetchOnMount: true,
        refetchOnReconnect: true,
        refetchOnWindowFocus: false,
        retry: 1,
      },
    },
  });
}

let browserQueryClient: QueryClient | undefined = undefined;

function getQueryClient() {
  if (isServer) {
    return makeQueryClient();
  }
  if (!browserQueryClient) {
    browserQueryClient = makeQueryClient();
  }
  return browserQueryClient;
}

export default function Providers({ children }: { children: React.ReactNode }) {
  const queryClient = getQueryClient();
  const hasHydratedRef = useRef(false);

  useIsomorphicLayoutEffect(() => {
    if (!hasHydratedRef.current) {
      hydrateQueryCacheFromStorage(queryClient, SWR_STALE_TIME_MS + 45_000);
      hasHydratedRef.current = true;
    }
    return subscribeQueryCachePersistence(queryClient);
  }, [queryClient]);

  return (
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false}>
      <MotionConfig reducedMotion="user">
        <QueryClientProvider client={queryClient}>
          <BranchProvider>
            <TelemetryObserver />
            <NativeRuntimeBridge />
            {children}
          </BranchProvider>
        </QueryClientProvider>
      </MotionConfig>
    </ThemeProvider>
  );
}
