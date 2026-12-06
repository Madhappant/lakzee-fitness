"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { isNativeRuntime } from "@/utils/platform";
import { getPostLoginRoute, readStoredAuthRole } from "@/lib/auth-routing";

/**
 * Runtime fallback rendered on the Web home route: if a native desktop or
 * mobile container somehow navigates to "/", immediately replace it with the
 * role dashboard (if authenticated) or "/login". Has no effect in web browsers.
 */
export function NativeHomeRedirect() {
  const router = useRouter();

  useEffect(() => {
    if (!isNativeRuntime()) return;
    const role = readStoredAuthRole();
    router.replace(role ? getPostLoginRoute(role) : "/login");
  }, [router]);

  return null;
}
