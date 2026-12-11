"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { LoginView } from "./LoginView";
import { getPostLoginRoute, readStoredAuthRole } from "@/lib/auth-routing";

/**
 * Root entry component for native desktop (Windows .exe) and mobile
 * (Android .apk, iOS .ipa) builds. Bypasses any public marketing home page and
 * routes directly to the user's portal (Admin or Member) if signed in, or
 * displays the Sign In view.
 */
export function NativeEntryGate() {
  const router = useRouter();
  const [checkedSession, setCheckedSession] = useState(false);

  useEffect(() => {
    const role = readStoredAuthRole();
    if (role) {
      router.replace(getPostLoginRoute(role));
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCheckedSession(true);
  }, [router]);

  if (!checkedSession) {
    return (
      <main className="min-h-screen w-full bg-background text-foreground flex flex-col items-center justify-center gap-3 p-6 transition-colors">
        <Loader2 className="w-8 h-8 animate-spin text-brand-gold" aria-hidden="true" />
        <p className="font-mono-metric text-xs uppercase tracking-[0.18em] text-muted-foreground">
          Opening Lakzee Studio...
        </p>
      </main>
    );
  }

  return <LoginView />;
}
