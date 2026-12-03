"use client";

import { useEffect } from "react";
import { isNativeRuntime } from "@/utils/platform";

export function ServiceWorkerRegister() {
  useEffect(() => {
    if (isNativeRuntime()) return;
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

    if (process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // Non-fatal registration failure in restricted environments
      });
    } else {
      // Keep local Next dev HMR clean without stale static chunk interception
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => Promise.all(regs.map((r) => r.unregister())))
        .catch(() => {});
    }
  }, []);

  return null;
}
