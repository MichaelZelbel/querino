import { createFileRoute } from "@tanstack/react-router";
import {
  PromptKitDetailHead,
  PromptKitDetailRoute,
  PromptKitDetailRouteError,
  PromptKitDetailRouteMiss,
} from "@/components/detailRoutes/PromptKitDetailRoute";
import { loadPromptKit } from "@/lib/route-loaders";
import { loadRememberingMiss } from "@/hooks/useRouteLoaderData";
import { PromptKitDetailSkeleton } from "@/pages/PromptKitDetail";

export const Route = createFileRoute("/prompt-kits/$slug/")({
  loader: ({ params, route }) =>
    loadRememberingMiss(route.id, params.slug, () =>
      loadPromptKit(params.slug),
    ),
  head: PromptKitDetailHead,
  component: PromptKitDetailRoute,
  notFoundComponent: PromptKitDetailRouteMiss,
  errorComponent: PromptKitDetailRouteError,
  pendingComponent: PromptKitDetailSkeleton,
});
