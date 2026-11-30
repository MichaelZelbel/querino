-- Only for the disposable harness test copy. The original byline check
-- visits this historical slug directly, so give it a synthetic public row.
insert into public.prompts
  (author_id, title, slug, description, content, category, is_public, published_at)
select id, 'Folder To Memory', 'folder-to-memory',
  'A synthetic prompt for the session contract check.',
  'Summarise a folder of notes.', 'business', true, now()
from public.profiles
where id = :'author_id'::uuid
on conflict (slug) do nothing;
