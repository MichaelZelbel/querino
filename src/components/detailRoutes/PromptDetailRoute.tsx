import PromptDetail, {
  PromptDetailSkeleton,
  PromptNotFound,
  type PromptWithAuthor,
} from "@/pages/PromptDetail";
import {
  useLoaderData,
  useMatch,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { artifactDetailPath } from "@/lib/artifactListColumns";
import type { LoadedArtefact } from "@/lib/route-loaders";
import { creativeWorkJsonLd, pageHead, privateHead } from "@/lib/seo";
import {
  useDetailAddressMatches,
  useSignedInRetry,
} from "@/hooks/useRouteLoaderData";
import { RouteErrorPage } from "@/components/layout/RouteErrorPage";

export function PromptDetailHead({
  loaderData,
}: {
  loaderData?: LoadedArtefact;
}) {
  if (!loaderData) return privateHead("Not Found");
  const url = artifactDetailPath("prompts", loaderData);
  const description =
    loaderData.summary ||
    loaderData.description ||
    `${loaderData.title}, an AI prompt on Querino`;
  return pageHead({
    title: loaderData.title,
    description,
    canonical: url,
    jsonLd: creativeWorkJsonLd({
      name: loaderData.title,
      description,
      url,
      author: loaderData.author?.display_name ?? null,
      datePublished: loaderData.published_at ?? loaderData.created_at ?? null,
      dateModified: loaderData.updated_at ?? null,
      genre: (loaderData.category as string | undefined) ?? null,
      inLanguage: (loaderData.language as string | undefined) ?? null,
    }),
  });
}

export function PromptDetailRoute() {
  // The loader's row is the page's row; the page makes no fetch of its own.
  // The key remounts the page per slug, so a client-side move from one prompt
  // to another starts with fresh page state (copied flags, open dialogs).
  const { routeId, params } = useMatch({ strict: false });
  const { slug } = params as { slug: string };
  const addressMatches = useDetailAddressMatches(routeId, slug);
  const prompt = useLoaderData({
    strict: false,
  }) as unknown as PromptWithAuthor;
  if (!addressMatches) return <PromptDetailSkeleton />;
  return <PromptDetail key={slug} prompt={prompt} />;
}

export function PromptDetailRouteMiss() {
  const { routeId, params } = useMatch({ strict: false });
  const { slug } = params as { slug: string };
  // A private or team prompt is not found by the signed-out server, which
  // sends the not-found view; once a session turns up, the browser asks once
  // more and shows the skeleton meanwhile (useSignedInRetry).
  const mayStillLoad = useSignedInRetry(routeId, slug);
  return mayStillLoad ? <PromptDetailSkeleton /> : <PromptNotFound />;
}

export function PromptDetailRouteError(props: ErrorComponentProps) {
  return <RouteErrorPage {...props} what="this prompt" />;
}
