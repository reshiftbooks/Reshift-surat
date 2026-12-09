-- ============================================================================
-- ReShift - PHASE 2 INCREMENTAL MIGRATION
-- Wishlist · 3-Tier Selling · Smart MRP & Cover Automation
-- Admin Preset Counter-Offers · Automatic Wallet Credit
--
-- Run AFTER the Phase 1 setup script, in the Supabase SQL Editor.
-- Safe to re-run: every statement is idempotent or guarded.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. WISHLIST TABLE (Save for Later)
-- ----------------------------------------------------------------------------
create table if not exists public.wishlists (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  book_id    uuid not null references public.books (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, book_id)
);

alter table public.wishlists enable row level security;

drop policy if exists "wishlists_select_own" on public.wishlists;
create policy "wishlists_select_own" on public.wishlists
  for select using (auth.uid() = user_id);

drop policy if exists "wishlists_insert_own" on public.wishlists;
create policy "wishlists_insert_own" on public.wishlists
  for insert with check (auth.uid() = user_id);

drop policy if exists "wishlists_delete_own" on public.wishlists;
create policy "wishlists_delete_own" on public.wishlists
  for delete using (auth.uid() = user_id);

create index if not exists idx_wishlists_user on public.wishlists (user_id);
create index if not exists idx_wishlists_book on public.wishlists (book_id);

-- ----------------------------------------------------------------------------
-- 2. BOOKS: actual inspection photos + Fair condition grade
-- ----------------------------------------------------------------------------
alter table public.books add column if not exists actual_photos text[];

-- Widen the condition check on books to include 'Fair' (drops the old
-- constraint whatever its generated name, then re-adds the full set).
do $$
declare r record;
begin
  for r in
    select conname from pg_constraint
    where conrelid = 'public.books'::regclass
      and contype = 'c'
      and pg_get_constraintdef(pg_constraint.oid) like '%condition_grade%'
  loop
    execute format('alter table public.books drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.books
  add constraint books_condition_grade_check
  check (condition_grade in ('Mint','Good','Fair'));

-- ----------------------------------------------------------------------------
-- 3. SELL_REQUESTS: upgrade for the 3-tier self-serve flow
-- ----------------------------------------------------------------------------
alter table public.sell_requests add column if not exists mrp_not_printed boolean not null default false;
alter table public.sell_requests add column if not exists verified_mrp   numeric(10,2);
alter table public.sell_requests add column if not exists payout         numeric(10,2);
alter table public.sell_requests add column if not exists counter_offer  numeric(10,2);
alter table public.sell_requests add column if not exists offer_reason   text;
alter table public.sell_requests add column if not exists admin_note     text;
alter table public.sell_requests add column if not exists offered_at     timestamptz;
alter table public.sell_requests add column if not exists photo_front    text;
alter table public.sell_requests add column if not exists photo_back     text;
alter table public.sell_requests add column if not exists photo_side     text;

-- Widen condition grades to Mint / Good / Fair.
do $$
declare r record;
begin
  for r in
    select conname from pg_constraint
    where conrelid = 'public.sell_requests'::regclass
      and contype = 'c'
      and pg_get_constraintdef(pg_constraint.oid) like '%condition_grade%'
  loop
    execute format('alter table public.sell_requests drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.sell_requests
  add constraint sell_requests_condition_grade_check
  check (condition_grade in ('Mint','Good','Fair'));

-- Migrate legacy Phase 1 statuses, then install the 6-status lifecycle.
update public.sell_requests set status = 'Pending Review'  where status = 'Pending';
update public.sell_requests set status = 'Approved - Ready for Pickup' where status = 'Approved';

do $$
declare r record;
begin
  for r in
    select conname from pg_constraint
    where conrelid = 'public.sell_requests'::regclass
      and contype = 'c'
      and pg_get_constraintdef(pg_constraint.oid) like '%status%'
  loop
    execute format('alter table public.sell_requests drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.sell_requests
  add constraint sell_requests_status_check
  check (status in (
    'Pending Review',
    'On Hold - Action Needed',
    'Counter-Offer Received',
    'Approved - Ready for Pickup',
    'Picked Up & Credited',
    'Rejected'
  ));

create index if not exists idx_sells_status on public.sell_requests (status);

-- ----------------------------------------------------------------------------
-- 4. ADMIN READ ACCESS to seller pickup addresses
--    (needed for the Sell Requests review console; owners keep full control)
-- ----------------------------------------------------------------------------
drop policy if exists "addresses_admin_select" on public.addresses;
create policy "addresses_admin_select" on public.addresses
  for select using (public.is_admin());

-- ----------------------------------------------------------------------------
-- 5. STORAGE: public bucket "sell-submissions"
--    Sellers upload into their own top-level folder: <auth.uid>/...
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('sell-submissions', 'sell-submissions', true)
on conflict (id) do update set public = true;

drop policy if exists "sell_submissions_public_read" on storage.objects;
create policy "sell_submissions_public_read" on storage.objects
  for select using (bucket_id = 'sell-submissions');

drop policy if exists "sell_submissions_owner_upload" on storage.objects;
create policy "sell_submissions_owner_upload" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'sell-submissions'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "sell_submissions_owner_update" on storage.objects;
create policy "sell_submissions_owner_update" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'sell-submissions'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'sell-submissions'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "sell_submissions_admin_delete" on storage.objects;
create policy "sell_submissions_admin_delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'sell-submissions' and public.is_admin());

-- ----------------------------------------------------------------------------
-- 6. RPC: seller responds to a counter-offer (atomic, server-checked)
-- ----------------------------------------------------------------------------
create or replace function public.respond_to_counter_offer(
  p_request_id uuid,
  p_accept boolean
)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  v_owner uuid;
  v_status text;
  v_offer numeric(10,2);
begin
  if auth.uid() is null then
    raise exception 'Sign in to respond to offers';
  end if;

  select user_id, status, counter_offer into v_owner, v_status, v_offer
  from public.sell_requests where id = p_request_id;

  if not found then raise exception 'Sell request not found'; end if;
  if v_owner <> auth.uid() then raise exception 'You can only respond to your own listing'; end if;
  if v_status <> 'Counter-Offer Received' then raise exception 'This listing has no open counter-offer'; end if;
  if p_accept and (v_offer is null or v_offer <= 0) then raise exception 'Counter-offer amount missing'; end if;

  if p_accept then
    update public.sell_requests
    set status = 'Approved - Ready for Pickup',
        payout = v_offer,
        offered_at = now()
    where id = p_request_id;
  else
    update public.sell_requests
    set status = 'Rejected',
        offer_reason = 'Counter-offer declined by seller',
        offered_at = now()
    where id = p_request_id;
  end if;
end;
$$;

-- ----------------------------------------------------------------------------
-- 7. RPC: admin confirms pickup → atomic credit + catalog publish
--    a) sell request -> 'Picked Up & Credited'
--    b) wallet_balance += payout, ledger entry "Resale credit for <title>"
--    c) book published with next sequential book_code, status 'Available',
--       clean cover + seller's 3 inspection photos; NO seller data on books.
-- ----------------------------------------------------------------------------
create or replace function public.confirm_pickup_and_credit(
  p_request_id    uuid,
  p_cover_url     text,
  p_actual_photos text[]   default null,
  p_selling_price numeric  default null,
  p_verified_mrp  numeric  default null
)
returns text
language plpgsql
security definer set search_path = public
as $$
declare
  req      public.sell_requests;
  v_payout numeric(10,2);
  v_mrp    numeric(10,2);
  v_price  numeric(10,2);
  v_code   text;
begin
  if not public.is_admin() then
    raise exception 'Admin access required';
  end if;

  select * into req from public.sell_requests where id = p_request_id for update;
  if not found then raise exception 'Sell request not found'; end if;
  if req.status <> 'Approved - Ready for Pickup' then
    raise exception 'Request must be in Approved - Ready for Pickup state';
  end if;

  v_payout := coalesce(req.payout, 0);
  if v_payout <= 0 then raise exception 'Approved payout amount is missing'; end if;

  v_mrp := coalesce(p_verified_mrp, req.verified_mrp, req.printed_mrp);
  if v_mrp is null or v_mrp <= 0 then
    raise exception 'Verified MRP is required for books without a printed MRP';
  end if;

  v_price := coalesce(p_selling_price, round(v_mrp * 0.55));
  if v_price is null or v_price <= 0 then raise exception 'Selling price must be positive'; end if;

  -- a) mark request as picked up and credited
  update public.sell_requests
  set status = 'Picked Up & Credited',
      verified_mrp = v_mrp,
      offered_at = now()
  where id = p_request_id;

  -- b) credit the seller wallet atomically + ledger entry
  update public.profiles
  set wallet_balance = wallet_balance + v_payout
  where id = req.user_id;

  insert into public.wallet_transactions (user_id, type, amount, description)
  values (req.user_id, 'Credit', v_payout, 'Resale credit for ' || req.title);

  -- c) publish to the public catalog (seller identity is never copied)
  insert into public.books (
    title, author, category, printed_mrp, selling_price,
    condition_grade, condition_notes, cover_url, actual_photos,
    is_bestseller, status
  ) values (
    req.title,
    req.author,
    req.category,
    v_mrp,
    v_price,
    req.condition_grade,
    req.notes,
    p_cover_url,
    coalesce(p_actual_photos, array_remove(array[req.photo_front, req.photo_back, req.photo_side], null)),
    false,
    'Available'
  )
  returning book_code into v_code;

  return v_code;
end;
$$;

-- ----------------------------------------------------------------------------
-- 8. GRANTS — explicit permissions so no call ever hits a permission error
-- ----------------------------------------------------------------------------
grant usage on schema public to anon, authenticated;

grant select on public.books to anon, authenticated;

grant select, insert, delete on public.wishlists to authenticated;

grant select, insert, update on public.sell_requests to authenticated;

grant select, insert, update, delete on public.addresses to authenticated;

grant select on public.profiles to anon, authenticated;

grant select on public.wallet_transactions to authenticated;

grant usage, select on all sequences in schema public to authenticated;

revoke execute on function public.respond_to_counter_offer(uuid, boolean) from public, anon;
grant execute on function public.respond_to_counter_offer(uuid, boolean) to authenticated;

revoke execute on function public.confirm_pickup_and_credit(uuid, text, text[], numeric, numeric) from public, anon;
grant execute on function public.confirm_pickup_and_credit(uuid, text, text[], numeric, numeric) to authenticated;

grant usage on schema storage to anon, authenticated;

-- ============================================================================
-- DONE. Verification (optional):
--   select * from public.wishlists limit 5;
--   select column_name from information_schema.columns where table_name='sell_requests';
--   select routine_name from information_schema.routines where routine_schema='public';
-- ============================================================================
