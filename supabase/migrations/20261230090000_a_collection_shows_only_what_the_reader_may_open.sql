-- A collection shows only the members its reader may open.
--
-- What was wrong. Two rules let people read collection_items, one for public
-- collections and one for team collections, and both only asked about the
-- collection. So everyone who could open a public collection received the id
-- of every private or unpublished item in it. The pages could not name such an
-- item and showed "Unknown item", and every count included it: "4 items" on
-- the list, three cards and an "Unknown item" on the page.
--
-- What it changes. The two rules also ask whether the reader can see the item
-- itself. They ask by reading the item's table, so the answer comes from that
-- table's own rules (public, own, team) and never drifts from them. The pages,
-- the counts, the sitemap and any other client are right without a change.
--
-- The owner's own rule stays as it was: the owner still sees every row of the
-- collection, or could not remove one whose item has gone.
--
-- No table, view or sequence is created, so no grants change.

DROP POLICY IF EXISTS "Items in public collections are viewable by everyone"
  ON public.collection_items;
CREATE POLICY "Items in public collections are viewable by everyone"
  ON public.collection_items
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.collections c
       WHERE c.id = collection_items.collection_id
         AND c.is_public = true
    )
    AND CASE collection_items.item_type
      WHEN 'prompt' THEN EXISTS (
        SELECT 1 FROM public.prompts i WHERE i.id = collection_items.item_id)
      WHEN 'skill' THEN EXISTS (
        SELECT 1 FROM public.skills i WHERE i.id = collection_items.item_id)
      WHEN 'workflow' THEN EXISTS (
        SELECT 1 FROM public.workflows i WHERE i.id = collection_items.item_id)
      WHEN 'prompt_kit' THEN EXISTS (
        SELECT 1 FROM public.prompt_kits i WHERE i.id = collection_items.item_id)
      ELSE false
    END
  );

DROP POLICY IF EXISTS "Team members can view team collection items"
  ON public.collection_items;
CREATE POLICY "Team members can view team collection items"
  ON public.collection_items
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.collections c
       WHERE c.id = collection_items.collection_id
         AND c.team_id IS NOT NULL
         AND public.is_team_member(c.team_id, auth.uid())
    )
    AND CASE collection_items.item_type
      WHEN 'prompt' THEN EXISTS (
        SELECT 1 FROM public.prompts i WHERE i.id = collection_items.item_id)
      WHEN 'skill' THEN EXISTS (
        SELECT 1 FROM public.skills i WHERE i.id = collection_items.item_id)
      WHEN 'workflow' THEN EXISTS (
        SELECT 1 FROM public.workflows i WHERE i.id = collection_items.item_id)
      WHEN 'prompt_kit' THEN EXISTS (
        SELECT 1 FROM public.prompt_kits i WHERE i.id = collection_items.item_id)
      ELSE false
    END
  );
