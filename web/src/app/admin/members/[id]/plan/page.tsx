import AssignPlanRouteClient from "./AssignPlanRouteClient";

export function generateStaticParams() {
  return [{ id: "_" }];
}

export default function AssignPlanPage() {
  return <AssignPlanRouteClient />;
}
