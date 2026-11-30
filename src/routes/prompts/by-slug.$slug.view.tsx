import { createFileRoute } from "@tanstack/react-router";
import {
  PromptDetailHead,
  PromptDetailRoute,
  PromptDetailRouteError,
  PromptDetailRouteMiss,
} from "@/components/detailRoutes/PromptDetailRoute";
import { loadPrompt } from "@/lib/route-loaders";
import { loadRememberingMiss } from "@/hooks/useRouteLoaderData";
import { PromptDetailSkeleton } from "@/pages/PromptDetail";

export const Route = createFileRoute("/prompts/by-slug/$slug/view")({
  loader: ({ params, route }) =>
    loadRememberingMiss(route.id, params.slug, () =>
      loadPrompt(params.slug, true),
    ),
  head: PromptDetailHead,
  component: PromptDetailRoute,
  notFoundComponent: PromptDetailRouteMiss,
  errorComponent: PromptDetailRouteError,
  pendingComponent: PromptDetailSkeleton,
});
