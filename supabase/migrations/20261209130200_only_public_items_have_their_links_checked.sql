-- Only links on public items are checked, and text reviews go first.
--
-- What was wrong. enqueue_creator_link_check and the hourly sweep
-- (20261119140000) filed a page fetch plus an AI call for every link change
-- and every due link, public item or not. The review queue is claimed oldest
-- first, five rows per two-minute run, so hundreds of private items with
-- changing links held up the review of real public text for hours, and each
-- one cost an AI call for a link nobody can see.
--
-- What it changes.
--   * A link change files a check only when its item is public; the hourly
--     sweep likewise only picks links of public items (pending ones included).
--   * When an item becomes public, its link is checked at once if it is
--     still pending (a new trigger on the four tables).
--   * Checks already waiting for an item that is not public are removed; the
--     publish trigger files them again if the item goes public.
--   * claim_moderation_review_queue takes every waiting text review before any
--     link check, then oldest first as before.
--
-- No table, view or sequence is created, so no grants change.

CREATE OR REPLACE FUNCTION public.enqueue_creator_link_check()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_author uuid;
BEGIN
  IF TG_OP = 'UPDATE'
     AND NEW.url IS NOT DISTINCT FROM OLD.url
     AND NEW.label IS NOT DISTINCT FROM OLD.label THEN
    RETURN NULL;
  END IF;
  -- A link nobody can see is not worth a fetch and an AI call. When the item
  -- goes public, enqueue_creator_link_check_on_publish files it.
  IF NOT public.is_item_public(NEW.item_type, NEW.item_id) THEN
    RETURN NULL;
  END IF;
  v_author := public.creator_link_item_author(NEW.item_type, NEW.item_id);
  IF v_author IS NULL THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.moderation_review_queue
    (item_type, item_id, user_id, editor_id, content_snapshot, status)
  VALUES
    ('creator_link', NEW.id, v_author, v_author, left(NEW.label || E'\n' || NEW.url, 5000), 'pending')
  ON CONFLICT (item_type, item_id) WHERE status = 'pending' DO UPDATE
    SET content_snapshot = EXCLUDED.content_snapshot;

  RETURN NULL;
END;
$fn$;

REVOKE ALL ON FUNCTION public.enqueue_creator_link_check() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.enqueue_creator_link_check() FROM anon;
REVOKE ALL ON FUNCTION public.enqueue_creator_link_check() FROM authenticated;

-- The link of an item that has just become public is checked now, not when
-- the hourly sweep gets to it.
CREATE OR REPLACE FUNCTION public.enqueue_creator_link_check_on_publish()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_type text;
  v_now_public boolean;
  v_was_public boolean := false;
BEGIN
  IF TG_TABLE_NAME = 'prompts' THEN
    v_type := 'prompt';
    v_now_public := coalesce(NEW.is_public, false);
    IF TG_OP = 'UPDATE' THEN v_was_public := coalesce(OLD.is_public, false); END IF;
  ELSE
    v_type := CASE TG_TABLE_NAME
                WHEN 'skills'      THEN 'skill'
                WHEN 'workflows'   THEN 'workflow'
                WHEN 'prompt_kits' THEN 'prompt_kit'
              END;
    v_now_public := coalesce(NEW.published, false);
    IF TG_OP = 'UPDATE' THEN v_was_public := coalesce(OLD.published, false); END IF;
  END IF;

  IF v_type IS NULL OR NOT v_now_public OR v_was_public OR NEW.author_id IS NULL THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.moderation_review_queue
    (item_type, item_id, user_id, editor_id, content_snapshot, status)
  SELECT 'creator_link', l.id, NEW.author_id, NEW.author_id,
         left(l.label || E'\n' || l.url, 5000), 'pending'
    FROM public.creator_links l
   WHERE l.item_type = v_type
     AND l.item_id = NEW.id
     AND l.status = 'pending'
  ON CONFLICT (item_type, item_id) WHERE status = 'pending' DO NOTHING;

  RETURN NULL;
END;
$fn$;

REVOKE ALL ON FUNCTION public.enqueue_creator_link_check_on_publish() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.enqueue_creator_link_check_on_publish() FROM anon;
REVOKE ALL ON FUNCTION public.enqueue_creator_link_check_on_publish() FROM authenticated;

DROP TRIGGER IF EXISTS enqueue_creator_link_check_on_publish ON public.prompts;
CREATE TRIGGER enqueue_creator_link_check_on_publish
  AFTER INSERT OR UPDATE OF is_public ON public.prompts
  FOR EACH ROW EXECUTE FUNCTION public.enqueue_creator_link_check_on_publish();
DROP TRIGGER IF EXISTS enqueue_creator_link_check_on_publish ON public.skills;
CREATE TRIGGER enqueue_creator_link_check_on_publish
  AFTER INSERT OR UPDATE OF published ON public.skills
  FOR EACH ROW EXECUTE FUNCTION public.enqueue_creator_link_check_on_publish();
DROP TRIGGER IF EXISTS enqueue_creator_link_check_on_publish ON public.workflows;
CREATE TRIGGER enqueue_creator_link_check_on_publish
  AFTER INSERT OR UPDATE OF published ON public.workflows
  FOR EACH ROW EXECUTE FUNCTION public.enqueue_creator_link_check_on_publish();
DROP TRIGGER IF EXISTS enqueue_creator_link_check_on_publish ON public.prompt_kits;
CREATE TRIGGER enqueue_creator_link_check_on_publish
  AFTER INSERT OR UPDATE OF published ON public.prompt_kits
  FOR EACH ROW EXECUTE FUNCTION public.enqueue_creator_link_check_on_publish();

-- The hourly sweep, as in 20261119140000, over links of public items only.
CREATE OR REPLACE FUNCTION public.enqueue_due_creator_link_checks()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_filed integer;
BEGIN
  INSERT INTO public.moderation_review_queue
    (item_type, item_id, user_id, editor_id, content_snapshot, status)
  SELECT 'creator_link', due.id, due.author, due.author,
         left(due.label || E'\n' || due.url, 5000), 'pending'
    FROM (
      SELECT l.id, l.label, l.url,
             public.creator_link_item_author(l.item_type, l.item_id) AS author
        FROM public.creator_links l
       WHERE public.is_item_public(l.item_type, l.item_id)
         -- A suspended author's link that is not approved is never fetched
         -- (ai-moderate-content), so it is not filed. An approved one is still
         -- re-checked, which can only hide it.
         AND (l.status = 'approved' OR NOT EXISTS (
               SELECT 1 FROM public.user_suspensions s
                WHERE s.user_id = public.creator_link_item_author(l.item_type, l.item_id)
                  AND s.suspended
                  AND (s.suspended_until IS NULL OR s.suspended_until > now())
             ))
         AND NOT EXISTS (
               SELECT 1 FROM public.moderation_review_queue q
                WHERE q.item_type = 'creator_link'
                  AND q.item_id = l.id
                  AND (q.status IN ('pending', 'processing')
                       OR (l.status = 'pending' AND q.created_at > now() - interval '6 hours'))
             )
         AND (    l.status = 'pending'
              OR (l.status = 'unreachable' AND l.check_failures < 4
                  AND l.checked_at < now() - interval '6 hours')
              OR (l.status = 'approved' AND l.checked_at < now() - interval '30 days'))
       ORDER BY coalesce(l.checked_at, l.created_at), l.id
       LIMIT 100
    ) due
   WHERE due.author IS NOT NULL
  ON CONFLICT (item_type, item_id) WHERE status = 'pending' DO NOTHING;

  GET DIAGNOSTICS v_filed = ROW_COUNT;
  RETURN v_filed;
END;
$fn$;

REVOKE ALL ON FUNCTION public.enqueue_due_creator_link_checks() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.enqueue_due_creator_link_checks() FROM anon;
REVOKE ALL ON FUNCTION public.enqueue_due_creator_link_checks() FROM authenticated;
GRANT EXECUTE ON FUNCTION public.enqueue_due_creator_link_checks() TO service_role;

-- Checks already waiting for an item that is not public.
DELETE FROM public.moderation_review_queue q
 WHERE q.item_type = 'creator_link'
   AND q.status = 'pending'
   AND NOT EXISTS (
     SELECT 1 FROM public.creator_links l
      WHERE l.id = q.item_id
        AND public.is_item_public(l.item_type, l.item_id)
   );

-- Text reviews before link checks, then oldest first. Same signature and
-- result as 20261007120300, so it replaces the function in place.
CREATE OR REPLACE FUNCTION public.claim_moderation_review_queue(
  batch_size integer DEFAULT 5,
  stale_after interval DEFAULT '00:10:00'::interval
)
RETURNS TABLE(id uuid, item_type text, item_id uuid, user_id uuid,
              editor_id uuid, editors_mixed boolean, content_snapshot text,
              retry_count integer)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
  WITH claimable AS (
    SELECT q.id
      FROM public.moderation_review_queue q
     WHERE q.status = 'pending'
        OR (q.status = 'processing'
            AND q.claimed_at IS NOT NULL
            AND q.claimed_at < now() - stale_after)
     ORDER BY (q.item_type = 'creator_link'), q.created_at, q.id
     LIMIT greatest(batch_size, 0)
     FOR UPDATE SKIP LOCKED
  )
  UPDATE public.moderation_review_queue q
     SET status = 'processing',
         claimed_at = now()
    FROM claimable c
   WHERE q.id = c.id
  RETURNING q.id, q.item_type, q.item_id, q.user_id, q.editor_id,
            q.editors_mixed, q.content_snapshot, q.retry_count;
$fn$;

REVOKE ALL ON FUNCTION public.claim_moderation_review_queue(integer, interval) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.claim_moderation_review_queue(integer, interval) FROM anon;
REVOKE ALL ON FUNCTION public.claim_moderation_review_queue(integer, interval) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.claim_moderation_review_queue(integer, interval) TO service_role;
