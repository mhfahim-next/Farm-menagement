-- =====================================================================
-- Verified doctors write blog articles; a super admin reviews them.
--
-- A doctor saves a draft or sends it for review. The admin then publishes
-- it (as is, or after editing) or sends it back with a note. Doctors only
-- ever see and change their own unpublished articles; once an article is
-- published only admins change it. Doctors may also add photos to the
-- shared image library.
-- =====================================================================

alter table public.blog_posts
  -- The doctor who wrote it (null for the team's own articles).
  add column submitted_by  uuid references auth.users (id) on delete set null,
  -- null: an ordinary article (the team's own, or a doctor's that was published).
  add column review_status text check (review_status in ('draft', 'pending', 'rejected')),
  add column review_note   text check (review_note is null or char_length(review_note) <= 1000),
  add column submitted_at  timestamptz;

create index blog_posts_submitted_by_idx on public.blog_posts (submitted_by) where submitted_by is not null;
create index blog_posts_review_idx on public.blog_posts (review_status) where review_status is not null;

create or replace function public.is_verified_doctor()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
     where p.id = auth.uid() and p.account_type = 'doctor' and p.doctor_verified
  );
$$;
revoke execute on function public.is_verified_doctor() from public, anon;
grant execute on function public.is_verified_doctor() to authenticated;

-- Doctors read their own articles (drafts included).
create policy "blog: authors read own" on public.blog_posts
  for select to authenticated
  using (submitted_by = auth.uid());

-- However an article gets published (the review button, the edit form, the
-- list's Publish button), it is no longer waiting for review.
create or replace function public.blog_clear_review()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.published then
    new.review_status := null;
    new.review_note := null;
  end if;
  return new;
end;
$$;
create trigger blog_clear_review before insert or update on public.blog_posts
  for each row execute function public.blog_clear_review();

-- ---------------------------------------------------------------------
-- Doctor: save (and optionally send for review) one of their articles
-- ---------------------------------------------------------------------
create or replace function public.doctor_save_blog_post(
  p_id uuid, p_slug text,
  p_title_en text, p_title_bn text,
  p_summary_en text, p_summary_bn text,
  p_body_en text, p_body_bn text,
  p_category_id uuid, p_cover_image_id uuid,
  p_submit boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
  v_status text := case when coalesce(p_submit, false) then 'pending' else 'draft' end;
  v_name text;
  v_job text;
begin
  if not public.is_verified_doctor() then
    raise exception 'Only verified doctors can write articles.' using errcode = '42501';
  end if;
  select nullif(trim(full_name), ''), nullif(trim(doctor_specialty), '')
    into v_name, v_job
    from public.profiles where id = v_uid;

  if p_id is null then
    insert into public.blog_posts (
      slug, title_en, title_bn, summary_en, summary_bn, body_en, body_bn,
      published, author_id, submitted_by, review_status, submitted_at,
      category_id, cover_image_id, health_topic,
      author_name, author_job_title
    ) values (
      lower(trim(p_slug)), nullif(trim(p_title_en), ''), nullif(trim(p_title_bn), ''),
      nullif(trim(p_summary_en), ''), nullif(trim(p_summary_bn), ''),
      nullif(trim(p_body_en), ''), nullif(trim(p_body_bn), ''),
      false, v_uid, v_uid, v_status, case when v_status = 'pending' then now() end,
      p_category_id, p_cover_image_id, true,
      left(v_name, 100), left(coalesce(v_job, 'Veterinarian'), 120)
    ) returning id into v_id;
  else
    update public.blog_posts set
      title_en = nullif(trim(p_title_en), ''), title_bn = nullif(trim(p_title_bn), ''),
      summary_en = nullif(trim(p_summary_en), ''), summary_bn = nullif(trim(p_summary_bn), ''),
      body_en = nullif(trim(p_body_en), ''), body_bn = nullif(trim(p_body_bn), ''),
      category_id = p_category_id,
      cover_image_id = p_cover_image_id,
      review_status = v_status,
      -- The admin's note stays visible until the doctor sends it again.
      review_note = case when v_status = 'pending' then null else review_note end,
      submitted_at = case when v_status = 'pending' then now() else submitted_at end
    where id = p_id
      and submitted_by = v_uid
      and not published
    returning id into v_id;
    if v_id is null then raise exception 'Article not found or already published' using errcode = 'P0002'; end if;
  end if;
  return v_id;
end;
$$;

create or replace function public.doctor_delete_blog_post(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.blog_posts where id = p_id and submitted_by = auth.uid() and not published;
  if not found then raise exception 'Article not found or already published' using errcode = 'P0002'; end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Admin: publish a doctor's article, or send it back with a note
-- ---------------------------------------------------------------------
create or replace function public.admin_review_blog_post(p_id uuid, p_approve boolean, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.admin_assert();
  if p_approve then
    update public.blog_posts set published = true, published_at = coalesce(published_at, now())
     where id = p_id and review_status = 'pending';
  else
    if nullif(trim(p_note), '') is null then
      raise exception 'Write what should be changed.' using errcode = '22023';
    end if;
    update public.blog_posts set review_status = 'rejected', review_note = left(trim(p_note), 1000)
     where id = p_id and review_status = 'pending' and not published;
  end if;
  if not found then raise exception 'Article is not waiting for review' using errcode = 'P0002'; end if;
  perform public.admin_log(case when p_approve then 'blog.approve' else 'blog.send_back' end, 'blog_post', p_id::text);
end;
$$;

-- ---------------------------------------------------------------------
-- Photos: verified doctors may add to the image library
-- ---------------------------------------------------------------------
create policy "blog-images: doctors upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'blog-images' and public.is_verified_doctor());

create or replace function public.doctor_add_blog_image(
  p_path text,
  p_alt_en text, p_alt_bn text, p_caption_en text, p_caption_bn text,
  p_width int, p_height int, p_size_bytes int
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not public.is_verified_doctor() then
    raise exception 'Only verified doctors can add photos.' using errcode = '42501';
  end if;
  insert into public.blog_images (path, alt_en, alt_bn, caption_en, caption_bn, width, height, size_bytes, uploaded_by)
  values (p_path, nullif(trim(p_alt_en), ''), nullif(trim(p_alt_bn), ''),
          nullif(trim(p_caption_en), ''), nullif(trim(p_caption_bn), ''),
          p_width, p_height, p_size_bytes, auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

revoke execute on function
  public.doctor_save_blog_post(uuid, text, text, text, text, text, text, text, uuid, uuid, boolean),
  public.doctor_delete_blog_post(uuid),
  public.admin_review_blog_post(uuid, boolean, text),
  public.doctor_add_blog_image(text, text, text, text, text, int, int, int)
  from public, anon;
grant execute on function
  public.doctor_save_blog_post(uuid, text, text, text, text, text, text, text, uuid, uuid, boolean),
  public.doctor_delete_blog_post(uuid),
  public.admin_review_blog_post(uuid, boolean, text),
  public.doctor_add_blog_image(text, text, text, text, text, int, int, int)
  to authenticated;
