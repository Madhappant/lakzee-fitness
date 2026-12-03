"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { EditMemberView } from "@/components/admin/EditMemberView";

function StaticEditMemberInner() {
  const searchParams = useSearchParams();
  const id = searchParams.get("id") || "";
  return <EditMemberView memberId={id} />;
}

export default function StaticEditMemberPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center h-64">
          <Loader2 className="w-8 h-8 animate-spin text-brand-gold" />
        </div>
      }
    >
      <StaticEditMemberInner />
    </Suspense>
  );
}
