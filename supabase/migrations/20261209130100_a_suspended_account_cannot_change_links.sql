-- A suspended account cannot add or change a creator link.
--
-- What was missing. refuse_publish_while_suspended (20261007120300) stops a
-- suspended author from publishing, but nothing on creator_links looked at
-- user_suspensions, so a suspended account could still add a link or change
-- its address, which then waited for a check like any other.
--
-- What it changes. A BEFORE INSERT OR UPDATE OF url, label trigger refuses the
-- write, for every role, with the same 42501 error the publish trigger gives,
-- when the author of the item the link sits under is suspended and the
-- suspension has not expired. The link check itself (ai-moderate-content)
-- never approves a link of a suspended author either.
--
-- It reads user_suspensions and the item's author, so it runs as its owner.
-- No table, view or sequence is created, so no grants change.

CREATE OR REPLACE FUNCTION public.refuse_creator_link_while_suspended()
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
    RETURN NEW;
  END IF;

  v_author := public.creator_link_item_author(NEW.item_type, NEW.item_id);
  IF v_author IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.user_suspensions s
     WHERE s.user_id = v_author
       AND s.suspended
       AND (s.suspended_until IS NULL OR s.suspended_until > now())
  ) THEN
    RAISE EXCEPTION 'This account is suspended and cannot publish. Contact support@querino.ai.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$fn$;

REVOKE ALL ON FUNCTION public.refuse_creator_link_while_suspended() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.refuse_creator_link_while_suspended() FROM anon;
REVOKE ALL ON FUNCTION public.refuse_creator_link_while_suspended() FROM authenticated;

-- "a_" so that it runs before the limit and change triggers.
DROP TRIGGER IF EXISTS a_refuse_creator_link_while_suspended ON public.creator_links;
CREATE TRIGGER a_refuse_creator_link_while_suspended
  BEFORE INSERT OR UPDATE OF url, label ON public.creator_links
  FOR EACH ROW EXECUTE FUNCTION public.refuse_creator_link_while_suspended();
