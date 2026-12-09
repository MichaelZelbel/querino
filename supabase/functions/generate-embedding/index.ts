// Edge Function: generate-embedding
// Replaces the n8n embedding webhook. Embeds text as text-embedding-3-small
// (1536 dim — matches existing vector(1536) columns) through whichever
// provider in _shared/embeddings.ts answers, optionally writes the embedding
// into the artefact table directly, and logs token usage.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.119.0";
import { corsHeadersFor } from "../_shared/cors.ts";
import {
  assertCredits,
  CreditsExhaustedError,
  getCallerUserId,
  getServiceClient,
} from "../_shared/llm.ts";
import {
  EMBED_TEXT_FIELDS,
  EMBEDDING_DIMENSIONS,
  embeddableText,
  embedAndCharge,
  type LedgerClient,
} from "../_shared/embeddings.ts";

// EMBEDDING_MODEL, EMBEDDING_DIMENSIONS and MAX_INPUT_CHARS now live in
// _shared/embeddings.ts, so the two functions that embed cannot disagree.

type ItemType = "prompt" | "skill" | "workflow" | "prompt_kit";
const VALID_TYPES: ItemType[] = ["prompt", "skill", "workflow", "prompt_kit"];

Deno.serve(async (req) => {
  const corsHeaders = corsHeadersFor(req);
  const json = (payload: unknown, status: number) =>
    new Response(JSON.stringify(payload), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // 1. Auth
    let userId: string;
    try {
      userId = await getCallerUserId(req);
    } catch (e) {
      return json({ error: "Unauthorized", details: String(e) }, 401);
    }

    // 2. Input
    const body = await req.json().catch(() => ({}));
    // With an itemId the text is the item's own, read below. The body's text
    // is used only for a query-only call (no itemId): until 2026-12-09 it was
    // embedded and stored for the item, so an author could give their item the
    // vector of someone else's popular prompt and rank first in semantic
    // search and "similar items".
    let text = typeof body?.text === "string" ? body.text : "";
    const itemType = body?.itemType as ItemType | undefined;
    const itemId = body?.itemId as string | undefined;

    if (!itemId && !text.trim()) {
      return json({ error: "Missing 'text'" }, 400);
    }
    if (itemType && !VALID_TYPES.includes(itemType)) {
      return json(
        {
          error: `Invalid itemType. Must be one of: ${VALID_TYPES.join(", ")}`,
        },
        400,
      );
    }
    if ((itemType && !itemId) || (!itemType && itemId)) {
      return json(
        { error: "itemType and itemId must be provided together" },
        400,
      );
    }

    // 3. Credit gate — usage is ledgered below, but without this check a
    // zero-balance user could loop the endpoint and drive OpenAI spend
    // indefinitely. Callers (semantic merge) fall back to keyword search.
    try {
      await assertCredits(userId);
    } catch (e) {
      if (e instanceof CreditsExhaustedError) {
        return json({ error: e.message, code: "credits_exhausted" }, 402);
      }
      throw e;
    }

    const sb = getServiceClient();

    // 4. Ownership, before anything is paid for. update_embedding() is
    //    SECURITY DEFINER with no ownership check and is no longer callable by
    //    `authenticated`, so the check lives here: you may only rewrite the
    //    vector of your own artefact. Until 2026-09-16 this ran after the
    //    provider call, so a 403 still cost an embedding.
    const TABLES: Record<ItemType, string> = {
      prompt: "prompts",
      skill: "skills",
      workflow: "workflows",
      prompt_kit: "prompt_kits",
    };
    if (itemType && itemId) {
      const { data: ownerRow, error: ownErr } = await sb
        .from(TABLES[itemType])
        .select(["author_id", ...EMBED_TEXT_FIELDS].join(", "))
        .eq("id", itemId)
        .maybeSingle();

      if (ownErr) {
        console.error("[generate-embedding] ownership lookup failed:", ownErr);
        return json({ error: "Failed to verify ownership" }, 500);
      }
      const owner = ownerRow as unknown as Record<string, unknown> | null;
      if (!owner) {
        return json({ error: "Item not found" }, 404);
      }
      if (owner.author_id !== userId) {
        return json({ error: "Forbidden: you do not own this item" }, 403);
      }
      text = embeddableText(owner, EMBED_TEXT_FIELDS);
      if (!text.trim()) {
        return json({ error: "This item has no text to embed" }, 400);
      }
    }

    // 5. Turn it into a vector, whichever provider is answering today, and
    //    charge for it.
    //
    //    This used to call OpenAI directly. On 23 August the OpenAI balance hit
    //    zero and every call here returned 429, which the semantic-merge caller
    //    catches and turns into an empty list on purpose, so concept search on
    //    the website silently became keyword search. _shared/embeddings.ts
    //    tries each configured provider before giving up.
    //
    //    Since 2026-09-30 the charge is reserved before the provider is paid
    //    and settled after, like every call through callLovableAI. The check
    //    in step 3 only asks for a balance above zero, which one token left
    //    passed for any number of parallel calls.
    const charged = await embedAndCharge(
      sb as unknown as LedgerClient,
      userId,
      text,
      {
        feature: "embedding",
        metadata: { itemType: itemType ?? null, itemId: itemId ?? null },
      },
    );
    if (!charged.ok) {
      if (charged.reason === "credits_exhausted") {
        return json(
          {
            error:
              "You do not have enough AI credits left for this request. They will reset shortly, or contact support@querino.ai.",
            code: "credits_exhausted",
          },
          402,
        );
      }
      if (charged.reason === "credit_check_failed") {
        console.error(
          "[generate-embedding] reserve_llm_credits error:",
          charged.detail,
        );
        return json(
          {
            error:
              "AI features are temporarily unavailable (credit check failed). Please try again in a moment.",
          },
          503,
        );
      }
      // The provider's own message names models, keys and account state,
      // which a caller has no business reading. It stays in the log.
      console.error(
        "[generate-embedding] no provider could answer:",
        charged.detail,
      );
      return json({ error: "Embedding provider error" }, 502);
    }

    const result = charged.result;
    const embedding = result.embedding;
    const totalTokens = result.totalTokens;

    // 6. Optional: persist into the right artefact table. Ownership was
    //    checked in step 4, before the paid call.
    let written = false;
    if (itemType && itemId) {
      const embeddingStr = `[${embedding.join(",")}]`;
      const { error: updErr } = await sb.rpc("update_embedding", {
        p_item_type: itemType,
        p_item_id: itemId,
        p_embedding: embeddingStr,
      });
      if (updErr) {
        console.error("[generate-embedding] update_embedding error:", updErr);
        return json(
          {
            error: "Failed to persist embedding",
            details: updErr.message,
            embedding,
            dimensions: EMBEDDING_DIMENSIONS,
            written: false,
          },
          500,
        );
      }
      written = true;
    }

    return json(
      {
        embedding,
        dimensions: EMBEDDING_DIMENSIONS,
        model: result.model,
        tokens: totalTokens,
        written,
      },
      200,
    );
  } catch (e) {
    // The detail stays in the logs. It used to be returned to the caller, and
    // an unhandled error here carries provider messages and configuration
    // names that a caller has no business reading.
    console.error("[generate-embedding] unhandled:", e);
    return json({ error: "Internal error" }, 500);
  }
});
