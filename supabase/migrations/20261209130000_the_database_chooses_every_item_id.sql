-- The database chooses the id of every prompt, skill, workflow and prompt kit
-- a browser creates, and the link lookups no longer guess between tables.
--
-- What was wrong. The insert policies of prompts, skills, workflows and
-- prompt_kits do not restrict `id`, and an id is only unique inside its own
-- table. Creator links are found by item id alone (follow_creator_link, and
-- the /go/ page), so anyone could create a prompt whose id equals a victim's
-- public skill id, add a link to it, and make the victim's /go/<id> address
-- fail ("query returned more than one row") or send visitors to the attacker's
-- address once that link was approved.
--
-- What it changes.
--   * A BEFORE INSERT trigger on the four tables replaces the id with a fresh
--     random one whenever the role is anon or authenticated. Seeds, the
--     service role, the MCP server and every definer function keep choosing
--     their own ids. Nothing in src/ or supabase/functions sends an id as a
--     browser role (checked by reading every insert into these tables); an
--     insert that did would still work, and simply receive another id.
--   * A BEFORE UPDATE trigger refuses an id change by those two roles.
--   * follow_creator_link answers nothing, instead of failing or choosing,
--     when more than one approved public link carries the id (only possible
--     for pairs created before this migration).
--
-- No table, view or sequence is created, so no grants change.

CREATE OR REPLACE FUNCTION public.server_chooses_item_id()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $fn$
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    NEW.id := gen_random_uuid();
  END IF;
  RETURN NEW;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.refuse_item_id_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $fn$
BEGIN
  IF current_user IN ('anon', 'authenticated')
     AND NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'The id of an item cannot be changed.'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$fn$;

REVOKE ALL ON FUNCTION public.server_chooses_item_id() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.server_chooses_item_id() FROM anon;
REVOKE ALL ON FUNCTION public.server_chooses_item_id() FROM authenticated;
REVOKE ALL ON FUNCTION public.refuse_item_id_change() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.refuse_item_id_change() FROM anon;
REVOKE ALL ON FUNCTION public.refuse_item_id_change() FROM authenticated;

-- "aa_" so that it runs before every other BEFORE INSERT trigger, which may
-- read NEW.id.
DROP TRIGGER IF EXISTS aa_server_chooses_item_id ON public.prompts;
CREATE TRIGGER aa_server_chooses_item_id
  BEFORE INSERT ON public.prompts
  FOR EACH ROW EXECUTE FUNCTION public.server_chooses_item_id();
DROP TRIGGER IF EXISTS aa_server_chooses_item_id ON public.skills;
CREATE TRIGGER aa_server_chooses_item_id
  BEFORE INSERT ON public.skills
  FOR EACH ROW EXECUTE FUNCTION public.server_chooses_item_id();
DROP TRIGGER IF EXISTS aa_server_chooses_item_id ON public.workflows;
CREATE TRIGGER aa_server_chooses_item_id
  BEFORE INSERT ON public.workflows
  FOR EACH ROW EXECUTE FUNCTION public.server_chooses_item_id();
DROP TRIGGER IF EXISTS aa_server_chooses_item_id ON public.prompt_kits;
CREATE TRIGGER aa_server_chooses_item_id
  BEFORE INSERT ON public.prompt_kits
  FOR EACH ROW EXECUTE FUNCTION public.server_chooses_item_id();

DROP TRIGGER IF EXISTS aa_refuse_item_id_change ON public.prompts;
CREATE TRIGGER aa_refuse_item_id_change
  BEFORE UPDATE OF id ON public.prompts
  FOR EACH ROW EXECUTE FUNCTION public.refuse_item_id_change();
DROP TRIGGER IF EXISTS aa_refuse_item_id_change ON public.skills;
CREATE TRIGGER aa_refuse_item_id_change
  BEFORE UPDATE OF id ON public.skills
  FOR EACH ROW EXECUTE FUNCTION public.refuse_item_id_change();
DROP TRIGGER IF EXISTS aa_refuse_item_id_change ON public.workflows;
CREATE TRIGGER aa_refuse_item_id_change
  BEFORE UPDATE OF id ON public.workflows
  FOR EACH ROW EXECUTE FUNCTION public.refuse_item_id_change();
DROP TRIGGER IF EXISTS aa_refuse_item_id_change ON public.prompt_kits;
CREATE TRIGGER aa_refuse_item_id_change
  BEFORE UPDATE OF id ON public.prompt_kits
  FOR EACH ROW EXECUTE FUNCTION public.refuse_item_id_change();

-- As in 20261119150000, except that an id carried by more than one approved
-- public link follows nothing and counts nothing.
CREATE OR REPLACE FUNCTION public.follow_creator_link(p_item_id uuid)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $fn$
DECLARE
  v_url text;
  v_type text;
  v_matches integer;
BEGIN
  SELECT count(*) INTO v_matches
    FROM public.creator_links l
   WHERE l.item_id = p_item_id
     AND l.status = 'approved'
     AND public.is_item_public(l.item_type, l.item_id);
  IF v_matches <> 1 THEN
    RETURN NULL;
  END IF;

  UPDATE public.creator_links l
     SET click_count = l.click_count + 1
   WHERE l.item_id = p_item_id
     AND l.status = 'approved'
     AND public.is_item_public(l.item_type, l.item_id)
  RETURNING l.url, l.item_type INTO v_url, v_type;
  IF v_url IS NOT NULL THEN
    PERFORM public.add_to_item_stats(v_type, p_item_id, 'clicks');
  END IF;
  RETURN v_url;
END;
$fn$;

REVOKE ALL ON FUNCTION public.follow_creator_link(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.follow_creator_link(uuid) FROM anon;
REVOKE ALL ON FUNCTION public.follow_creator_link(uuid) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.follow_creator_link(uuid) TO anon;
GRANT EXECUTE ON FUNCTION public.follow_creator_link(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.follow_creator_link(uuid) TO service_role;
