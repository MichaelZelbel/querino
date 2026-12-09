-- A creator link remembers whether its address was ever approved.
--
-- What was wrong. The link check decided whether a rejection strikes the
-- author from the link's current status. A bad address whose server answered
-- 503 first became 'unreachable', and the later rejection of the same address
-- then looked like a re-check and never struck. A rejection as "not a web
-- page" had the same effect on later ones.
--
-- What it changes. creator_links.approved_at is set by the link check when it
-- approves a link, and cleared when the author changes the address or the
-- name. A rejection strikes only while approved_at is null: an address that
-- passed once and later lapses (approved, then unreachable or rejected) is not
-- the author's new act, anything else is.
--
-- Authors cannot write it: they may insert only (item_type, item_id, url,
-- label) and update only (url, label), and a new column is in neither list.
-- No table, view or sequence is created, so no grants change.

ALTER TABLE public.creator_links ADD COLUMN approved_at timestamptz;

COMMENT ON COLUMN public.creator_links.approved_at IS
  'When the link check last approved this address. Cleared when the address or name changes. A rejection strikes the author only while this is null.';

-- Links approved before this column existed.
UPDATE public.creator_links
   SET approved_at = checked_at
 WHERE status = 'approved' AND approved_at IS NULL;

-- 20261119140000's function, plus: a changed address or name has not been
-- approved.
CREATE OR REPLACE FUNCTION public.creator_link_changed()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $fn$
BEGIN
  IF NEW.url IS DISTINCT FROM OLD.url OR NEW.label IS DISTINCT FROM OLD.label THEN
    NEW.status := 'pending';
    NEW.checked_at := NULL;
    NEW.reason := NULL;
    NEW.check_failures := 0;
    NEW.approved_at := NULL;
  END IF;
  IF (NEW.url, NEW.label, NEW.status, NEW.reason, NEW.checked_at, NEW.check_failures)
     IS DISTINCT FROM (OLD.url, OLD.label, OLD.status, OLD.reason, OLD.checked_at, OLD.check_failures) THEN
    NEW.updated_at := now();
  END IF;
  RETURN NEW;
END;
$fn$;
