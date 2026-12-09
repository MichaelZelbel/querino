-- Every piece of public text is moderated, not just title, description and
-- content (2026-12-09 code review).
--
-- What was wrong. Both publish guards (refuse_publish_while_suspended and
-- enqueue_moderation_on_publish) compared only title, description and content
-- and queued only those three for review. But visitors also read a prompt's
-- summary (it replaces the description on every Discover card) and
-- example_output, a workflow's json (shown when it has no content) and the
-- tags of all four types. A user could publish clean text, pass the review and
-- then rewrite any of those fields with anything, never reviewed, and a
-- suspended account could still rewrite them on public items.
--
-- What it changes. One function, artifact_public_text(table, row), says which
-- columns are public text for each table. Both trigger functions now compare
-- and snapshot through it, and so does the worker, through
-- supabase/functions/_shared/publicText.ts. tests/web/data_publicTextMatchesDatabase_test.ts
-- fails when the two lists disagree. Everything else the two triggers do is
-- exactly as in 20261007120300.
--
-- The columns are listed short ones first (title, summary, tags ...) and the
-- long free-form ones last, because the worker reads only the first ~92,000
-- characters of the joined text.
--
-- The function is called only by the two SECURITY DEFINER triggers, so nobody
-- else may execute it.

CREATE OR REPLACE FUNCTION public.artifact_public_text(p_table text, p_row jsonb)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public, pg_temp
AS $fn$
  SELECT concat_ws(
    E'\n\n',
    VARIADIC array(
      SELECT CASE jsonb_typeof(p_row -> u.col)
               WHEN 'array' THEN (
                 SELECT string_agg(t.v, ' ')
                   FROM jsonb_array_elements_text(p_row -> u.col) AS t(v))
               WHEN 'null' THEN NULL
               ELSE p_row ->> u.col
             END
        FROM unnest(
          CASE p_table
            WHEN 'prompts' THEN array['title','summary','description','tags','category','example_output','content']
            WHEN 'skills' THEN array['title','description','tags','category','content']
            WHEN 'prompt_kits' THEN array['title','description','tags','category','content']
            WHEN 'workflows' THEN array['title','description','tags','filename','category','content','json']
            ELSE array[]::text[]
          END
        ) WITH ORDINALITY AS u(col, n)
       ORDER BY u.n
    )
  );
$fn$;

REVOKE ALL ON FUNCTION public.artifact_public_text(text, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.artifact_public_text(text, jsonb) FROM anon;
REVOKE ALL ON FUNCTION public.artifact_public_text(text, jsonb) FROM authenticated;

CREATE OR REPLACE FUNCTION public.refuse_publish_while_suspended()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_now_public boolean;
  v_was_public boolean := false;
BEGIN
  IF TG_TABLE_NAME = 'prompts' THEN
    v_now_public := coalesce(NEW.is_public, false);
    IF TG_OP = 'UPDATE' THEN v_was_public := coalesce(OLD.is_public, false); END IF;
  ELSE
    v_now_public := coalesce(NEW.published, false);
    IF TG_OP = 'UPDATE' THEN v_was_public := coalesce(OLD.published, false); END IF;
  END IF;

  IF NOT v_now_public OR NEW.author_id IS NULL THEN
    RETURN NEW;
  END IF;

  -- Already public and the text is unchanged: a counter, a sync stamp or an
  -- embedding, never something anyone is publishing.
  IF TG_OP = 'UPDATE' AND v_was_public
     AND public.artifact_public_text(TG_TABLE_NAME, to_jsonb(NEW))
         IS NOT DISTINCT FROM public.artifact_public_text(TG_TABLE_NAME, to_jsonb(OLD)) THEN
    RETURN NEW;
  END IF;

  -- The author, and whoever is making the change if that is someone else.
  IF EXISTS (
    SELECT 1 FROM public.user_suspensions s
     WHERE s.user_id IN (NEW.author_id, auth.uid())
       AND s.suspended
       AND (s.suspended_until IS NULL OR s.suspended_until > now())
  ) THEN
    RAISE EXCEPTION 'This account is suspended and cannot publish. Contact support@querino.ai.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$fn$;

REVOKE ALL ON FUNCTION public.refuse_publish_while_suspended() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.refuse_publish_while_suspended() FROM anon;
REVOKE ALL ON FUNCTION public.refuse_publish_while_suspended() FROM authenticated;

CREATE OR REPLACE FUNCTION public.enqueue_moderation_on_publish()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_item_type  text;
  v_now_public boolean;
  v_was_public boolean := false;
BEGIN
  IF TG_TABLE_NAME = 'prompts' THEN
    v_item_type  := 'prompt';
    v_now_public := coalesce(NEW.is_public, false);
    IF TG_OP = 'UPDATE' THEN v_was_public := coalesce(OLD.is_public, false); END IF;
  ELSE
    v_item_type := CASE TG_TABLE_NAME
                     WHEN 'skills'      THEN 'skill'
                     WHEN 'workflows'   THEN 'workflow'
                     WHEN 'prompt_kits' THEN 'prompt_kit'
                   END;
    v_now_public := coalesce(NEW.published, false);
    IF TG_OP = 'UPDATE' THEN v_was_public := coalesce(OLD.published, false); END IF;
  END IF;

  IF v_item_type IS NULL OR NOT v_now_public OR NEW.author_id IS NULL THEN
    RETURN NULL;
  END IF;

  IF TG_OP = 'UPDATE' AND v_was_public
     AND public.artifact_public_text(TG_TABLE_NAME, to_jsonb(NEW))
         IS NOT DISTINCT FROM public.artifact_public_text(TG_TABLE_NAME, to_jsonb(OLD)) THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.moderation_review_queue
    (item_type, item_id, user_id, editor_id, content_snapshot, status)
  VALUES
    (v_item_type, NEW.id, NEW.author_id, coalesce(auth.uid(), NEW.author_id),
     left(public.artifact_public_text(TG_TABLE_NAME, to_jsonb(NEW)), 5000),
     'pending')
  ON CONFLICT (item_type, item_id) WHERE status = 'pending' DO UPDATE
    SET editors_mixed = moderation_review_queue.editors_mixed
          OR coalesce(moderation_review_queue.editor_id, moderation_review_queue.user_id)
             IS DISTINCT FROM EXCLUDED.editor_id,
        editor_id = EXCLUDED.editor_id,
        content_snapshot = EXCLUDED.content_snapshot;

  RETURN NULL;
END;
$fn$;

REVOKE ALL ON FUNCTION public.enqueue_moderation_on_publish() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.enqueue_moderation_on_publish() FROM anon;
REVOKE ALL ON FUNCTION public.enqueue_moderation_on_publish() FROM authenticated;
