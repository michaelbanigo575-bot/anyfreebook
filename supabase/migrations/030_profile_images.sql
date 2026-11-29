-- 030_profile_images.sql — profile photos and banners; institution logos and banners.
-- Run BEFORE deploying the code that uses it. Safe to re-run.
begin;

alter table public.profiles add column if not exists banner_url text;
alter table public.institutions add column if not exists banner_url text;
grant select (banner_url) on public.profiles to anon, authenticated;
-- banner_url is deliberately not directly editable: it is only set by the function below.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-images', 'profile-images', true, 2097152, array['image/jpeg'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- May this person manage the folder? user/<their id>, or institution/<id> they run.
create or replace function public.profile_image_owner(p_path text)
returns boolean language sql security definer set search_path = public stable as $$
  select auth.uid() is not null
    and p_path ~ '^(user|institution)/[0-9a-f-]{36}/(avatar|banner)-[0-9a-f-]{36}\.jpg$'
    and case split_part(p_path, '/', 1)
      when 'user' then split_part(p_path, '/', 2) = auth.uid()::text
      else exists (select 1 from institutions i where i.id::text = split_part(p_path, '/', 2) and i.owner_id = auth.uid())
        or exists (select 1 from institution_members m where m.institution_id::text = split_part(p_path, '/', 2)
                   and m.profile_id = auth.uid() and m.role in ('owner', 'admin'))
    end;
$$;

-- Old pictures are removed when replaced, so a folder never needs many.
create or replace function public.profile_image_can_upload(p_path text)
returns boolean language sql security definer set search_path = public stable as $$
  select public.profile_image_owner(p_path)
    and (select count(*) from storage.objects o where o.bucket_id = 'profile-images'
         and o.name like split_part(p_path, '/', 1) || '/' || split_part(p_path, '/', 2) || '/%') < 6;
$$;

drop policy if exists "profile images upload" on storage.objects;
create policy "profile images upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'profile-images' and public.profile_image_can_upload(name));
-- listing and deleting: only your own (visitors see pictures through their public address)
drop policy if exists "profile images own read" on storage.objects;
create policy "profile images own read" on storage.objects for select to authenticated
  using (bucket_id = 'profile-images' and public.profile_image_owner(name));
drop policy if exists "profile images delete" on storage.objects;
create policy "profile images delete" on storage.objects for delete to authenticated
  using (bucket_id = 'profile-images' and public.profile_image_owner(name));

-- Show an uploaded picture, or remove it (p_url null). p_kind: avatar (an institution's logo) or banner.
create or replace function public.set_profile_image(p_institution uuid, p_kind text, p_path text, p_url text)
returns void language plpgsql security definer set search_path = public as $$
declare v_folder text;
begin
  if auth.uid() is null or p_kind not in ('avatar', 'banner') then raise exception 'image:not-allowed'; end if;
  v_folder := case when p_institution is null then 'user/' || auth.uid() else 'institution/' || p_institution end;
  -- checks the person runs this folder, even when only removing a picture
  if not public.profile_image_owner(v_folder || '/' || p_kind || '-00000000-0000-0000-0000-000000000000.jpg') then
    raise exception 'image:not-allowed';
  end if;
  if p_url is not null then
    if p_path is null or p_path not like v_folder || '/' || p_kind || '-%'
       or not public.profile_image_owner(p_path)
       or not exists (select 1 from storage.objects where bucket_id = 'profile-images' and name = p_path)
       or p_url !~ '^https://[a-z0-9]+\.supabase\.co/storage/v1/object/public/profile-images/'
       or right(p_url, length(p_path) + 16) <> '/profile-images/' || p_path then
      raise exception 'image:not-allowed';
    end if;
  end if;
  if p_institution is null then
    if p_kind = 'avatar' then update profiles set avatar_url = p_url where id = auth.uid();
    else update profiles set banner_url = p_url where id = auth.uid(); end if;
  else
    if p_kind = 'avatar' then update institutions set logo_url = p_url where id = p_institution;
    else update institutions set banner_url = p_url where id = p_institution; end if;
  end if;
end $$;

revoke all on function public.profile_image_owner(text), public.profile_image_can_upload(text),
  public.set_profile_image(uuid, text, text, text) from public, anon;
grant execute on function public.profile_image_owner(text), public.profile_image_can_upload(text),
  public.set_profile_image(uuid, text, text, text) to authenticated;

commit;
