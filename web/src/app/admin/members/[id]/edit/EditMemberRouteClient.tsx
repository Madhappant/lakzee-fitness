"use client";

import { useParams } from "next/navigation";
import { EditMemberView } from "@/components/admin/EditMemberView";

export default function EditMemberRouteClient() {
  const params = useParams();
  const id = (params?.id as string) || "";
  return <EditMemberView memberId={id} />;
}
