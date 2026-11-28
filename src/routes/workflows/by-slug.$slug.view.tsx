import { createFileRoute } from "@tanstack/react-router";
import {
  WorkflowDetailHead,
  WorkflowDetailRoute,
  WorkflowDetailRouteError,
  WorkflowDetailRouteMiss,
} from "@/components/detailRoutes/WorkflowDetailRoute";
import { loadWorkflow } from "@/lib/route-loaders";
import { loadRememberingMiss } from "@/hooks/useRouteLoaderData";
import { WorkflowDetailSkeleton } from "@/pages/WorkflowDetail";

export const Route = createFileRoute("/workflows/by-slug/$slug/view")({
  loader: ({ params, route }) =>
    loadRememberingMiss(route.id, params.slug, () =>
      loadWorkflow(params.slug, true),
    ),
  head: WorkflowDetailHead,
  component: WorkflowDetailRoute,
  notFoundComponent: WorkflowDetailRouteMiss,
  errorComponent: WorkflowDetailRouteError,
  pendingComponent: WorkflowDetailSkeleton,
});
