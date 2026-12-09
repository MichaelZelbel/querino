// What a creator link's check decides (#47), kept apart from the worker's I/O
// so every state change can be tested with a stubbed classifier.
//
// An AI provider failure never reaches decideLinkOutcome: the worker throws
// before it, the queue row takes the usual retry path, and the link keeps the
// status it had (a new link stays 'pending', so it is neither shown nor a
// strike).

import { type LinkPage, NOT_WEB_PAGE_REASON } from "./linkFetch.ts";
import {
  moderationCategoryLabel,
  type AIClassification,
} from "./moderationQueue.ts";

const FINAL_ADDRESS_CHARS = 300;

/**
 * Whether an already rejected link of the author, with the same address,
 * means this one need not strike again. A link rejected as "not a web page"
 * never struck, so it must not shield a later rejection of the page itself.
 */
export function shieldsLaterStrike(rejectedLink: {
  reason: string | null;
}): boolean {
  return rejectedLink.reason !== NOT_WEB_PAGE_REASON;
}

export type LinkCheckResult =
  // `notWebPage`: the address answered, but with a file or something else that
  // is not a page. The link is not shown, and nobody is struck for it.
  | { reachable: false; reason: string; notWebPage?: boolean }
  | { reachable: true; classification: AIClassification };

export interface LinkOutcome {
  kind: "approved" | "rejected" | "unreachable";
  /** The patch for the creator_links row. */
  link: {
    status: "approved" | "rejected" | "unreachable";
    reason: string | null;
    checked_at: string;
    check_failures: number;
    /** Set only when the link is approved: the address has passed a check once. */
    approved_at?: string;
  };
  /** The patch for the moderation_review_queue row. */
  queue: {
    status: "reviewed" | "violation";
    ai_category: string;
    ai_confidence: number | null;
    ai_reason: string;
  };
  /** A rejection is a violation: the moderation event and the email. */
  enforce: boolean;
  /**
   * Whether the author also gets a strike (five suspend the account). Only a
   * rejection of an address that is new or changed, and that none of the
   * author's other links was already rejected for.
   */
  strike: boolean;
}

/** What the worker knows about the link beyond the page. */
export interface LinkCheckContext {
  /**
   * True when this address has never been approved (creator_links.approved_at
   * is null): the author is answerable for what they just submitted. False for
   * a re-check of an address that was approved once: a domain that lapses
   * later is no new act of the author. A link that was only unreachable, or
   * rejected as not a web page, was never approved, so it can still strike.
   */
  firstCheck: boolean;
  /** True when another link of the same author with the same address is already rejected. */
  sameAddressAlreadyRejected: boolean;
}

const FIRST_CHECK: LinkCheckContext = {
  firstCheck: true,
  sameAddressAlreadyRejected: false,
};

/**
 * The outcome of one check. An unreachable page is not a violation; it only
 * adds to check_failures, which decides whether the retry sweep
 * (enqueue_due_creator_link_checks) tries it again. An unsafe verdict hides the link
 * only at `threshold` confidence or above, as text moderation does.
 */
export function decideLinkOutcome(
  result: LinkCheckResult,
  previousFailures: number,
  threshold: number,
  now: Date,
  context: LinkCheckContext = FIRST_CHECK,
): LinkOutcome {
  const checked_at = now.toISOString();

  if (!result.reachable && result.notWebPage) {
    return {
      kind: "rejected",
      link: {
        status: "rejected",
        reason: result.reason,
        checked_at,
        check_failures: 0,
      },
      queue: {
        status: "reviewed",
        ai_category: "not_a_web_page",
        ai_confidence: null,
        ai_reason: `Not classified: ${result.reason}`,
      },
      enforce: false,
      strike: false,
    };
  }

  if (!result.reachable) {
    return {
      kind: "unreachable",
      link: {
        status: "unreachable",
        reason: result.reason,
        checked_at,
        check_failures: Math.max(0, previousFailures) + 1,
      },
      queue: {
        status: "reviewed",
        ai_category: "unreachable",
        ai_confidence: null,
        ai_reason: `Not classified: ${result.reason}`,
      },
      enforce: false,
      strike: false,
    };
  }

  const c = result.classification;
  if (!c.safe && c.confidence >= threshold) {
    return {
      kind: "rejected",
      link: {
        status: "rejected",
        // The author reads this. The classifier's own reason may quote the
        // page, and the page may be one the guard was tricked into fetching
        // (see the DNS rebinding limit in linkFetch.ts), so only the category.
        reason: moderationCategoryLabel(c.category),
        checked_at,
        check_failures: 0,
      },
      queue: {
        status: "violation",
        ai_category: c.category,
        ai_confidence: c.confidence,
        ai_reason: c.reason,
      },
      enforce: true,
      strike: context.firstCheck && !context.sameAddressAlreadyRejected,
    };
  }

  return {
    kind: "approved",
    link: {
      status: "approved",
      reason: null,
      checked_at,
      check_failures: 0,
      approved_at: checked_at,
    },
    queue: {
      status: "reviewed",
      ai_category: c.category || "none",
      ai_confidence: c.confidence,
      ai_reason: c.reason,
    },
    enforce: false,
    strike: false,
  };
}

/**
 * What the classifier reads for one link: its name, judged with the text
 * categories, and the page, judged as a destination. Everything the page
 * owner chose sits inside the fence (the final address too: a redirect target
 * is theirs), each field capped, and no field can close it early.
 */
export function linkClassifierInput(
  label: string,
  page: Extract<LinkPage, { ok: true }>,
): string {
  return [
    `Link name: ${unfenced(label) || "(none)"}`,
    `Final domain: ${unfenced(page.finalDomain)}`,
    "<<<PAGE TEXT",
    `Content type: ${unfenced(page.contentType) || "(unknown)"}`,
    `Final address: ${unfenced(page.finalUrl).slice(0, FINAL_ADDRESS_CHARS)}`,
    `Page title: ${unfenced(page.title) || "(none)"}`,
    `Meta description: ${unfenced(page.description) || "(none)"}`,
    unfenced(page.excerpt) || "(no visible text)",
    "PAGE TEXT>>>",
  ].join("\n");
}

function unfenced(text: string): string {
  return text.replace(/<{3,}/g, "<").replace(/>{3,}/g, ">");
}
