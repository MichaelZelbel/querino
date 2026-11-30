import { createFileRoute } from "@tanstack/react-router";
import {
  SkillDetailHead,
  SkillDetailRoute,
  SkillDetailRouteError,
  SkillDetailRouteMiss,
} from "@/components/detailRoutes/SkillDetailRoute";
import { loadSkill } from "@/lib/route-loaders";
import { loadRememberingMiss } from "@/hooks/useRouteLoaderData";
import { SkillDetailSkeleton } from "@/pages/SkillDetail";

export const Route = createFileRoute("/skills/by-slug/$slug/view")({
  loader: ({ params, route }) =>
    loadRememberingMiss(route.id, params.slug, () =>
      loadSkill(params.slug, true),
    ),
  head: SkillDetailHead,
  component: SkillDetailRoute,
  notFoundComponent: SkillDetailRouteMiss,
  errorComponent: SkillDetailRouteError,
  pendingComponent: SkillDetailSkeleton,
});
