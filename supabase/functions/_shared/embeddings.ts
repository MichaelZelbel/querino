// One place that turns text into a vector.
//
// WHY THIS FILE EXISTS (23 August 2026)
//
// Two functions called https://api.openai.com/v1/embeddings directly, with the
// same model name written out in each. On 23 August the OpenAI account ran out
// of credit, and every embedding call in the project started coming back
//
//   429 "You have no credits remaining."
//
// Nothing anywhere said so. backfill-embeddings counted the failures into a
// response nobody was reading, and generate-embedding's caller
// (useSemanticMerge) catches its own errors and returns an empty list on
// purpose, so concept search on the website quietly became keyword search and
// looked exactly like a site where nothing matched.
//
// So the provider is now a list rather than a constant. If the first one
// cannot answer, the next one does.
//
// THE ONE RULE FOR ADDING A PROVIDER
//
// Every vector in the database was made by text-embedding-3-small. Similarity
// is only meaningful between vectors from the SAME model, and a vector from a
// different model does not error, it just returns confident nonsense. So a new
// provider has to serve that exact model, and you check it rather than trust
// the model string.
//
// The check that matters: embed a row whose vector is already stored, and take
// the cosine similarity of the two. OpenRouter was added after scoring
// 1.000000 against a stored OpenAI vector, which is the same model answering.
// Anything below about 0.98 is a different model wearing the same name.

export const EMBEDDING_MODEL = "text-embedding-3-small";
export const EMBEDDING_DIMENSIONS = 1536;
/**
 * A hard ceiling on characters, whatever the token estimate says, so a huge
 * artifact is never sent whole.
 */
export const MAX_INPUT_CHARS = 30_000;
/**
 * text-embedding-3-small refuses more than 8,191 tokens. The budget sits below
 * that because the count is an estimate.
 */
export const MAX_INPUT_TOKENS = 7_000;

/**
 * An upper-bound guess at how many tokens one character costs.
 *
 * Until 2026-09-16 input was cut at 8,000 characters, which is about 2,000
 * tokens of English and more than 8,191 tokens of CJK text, emoji or dense
 * symbols: those rows were refused by the provider and retried for ever. A
 * BPE token never covers less than one UTF-8 byte, so counting a non-ASCII
 * character at its byte length can only overestimate. ASCII letters, digits
 * and spaces merge into tokens of several characters; ASCII punctuation
 * often stands alone.
 */
function estimatedTokenCost(codePoint: number): number {
  if (codePoint < 0x80) {
    const isWordish =
      (codePoint >= 0x30 && codePoint <= 0x39) ||
      (codePoint >= 0x41 && codePoint <= 0x5a) ||
      (codePoint >= 0x61 && codePoint <= 0x7a) ||
      codePoint === 0x20;
    return isWordish ? 0.5 : 1;
  }
  if (codePoint < 0x800) return 2;
  if (codePoint < 0x10000) return 3;
  return 4;
}

/**
 * How many tokens to hold against a caller's balance before embedding `text`:
 * the estimate for the part of it that will actually be sent. The estimate
 * only overstates (see estimatedTokenCost), so the settled charge can only be
 * lower. Never zero, because a reservation of zero tokens is granted by an
 * empty balance.
 */
export function estimateEmbeddingTokens(text: string): number {
  let tokens = 0;
  for (const ch of truncateToTokenBudget(text)) {
    tokens += estimatedTokenCost(ch.codePointAt(0)!);
  }
  return Math.max(1, Math.ceil(tokens));
}

/** Cut text to what the embedding model will accept, by estimated tokens. */
export function truncateToTokenBudget(
  text: string,
  maxTokens: number = MAX_INPUT_TOKENS,
): string {
  let tokens = 0;
  let end = 0;
  for (const ch of text) {
    const cost = estimatedTokenCost(ch.codePointAt(0)!);
    if (tokens + cost > maxTokens || end + ch.length > MAX_INPUT_CHARS) break;
    tokens += cost;
    end += ch.length;
  }
  return text.slice(0, end);
}

/**
 * A provider that has not answered in this long is given up on and the next
 * one is tried. One embedding is a single small request; until 2026-09-30
 * there was no limit at all, so a hung provider held the caller until the
 * platform killed it at 150 s, and the backup provider never got its turn.
 */
export const EMBEDDING_TIMEOUT_MS = 20_000;

export interface Provider {
  /** Short name, for logs and for the response body. */
  name: string;
  url: string;
  apiKey: string;
  /** What this provider calls text-embedding-3-small. */
  model: string;
}

/**
 * Providers in the order they are tried, skipping any whose key is not set.
 *
 * OpenAI first because it is the direct route and the one the stored vectors
 * came from. OpenRouter second because it proxies the identical model and is
 * billed to a different account, so one empty balance cannot take embeddings
 * down on its own.
 */
export function embeddingProviders(): Provider[] {
  const providers: Provider[] = [];

  const openai = Deno.env.get("OPENAI_API_KEY");
  if (openai) {
    providers.push({
      name: "openai",
      url: "https://api.openai.com/v1/embeddings",
      apiKey: openai,
      model: EMBEDDING_MODEL,
    });
  }

  const openrouter = Deno.env.get("OPENROUTER_API_KEY");
  if (openrouter) {
    providers.push({
      name: "openrouter",
      url: "https://openrouter.ai/api/v1/embeddings",
      apiKey: openrouter,
      model: `openai/${EMBEDDING_MODEL}`,
    });
  }

  return providers;
}

export interface EmbeddingResult {
  embedding: number[];
  /** Which provider actually answered. */
  provider: string;
  /** The model string the provider reported, for usage records. */
  model: string;
  promptTokens: number;
  totalTokens: number;
}

export class NoEmbeddingProviderError extends Error {
  /**
   * True when every provider refused this text itself (a 4xx other than 401,
   * 402, 403 or 429), or the text was empty. False when the failure says
   * nothing about the text: no key, no credit, a rate limit, a 5xx, a timeout.
   * The backfill only spends one of a row's attempts on the first kind.
   */
  rowFault: boolean;
  constructor(message: string, rowFault = false) {
    super(message);
    this.rowFault = rowFault;
  }
}

/** Whether an HTTP status from an embedding provider blames the input. */
export function statusBlamesInput(status: number): boolean {
  return (
    status >= 400 &&
    status < 500 &&
    ![401, 402, 403, 404, 408, 429].includes(status)
  );
}

/**
 * Embed one piece of text, trying each configured provider in turn.
 *
 * Throws only when every provider failed, and the message carries what each
 * one said. A caller that swallows this error is how the outage above stayed
 * invisible for as long as it did, so say something.
 */
export async function createEmbedding(
  input: string,
  opts: {
    /** Test seam; the configured providers when absent. */
    providers?: Provider[];
    /** Test seam; the global fetch when absent. */
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
  } = {},
): Promise<EmbeddingResult> {
  const text = truncateToTokenBudget(input);
  if (!text.trim()) throw new NoEmbeddingProviderError("empty text", true);

  const providers = opts.providers ?? embeddingProviders();
  const doFetch = opts.fetchImpl ?? fetch;
  const timeoutMs = opts.timeoutMs ?? EMBEDDING_TIMEOUT_MS;
  if (providers.length === 0) {
    throw new NoEmbeddingProviderError(
      "No embedding provider configured. Set OPENAI_API_KEY or OPENROUTER_API_KEY.",
    );
  }

  const failures: string[] = [];
  // Stays true only while every provider has blamed the text itself.
  let inputBlamed = true;

  for (const provider of providers) {
    try {
      const resp = await doFetch(provider.url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${provider.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ model: provider.model, input: text }),
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (!resp.ok) {
        const body = await resp.text().catch(() => "");
        failures.push(`${provider.name}: ${resp.status} ${body.slice(0, 160)}`);
        if (!statusBlamesInput(resp.status)) inputBlamed = false;
        continue;
      }

      const json = (await resp.json()) as {
        data?: Array<{ embedding?: number[] }>;
        usage?: { prompt_tokens?: number; total_tokens?: number };
        model?: string;
      };

      const embedding = json.data?.[0]?.embedding;
      if (
        !Array.isArray(embedding) ||
        embedding.length !== EMBEDDING_DIMENSIONS
      ) {
        // A wrong length is a different model, and storing it would poison
        // every comparison against it. Refuse rather than write.
        failures.push(
          `${provider.name}: expected ${EMBEDDING_DIMENSIONS} dims, got ${embedding?.length}`,
        );
        inputBlamed = false;
        continue;
      }

      const promptTokens = Number(json.usage?.prompt_tokens ?? 0);
      return {
        embedding,
        provider: provider.name,
        model: json.model || provider.model,
        promptTokens,
        totalTokens: Number(json.usage?.total_tokens ?? promptTokens),
      };
    } catch (e) {
      failures.push(`${provider.name}: ${String(e).slice(0, 160)}`);
      inputBlamed = false;
    }
  }

  throw new NoEmbeddingProviderError(
    `every embedding provider failed — ${failures.join(" | ")}`,
    inputBlamed,
  );
}

/** The columns an artifact's embedding is made from, for every artifact type. */
export const EMBED_TEXT_FIELDS: readonly string[] = [
  "title",
  "description",
  "content",
];

/** The text an artifact is embedded from. One definition, so the backfill and
 *  any future caller cannot drift apart and re-embed the same row forever. */
export function embeddableText(
  row: Record<string, unknown>,
  fields: readonly string[],
): string {
  const joined = fields
    .map((f) => (row[f] ? String(row[f]) : ""))
    .filter(Boolean)
    .join("\n\n");
  return truncateToTokenBudget(joined);
}

// ── Paying for an embedding ──────────────────────────────────────────────────
//
// generate-embedding charges the caller, like every other AI call, and until
// 2026-09-30 it did so the old way: assertCredits asked only for a balance
// above zero, the provider was paid, and the charge was written afterwards.
// One token left bought as many parallel embeddings as the caller could send.
// callLovableAI has held an estimate against the balance before the call since
// 2026-09-16; this is the same sequence for an embedding, through the same
// three ledger functions: reserve, then either settle or release.

/** The one thing this needs from a service-role supabase-js client. */
export interface LedgerClient {
  rpc(
    fn: string,
    args: Record<string, unknown>,
  ): PromiseLike<{ data: unknown; error: { message: string } | null }>;
}

export type ChargedEmbedding =
  | { ok: true; result: EmbeddingResult; reserved: number }
  | {
      ok: false;
      reason: "credits_exhausted" | "credit_check_failed" | "provider_failed";
      detail: string;
    };

/**
 * Embed `text` for `userId` and charge them for it.
 *
 * The reservation is granted by the database only while it still fits the
 * balance, so parallel calls queue on the allowance row instead of all
 * reading the same balance. A provider failure releases it; a success settles
 * it against the real usage in record_llm_usage. A settlement that fails is
 * logged and leaves the estimate charged, never the other way round.
 */
export async function embedAndCharge(
  ledger: LedgerClient,
  userId: string,
  text: string,
  opts: {
    feature: string;
    metadata?: Record<string, unknown>;
    /** Test seam; createEmbedding when absent. */
    embed?: (text: string) => Promise<EmbeddingResult>;
  },
): Promise<ChargedEmbedding> {
  const reserved = estimateEmbeddingTokens(text);

  const { data: granted, error: reserveErr } = await ledger.rpc(
    "reserve_llm_credits_in_period",
    { p_user_id: userId, p_tokens: reserved },
  );
  if (reserveErr) {
    // Fail closed, as callLovableAI does: an unreadable ledger must not turn
    // into free embeddings.
    return {
      ok: false,
      reason: "credit_check_failed",
      detail: reserveErr.message,
    };
  }
  // The period the reservation was taken from; settle and release name it.
  const periodId = typeof granted === "string" ? granted : null;
  if (!periodId) {
    return {
      ok: false,
      reason: "credits_exhausted",
      detail: "reservation refused",
    };
  }

  let result: EmbeddingResult;
  try {
    result = await (opts.embed ?? createEmbedding)(text);
  } catch (e) {
    const { error: releaseErr } = await ledger.rpc("release_llm_credits", {
      p_user_id: userId,
      p_tokens: reserved,
      p_period_id: periodId,
    });
    if (releaseErr) {
      console.error(
        "[embeddings] release_llm_credits error:",
        releaseErr.message,
      );
    }
    return {
      ok: false,
      reason: "provider_failed",
      detail: e instanceof Error ? e.message : String(e),
    };
  }

  try {
    const { error: logErr } = await ledger.rpc("record_llm_usage", {
      p_user_id: userId,
      p_idempotency_key: crypto.randomUUID(),
      p_feature: opts.feature,
      p_provider: result.provider,
      p_model: result.model,
      p_prompt_tokens: result.promptTokens,
      p_completion_tokens: 0,
      p_total_tokens: result.totalTokens,
      p_metadata: opts.metadata ?? {},
      p_reserved_tokens: reserved,
      p_period_id: periodId,
    });
    if (logErr) {
      console.error("[embeddings] record_llm_usage error:", logErr.message);
    }
  } catch (e) {
    console.error("[embeddings] usage logging threw:", e);
  }

  return { ok: true, result, reserved };
}
