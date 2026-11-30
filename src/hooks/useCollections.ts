import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { collectionItemsKey } from "@/lib/invalidateArtifactQueries";
import { INDEX_PAGE } from "@/lib/publicIndex";
import type { ArtifactListTable } from "@/lib/artifactListColumns";
import { toast } from "sonner";
import type {
  Collection,
  CollectionItem,
  CollectionWithOwner,
} from "@/types/collection";

export function useCollections(userId?: string) {
  return useQuery({
    queryKey: ["collections", userId],
    queryFn: async () => {
      let query = supabase
        .from("collections")
        .select(
          `
          *,
          profiles:owner_id (id, display_name, avatar_url),
          collection_items (count)
        `,
        )
        .order("created_at", { ascending: false });

      if (userId) {
        query = query.eq("owner_id", userId);
      } else {
        query = query.eq("is_public", true);
      }

      const { data, error } = await query;
      if (error) throw error;

      // The count comes embedded in the same request. Until 2026-09-16 this
      // issued one extra count query per collection.
      return (data || []).map((collection) => {
        const { collection_items, ...rest } = collection;
        return {
          ...rest,
          owner: collection.profiles,
          item_count: collection_items?.[0]?.count ?? 0,
        } as CollectionWithOwner;
      });
    },
  });
}

/**
 * One collection with its owner, or null when none with this id is visible
 * to the caller. The route loader and the page's query both read it here.
 */
export async function fetchCollection(
  id: string,
): Promise<CollectionWithOwner | null> {
  const { data, error } = await supabase
    .from("collections")
    .select(
      `
      *,
      profiles:owner_id (id, display_name, avatar_url)
    `,
    )
    .eq("id", id)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  return {
    ...data,
    owner: data.profiles,
  } as CollectionWithOwner;
}

/**
 * The collection, seeded with the route loader's row when there is one, so
 * the first render shows it without asking again; it is fetched again only
 * after a change invalidates it.
 */
export function useCollection(id: string, initial?: CollectionWithOwner) {
  return useQuery({
    queryKey: ["collection", id],
    queryFn: () => fetchCollection(id),
    enabled: !!id,
    initialData: initial,
    staleTime: initial ? 60_000 : 0,
  });
}

function collectionItem(row: Tables<"collection_items">): CollectionItem {
  // The database CHECK constraint limits the kind; generated types use text.
  return { ...row, item_type: row.item_type as CollectionItem["item_type"] };
}

export function useCollectionItems(collectionId: string) {
  return useQuery({
    queryKey: collectionItemsKey(collectionId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("collection_items")
        .select("*")
        .eq("collection_id", collectionId)
        .order("sort_order", { ascending: true });

      if (error) throw error;
      return data.map(collectionItem);
    },
    enabled: !!collectionId,
  });
}

/** The fields the collection pages read from any item, whatever its type. */
export interface CollectionItemSummary {
  id: string;
  slug: string | null;
  title: string;
  description: string | null;
}

// "claw" rows can still exist in old collections; the table is gone.
export const COLLECTION_ITEM_TABLES: Record<
  CollectionItem["item_type"],
  ArtifactListTable | null
> = {
  prompt: "prompts",
  skill: "skills",
  workflow: "workflows",
  prompt_kit: "prompt_kits",
  claw: null,
};

async function resolveCollectionItemDetails(
  items: CollectionItem[],
  signal: AbortSignal,
) {
  const idsByType = new Map<CollectionItem["item_type"], Set<string>>();
  for (const item of items) {
    if (!COLLECTION_ITEM_TABLES[item.item_type]) continue;
    const ids = idsByType.get(item.item_type) ?? new Set<string>();
    ids.add(item.item_id);
    idsByType.set(item.item_type, ids);
  }

  const details: Record<string, CollectionItemSummary> = {};
  await Promise.all(
    [...idsByType].map(async ([type, ids]) => {
      const table = COLLECTION_ITEM_TABLES[type];
      if (!table) return;
      const itemIds = [...ids];
      // Bound the GET URL as well as the number of rows PostgREST can return.
      const batchSize = 100;
      for (let start = 0; start < itemIds.length; start += batchSize) {
        const { data, error } = await supabase
          .from(table)
          .select("id, slug, title, description")
          .in("id", itemIds.slice(start, start + batchSize))
          .abortSignal(signal);
        if (error) throw error;
        for (const row of data ?? []) {
          details[`${type}:${row.id}`] = row;
        }
      }
    }),
  );
  return details;
}

/** Resolve member rows under the caller's artifact visibility rules. */
export function useCollectionItemDetails(items: CollectionItem[] | undefined) {
  const key =
    items
      ?.map((item) => `${item.item_type}:${item.item_id}`)
      .sort()
      .join(",") ?? "";

  return useQuery({
    queryKey: ["collection-item-details", key],
    queryFn: ({ signal }) => resolveCollectionItemDetails(items ?? [], signal),
    enabled: !!items?.length,
  });
}

export function useVisitorCollectionItems(collectionId: string) {
  return useQuery({
    queryKey: [...collectionItemsKey(collectionId), "visitor"],
    enabled: !!collectionId,
    refetchOnMount: "always",
    queryFn: async ({ signal }) => {
      const items: CollectionItem[] = [];
      let after: CollectionItem | undefined;
      for (;;) {
        const page = supabase
          .from("collection_items")
          .select("*")
          .eq("collection_id", collectionId)
          .order("item_type", { ascending: true })
          .order("item_id", { ascending: true })
          .limit(INDEX_PAGE)
          .abortSignal(signal);
        // The unique member key within a collection survives UUID and position edits.
        const { data, error } = await (after
          ? page.or(
              `item_type.gt.${after.item_type},and(item_type.eq.${after.item_type},item_id.gt.${after.item_id})`,
            )
          : page);
        if (error) throw error;
        const members = data.map(collectionItem);
        items.push(...members);
        if (data.length < INDEX_PAGE) break;
        after = members[members.length - 1];
      }

      // Match Postgres's ascending NULLS LAST and preserve membership ID ties.
      items.sort((a, b) => {
        const position =
          (a.sort_order ?? Infinity) - (b.sort_order ?? Infinity);
        return position || a.id.localeCompare(b.id);
      });

      const details = await resolveCollectionItemDetails(items, signal);
      return items.flatMap((item) => {
        const data = details[`${item.item_type}:${item.item_id}`];
        return data ? [{ ...item, data }] : [];
      });
    },
  });
}

/**
 * The caller's own rows of one item type, id and title only, for the "add to
 * collection" picker. Until 2026-09-16 CollectionEdit loaded the whole visible
 * skills and workflows catalogues (every column) and filtered by author in the
 * browser.
 */
export function useOwnItemsForPicker(
  itemType: CollectionItem["item_type"],
  userId: string | undefined,
) {
  const table = COLLECTION_ITEM_TABLES[itemType];
  return useQuery({
    queryKey: ["collection-picker-items", itemType, userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from(table!)
        .select("id, title")
        .eq("author_id", userId!)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!userId && !!table,
  });
}

export function useCreateCollection() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: {
      title: string;
      description?: string;
      is_public: boolean;
      owner_id: string;
    }) => {
      const { data: collection, error } = await supabase
        .from("collections")
        .insert(data)
        .select()
        .single();

      if (error) throw error;
      return collection;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["collections"] });
      toast.success("Collection created!");
    },
    onError: (error) => {
      console.error("Error creating collection:", error);
      toast.error("Failed to create collection");
    },
  });
}

export function useUpdateCollection() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      id,
      ...data
    }: {
      id: string;
      title?: string;
      // null clears the description; undefined is dropped by JSON and leaves it.
      description?: string | null;
      is_public?: boolean;
    }) => {
      const { data: collection, error } = await supabase
        .from("collections")
        .update(data)
        .eq("id", id)
        .select()
        .single();

      if (error) throw error;
      return collection;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["collections"] });
      queryClient.invalidateQueries({ queryKey: ["collection", variables.id] });
      toast.success("Collection updated!");
    },
    onError: (error) => {
      console.error("Error updating collection:", error);
      toast.error("Failed to update collection");
    },
  });
}

export function useDeleteCollection() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("collections")
        .delete()
        .eq("id", id);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["collections"] });
      toast.success("Collection deleted!");
    },
    onError: (error) => {
      console.error("Error deleting collection:", error);
      toast.error("Failed to delete collection");
    },
  });
}

export function useAddToCollection() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: {
      collection_id: string;
      item_type: "prompt" | "skill" | "workflow" | "prompt_kit" | "claw";
      item_id: string;
    }) => {
      // Get current max sort_order
      const { data: items } = await supabase
        .from("collection_items")
        .select("sort_order")
        .eq("collection_id", data.collection_id)
        .order("sort_order", { ascending: false })
        .limit(1);

      const sortOrder =
        items && items.length > 0 ? (items[0].sort_order ?? 0) + 1 : 0;

      const { error } = await supabase
        .from("collection_items")
        .insert({ ...data, sort_order: sortOrder });

      if (error) throw error;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: collectionItemsKey(variables.collection_id),
      });
      queryClient.invalidateQueries({ queryKey: ["collections"] });
      toast.success("Added to collection!");
    },
    onError: (error: any) => {
      if (error.code === "23505") {
        toast.error("Item already in collection");
      } else {
        console.error("Error adding to collection:", error);
        toast.error("Failed to add to collection");
      }
    },
  });
}

/**
 * Adds several items in one insert, keeping their order, with no toast of its
 * own. Cloning a collection used to add item by item, one round trip and one
 * "Added to collection!" toast per item.
 */
export function useAddItemsToCollection() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      collectionId,
      items,
    }: {
      collectionId: string;
      items: { item_type: string; item_id: string }[];
    }) => {
      if (items.length === 0) return;
      const { error } = await supabase.from("collection_items").insert(
        items.map((item, index) => ({
          collection_id: collectionId,
          item_type: item.item_type,
          item_id: item.item_id,
          sort_order: index,
        })),
      );
      if (error) throw error;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: collectionItemsKey(variables.collectionId),
      });
      queryClient.invalidateQueries({ queryKey: ["collections"] });
    },
  });
}

export function useRemoveFromCollection() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      collectionId,
      itemId,
    }: {
      collectionId: string;
      itemId: string;
    }) => {
      const { error } = await supabase
        .from("collection_items")
        .delete()
        .eq("collection_id", collectionId)
        .eq("id", itemId);

      if (error) throw error;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: collectionItemsKey(variables.collectionId),
      });
      queryClient.invalidateQueries({ queryKey: ["collections"] });
      toast.success("Removed from collection!");
    },
    onError: (error) => {
      console.error("Error removing from collection:", error);
      toast.error("Failed to remove from collection");
    },
  });
}

export function useUpdateItemOrder() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      collectionId,
      items,
    }: {
      collectionId: string;
      items: { id: string; sort_order: number }[];
    }) => {
      for (const item of items) {
        const { error } = await supabase
          .from("collection_items")
          .update({ sort_order: item.sort_order })
          .eq("id", item.id);

        if (error) throw error;
      }
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({
        queryKey: collectionItemsKey(variables.collectionId),
      });
    },
    onError: (error) => {
      console.error("Error updating order:", error);
      toast.error("Failed to update order");
    },
  });
}
