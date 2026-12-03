"use client";

import { useParams } from "next/navigation";
import { AssignPlanView } from "@/components/admin/AssignPlanView";

export default function AssignPlanRouteClient() {
  const params = useParams();
  const id = (params?.id as string) || "";
  return <AssignPlanView memberId={id} />;
}
