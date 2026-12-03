"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { AssignPlanView } from "@/components/admin/AssignPlanView";

function StaticAssignPlanInner() {
  const searchParams = useSearchParams();
  const id = searchParams.get("id") || "";
  return <AssignPlanView memberId={id} />;
}

export default function StaticAssignPlanPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-[50vh]">
          <Loader2 className="w-8 h-8 animate-spin text-brand-gold" />
        </div>
      }
    >
      <StaticAssignPlanInner />
    </Suspense>
  );
}
