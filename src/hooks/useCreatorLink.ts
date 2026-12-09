import { useQuery } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import {
  ITEM_TYPE_OF_TABLE,
  type CreatorLinkForm,
  type CreatorLinkItemType,
  type OwnCreatorLink,
  type PublicCreatorLink,
} from "@/lib/creatorLink";

// creator_links and its two functions are not in the generated types until the
// migration is live and the types are regenerated, so they are reached through
// an untyped view of the same client. Keep every such call in this file.
const untyped = supabase as unknown as SupabaseClient;

export const creatorLinkQueryKey = (
  itemType: CreatorLinkItemType,
  itemId: string | undefined,
) => ["creator-link", itemType, itemId] as const;

/**
 * The link a visitor sees under the item: approved and on a public item, or
 * null. A failed read is logged and shown as no box, never as a broken page.
 */
export async function fetchPublicCreatorLink(
  itemType: CreatorLinkItemType,
  itemId: string,
): Promise<PublicCreatorLink | null> {
  const { data, error } = await untyped.rpc("public_creator_link", {
    p_item_type: itemType,
    p_item_id: itemId,
  });
  if (error) {
    console.error(
      "[route-loaders] creator link could not be read:",
      error.message,
    );
    return null;
  }
  const row = (data as PublicCreatorLink[] | null)?.[0];
  return row ? { label: row.label, url: row.url } : null;
}

/** /go/<item-id>: counts the click and answers the stored address, or null. */
export function followCreatorLinkRpc(itemId: string) {
  return untyped.rpc("follow_creator_link", {
    p_item_id: itemId,
  }) as PromiseLike<{
    data: string | null;
    error: { message: string } | null;
  }>;
}

const ITEM_TYPES = Object.values(ITEM_TYPE_OF_TABLE);

/**
 * /go/<item-id> for a HEAD: the stored address, or null, without counting.
 * public_creator_link asks for the item type, which the path does not carry,
 * so all four are asked at once; an item id is in at most one of them (more than one answers nothing).
 */
export async function peekCreatorLinkRpc(itemId: string): Promise<{
  data: string | null;
  error: { message: string } | null;
}> {
  const answers = await Promise.all(
    ITEM_TYPES.map((itemType) =>
      untyped.rpc("public_creator_link", {
        p_item_type: itemType,
        p_item_id: itemId,
      }),
    ),
  );
  // An id carried by links in more than one table follows nothing, as
  // follow_creator_link does (20261209130000).
  const rows = answers.flatMap(
    ({ data }) => ((data as PublicCreatorLink[] | null) ?? []).slice(0, 1),
  );
  if (rows.length === 1) return { data: rows[0].url, error: null };
  if (rows.length > 1) return { data: null, error: null };
  const failed = answers.find((a) => a.error)?.error;
  return { data: null, error: failed ? { message: failed.message } : null };
}

async function readOwnCreatorLink(
  itemType: CreatorLinkItemType,
  itemId: string,
): Promise<OwnCreatorLink | null> {
  const { data, error } = await untyped
    .from("creator_links")
    .select("url, label, status, click_count, reason")
    .eq("item_type", itemType)
    .eq("item_id", itemId)
    .maybeSingle();
  if (error) throw error;
  return (data as OwnCreatorLink | null) ?? null;
}

/** The author's own link with its status and click count. Row-level security shows it to the author only. */
export function useOwnCreatorLink(
  itemType: CreatorLinkItemType,
  itemId: string | undefined,
  enabled: boolean,
) {
  return useQuery({
    queryKey: creatorLinkQueryKey(itemType, itemId),
    queryFn: () => readOwnCreatorLink(itemType, itemId as string),
    enabled: enabled && !!itemId,
  });
}

/**
 * Makes the stored link match `next` (null removes it). Only the address and
 * the name are ever written; the database sets the status, and an update that
 * changes neither leaves it alone. Not an upsert: PostgREST would also set
 * item_type and item_id on conflict, which the column grants refuse.
 */
export async function writeCreatorLink(
  itemType: CreatorLinkItemType,
  itemId: string,
  next: CreatorLinkForm | null,
): Promise<void> {
  const table = untyped.from("creator_links");
  if (!next) {
    const { error } = await table
      .delete()
      .eq("item_type", itemType)
      .eq("item_id", itemId);
    if (error) throw error;
    return;
  }
  const { data: updated, error: updateError } = await table
    .update({ url: next.url, label: next.label })
    .eq("item_type", itemType)
    .eq("item_id", itemId)
    .select("id");
  if (updateError) throw updateError;
  if (updated?.length) return;
  const { error } = await table.insert({
    item_type: itemType,
    item_id: itemId,
    url: next.url,
    label: next.label,
  });
  if (error) throw error;
}
