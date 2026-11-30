import type { Tables } from "@/integrations/supabase/types";

export interface Collection {
  id: string;
  owner_id: string;
  title: string;
  description: string | null;
  is_public: boolean;
  created_at: string;
  updated_at: string;
}

export type CollectionItem = Omit<Tables<"collection_items">, "item_type"> & {
  item_type: "prompt" | "skill" | "workflow" | "prompt_kit" | "claw";
};

export interface CollectionWithOwner extends Collection {
  owner?: {
    id: string;
    display_name: string | null;
    avatar_url: string | null;
  };
  item_count?: number;
}
