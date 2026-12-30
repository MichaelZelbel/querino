/**
 * Tokens in one credit, used only when `ai_credit_settings` cannot be read. The
 * database is the one that charges. It said 200 until 2026-12-30, so a failed
 * read showed ten times the credits a person had.
 */
export const DEFAULT_TOKENS_PER_CREDIT = 2000;
