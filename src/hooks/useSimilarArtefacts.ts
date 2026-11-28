import type { Database } from "@/integrations/supabase/types";
import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";

export type SimilarArtefactType =
  "prompt" | "skill" | "workflow" | "prompt-kit";

type RpcRows = Database["public"]["Functions"];

type SimilarRpc =
  | "get_similar_prompts"
  | "get_similar_skills"
  | "get_similar_workflows"
  | "get_similar_prompt_kits";

// The generated schema may lag the migration and cannot express nullable
// columns in TABLE returns. The similarity RPCs return the stored slug as-is.
type SimilarRow<Rpc extends SimilarRpc> = Omit<
  RpcRows[Rpc]["Returns"][number],
  "slug" | "author_id" | "team_id" | "description"
> & {
  slug: string | null;
  author_id: string | null;
  team_id: string | null;
  description: string | null;
};

export type SimilarPrompt = SimilarRow<"get_similar_prompts">;
export type SimilarSkill = SimilarRow<"get_similar_skills">;
export type SimilarWorkflow = SimilarRow<"get_similar_workflows">;
export type SimilarPromptKit = SimilarRow<"get_similar_prompt_kits">;

export type SimilarItem =
  SimilarPrompt | SimilarSkill | SimilarWorkflow | SimilarPromptKit;

export function useSimilarPrompts(promptId: string | undefined, limit = 6) {
  const [items, setItems] = useState<SimilarPrompt[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!promptId) {
      setLoading(false);
      return;
    }

    // Captured after the guard: the async function below closes over the
    // parameter, so the narrowing above does not reach inside it.
    const targetId = promptId;

    async function fetchSimilar() {
      setLoading(true);
      try {
        const { data, error } = await supabase
          .rpc("get_similar_prompts", {
            target_id: targetId,
            match_limit: limit,
          })
          .overrideTypes<SimilarPrompt[], { merge: false }>();

        if (error) {
          console.error("Error fetching similar prompts:", error);
          setItems([]);
        } else {
          setItems(data || []);
        }
      } catch (err) {
        console.error("Failed to fetch similar prompts:", err);
        setItems([]);
      } finally {
        setLoading(false);
      }
    }

    fetchSimilar();
  }, [promptId, limit]);

  return { items, loading };
}

export function useSimilarSkills(skillId: string | undefined, limit = 6) {
  const [items, setItems] = useState<SimilarSkill[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!skillId) {
      setLoading(false);
      return;
    }

    // Captured after the guard: the async function below closes over the
    // parameter, so the narrowing above does not reach inside it.
    const targetId = skillId;

    async function fetchSimilar() {
      setLoading(true);
      try {
        const { data, error } = await supabase
          .rpc("get_similar_skills", {
            target_id: targetId,
            match_limit: limit,
          })
          .overrideTypes<SimilarSkill[], { merge: false }>();

        if (error) {
          console.error("Error fetching similar skills:", error);
          setItems([]);
        } else {
          setItems(data || []);
        }
      } catch (err) {
        console.error("Failed to fetch similar skills:", err);
        setItems([]);
      } finally {
        setLoading(false);
      }
    }

    fetchSimilar();
  }, [skillId, limit]);

  return { items, loading };
}

export function useSimilarWorkflows(workflowId: string | undefined, limit = 6) {
  const [items, setItems] = useState<SimilarWorkflow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!workflowId) {
      setLoading(false);
      return;
    }

    // Captured after the guard: the async function below closes over the
    // parameter, so the narrowing above does not reach inside it.
    const targetId = workflowId;

    async function fetchSimilar() {
      setLoading(true);
      try {
        const { data, error } = await supabase
          .rpc("get_similar_workflows", {
            target_id: targetId,
            match_limit: limit,
          })
          .overrideTypes<SimilarWorkflow[], { merge: false }>();

        if (error) {
          console.error("Error fetching similar workflows:", error);
          setItems([]);
        } else {
          setItems(data || []);
        }
      } catch (err) {
        console.error("Failed to fetch similar workflows:", err);
        setItems([]);
      } finally {
        setLoading(false);
      }
    }

    fetchSimilar();
  }, [workflowId, limit]);

  return { items, loading };
}

export function useSimilarPromptKits(kitId: string | undefined, limit = 6) {
  const [items, setItems] = useState<SimilarPromptKit[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!kitId) {
      setLoading(false);
      return;
    }

    // Captured after the guard: the async function below closes over the
    // parameter, so the narrowing above does not reach inside it.
    const targetId = kitId;

    async function fetchSimilar() {
      setLoading(true);
      try {
        const { data, error } = await supabase
          .rpc("get_similar_prompt_kits", {
            target_id: targetId,
            match_limit: limit,
          })
          .overrideTypes<SimilarPromptKit[], { merge: false }>();

        if (error) {
          console.error("Error fetching similar prompt kits:", error);
          setItems([]);
        } else {
          setItems(data || []);
        }
      } catch (err) {
        console.error("Failed to fetch similar prompt kits:", err);
        setItems([]);
      } finally {
        setLoading(false);
      }
    }

    fetchSimilar();
  }, [kitId, limit]);

  return { items, loading };
}
