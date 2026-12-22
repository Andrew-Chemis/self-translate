create table public.phrases (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  target_lang text not null check (target_lang in ('ja', 'es')),
  english text not null check (char_length(english) between 1 and 300),
  -- "natural" is a reserved word in PostgreSQL, hence the suffix
  natural_text text not null,
  literal_text text not null,
  gloss jsonb not null default '[]'::jsonb,
  voice_id text not null,
  -- base64 MP3, roughly 30 KB; the history list never selects it
  audio_mp3 text not null,
  practice_again boolean not null default false,
  created_at timestamptz not null default now(),
  last_practiced_at timestamptz
);

create index phrases_owner_created_idx on public.phrases (owner_id, created_at desc);

alter table public.phrases enable row level security;

create policy "phrases_select_own" on public.phrases
  for select to authenticated using ((select auth.uid()) = owner_id);

create policy "phrases_insert_own" on public.phrases
  for insert to authenticated with check ((select auth.uid()) = owner_id);

create policy "phrases_update_own" on public.phrases
  for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

create policy "phrases_delete_own" on public.phrases
  for delete to authenticated using ((select auth.uid()) = owner_id);

grant select, insert, update, delete on public.phrases to authenticated;

-- Lets the API server validate a forwarded JWT and learn the caller's id in one call.
create function public.whoami() returns text
  language sql stable
  as $$ select auth.uid() $$;

revoke all on function public.whoami() from public;
grant execute on function public.whoami() to authenticated;
