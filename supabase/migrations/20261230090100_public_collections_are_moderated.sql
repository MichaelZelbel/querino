-- A public collection is moderated like everything else that is public.
--
-- What was wrong. Publishing a prompt, skill, workflow or kit files it for the
-- content review, and a suspended account cannot publish one. A collection has
-- a title and a description too, on its own public page and on the
-- Collections list, and had neither check: a suspended account could publish a
-- new collection or rewrite a public one, and no collection was ever reviewed.
--
-- What it changes. The same two checks, for collections:
--   * refuse_collection_publish_while_suspended (BEFORE): a suspended owner,
--     or a suspended teammate making the change, cannot make a collection
--     public or change the text of a public one. Taking it private, deleting
--     it and changes that touch no text still work.
--   * enqueue_collection_moderation (AFTER): a collection that becomes public,
--     or changes its text while public, gets one pending review row, with the
--     person who wrote the text as editor_id.
-- The functions of the four artifact tables are left alone: a collection's
-- owner is owner_id and its text is two columns, so sharing them would mean
-- rewriting functions that work.
--
-- Order. Deploy the edge function ai-moderate-content BEFORE this migration.
-- The version that does not know collections would classify such a row but
-- could not take the collection down.
--
-- Collections that are public already are not filed. They are reviewed at
-- their next change of text.
--
-- No table, view or sequence is created, so no grants change.

CREATE OR REPLACE FUNCTION public.refuse_collection_publish_while_suspended()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
BEGIN
  IF NOT coalesce(NEW.is_public, false) THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND coalesce(OLD.is_public, false)
     AND NEW.title IS NOT DISTINCT FROM OLD.title
     AND NEW.description IS NOT DISTINCT FROM OLD.description THEN
    RETURN NEW;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.user_suspensions s
     WHERE s.user_id IN (NEW.owner_id, auth.uid())
       AND s.suspended
       AND (s.suspended_until IS NULL OR s.suspended_until > now())
  ) THEN
    RAISE EXCEPTION 'This account is suspended and cannot publish. Contact support@querino.ai.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.enqueue_collection_moderation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
BEGIN
  IF NOT coalesce(NEW.is_public, false) OR NEW.owner_id IS NULL THEN
    RETURN NULL;
  END IF;

  IF TG_OP = 'UPDATE' AND coalesce(OLD.is_public, false)
     AND NEW.title IS NOT DISTINCT FROM OLD.title
     AND NEW.description IS NOT DISTINCT FROM OLD.description THEN
    RETURN NULL;
  END IF;

  INSERT INTO public.moderation_review_queue
    (item_type, item_id, user_id, editor_id, content_snapshot, status)
  VALUES
    ('collection', NEW.id, NEW.owner_id, coalesce(auth.uid(), NEW.owner_id),
     left(concat_ws(E'\n\n', NEW.title, NEW.description), 5000), 'pending')
  ON CONFLICT (item_type, item_id) WHERE status = 'pending' DO UPDATE
    SET editors_mixed = moderation_review_queue.editors_mixed
          OR coalesce(moderation_review_queue.editor_id, moderation_review_queue.user_id)
             IS DISTINCT FROM EXCLUDED.editor_id,
        editor_id = EXCLUDED.editor_id,
        content_snapshot = EXCLUDED.content_snapshot;

  RETURN NULL;
END;
$fn$;

-- Trigger functions are never called as an API.
REVOKE ALL ON FUNCTION public.refuse_collection_publish_while_suspended() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.enqueue_collection_moderation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS refuse_publish_while_suspended ON public.collections;
CREATE TRIGGER refuse_publish_while_suspended
  BEFORE INSERT OR UPDATE ON public.collections
  FOR EACH ROW EXECUTE FUNCTION public.refuse_collection_publish_while_suspended();

DROP TRIGGER IF EXISTS enqueue_moderation_on_publish ON public.collections;
CREATE TRIGGER enqueue_moderation_on_publish
  AFTER INSERT OR UPDATE ON public.collections
  FOR EACH ROW EXECUTE FUNCTION public.enqueue_collection_moderation();
