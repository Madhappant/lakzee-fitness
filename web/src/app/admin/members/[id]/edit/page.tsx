import EditMemberRouteClient from "./EditMemberRouteClient";

export function generateStaticParams() {
  return [{ id: "_" }];
}

export default function EditMemberPage() {
  return <EditMemberRouteClient />;
}
