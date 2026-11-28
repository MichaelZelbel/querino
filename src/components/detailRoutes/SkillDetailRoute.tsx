import SkillDetail, {
  SkillDetailSkeleton,
  SkillNotFound,
  type SkillWithAuthor,
} from "@/pages/SkillDetail";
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

export function SkillDetailHead({
  loaderData,
}: {
  loaderData?: LoadedArtefact;
}) {
  if (!loaderData) return privateHead("Not Found");
  const url = artifactDetailPath("skills", loaderData);
  const description =
    loaderData.summary ||
    loaderData.description ||
    `${loaderData.title}, an AI skill on Querino`;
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

export function SkillDetailRoute() {
  // The loader's row is the page's row; the page makes no fetch of its own.
  // The key remounts the page per slug, so a client-side move from one skill
  // to another starts with fresh page state (copied flags, open dialogs).
  const { routeId, params } = useMatch({ strict: false });
  const { slug } = params as { slug: string };
  const addressMatches = useDetailAddressMatches(routeId, slug);
  const skill = useLoaderData({ strict: false }) as unknown as SkillWithAuthor;
  if (!addressMatches) return <SkillDetailSkeleton />;
  return <SkillDetail key={slug} skill={skill} />;
}

export function SkillDetailRouteMiss() {
  const { routeId, params } = useMatch({ strict: false });
  const { slug } = params as { slug: string };
  // A private or team skill is not found by the signed-out server, which
  // sends the not-found view; once a session turns up, the browser asks once
  // more and shows the skeleton meanwhile (useSignedInRetry).
  const mayStillLoad = useSignedInRetry(routeId, slug);
  return mayStillLoad ? <SkillDetailSkeleton /> : <SkillNotFound />;
}

export function SkillDetailRouteError(props: ErrorComponentProps) {
  return <RouteErrorPage {...props} what="this skill" />;
}
