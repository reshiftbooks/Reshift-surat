-- ============================================================================
-- ReShift - FINAL MASTER UPDATE · INCREMENTAL MIGRATION
-- Multi-language catalog (English / Hindi / Gujarati) · Auto-categories
-- Full checkout + wallet redemption + Sunday batch dispatch (orders)
-- Admin MRP red-flag reference · 10-second sell flow support
--
-- Run in the Supabase SQL Editor AFTER the Phase 1 setup script and the
-- Phase 2 migration script. Safe to re-run: every statement is idempotent
-- or guarded. Includes ALL GRANT permissions for anon + authenticated.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. BOOKS: language + auto-detected multi-category tags + wider category set
-- ----------------------------------------------------------------------------
alter table public.books add column if not exists language   text not null default 'English';
alter table public.books add column if not exists categories text[] not null default '{}';

-- Widen the legacy 4-category check on books to the full storefront set.
do $$
declare r record;
begin
  for r in
    select conname from pg_constraint
    where conrelid = 'public.books'::regclass
      and contype = 'c'
      and pg_get_constraintdef(pg_constraint.oid) like '%category in%'
  loop
    execute format('alter table public.books drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.books
  add constraint books_category_check
  check (category in (
    'Self-Help','Finance','Business','Psychology',
    'Biography','Novel / Fiction','Stories / Literature','Philosophy'
  ));

alter table public.books
  drop constraint if exists books_language_check;
alter table public.books
  add constraint books_language_check
  check (language in ('English','Hindi','Gujarati'));

create index if not exists idx_books_language on public.books (language);

-- ----------------------------------------------------------------------------
-- 2. SELL_REQUESTS: language + auto-categories + reference market MRP
-- ----------------------------------------------------------------------------
alter table public.sell_requests add column if not exists language      text not null default 'English';
alter table public.sell_requests add column if not exists categories    text[] not null default '{}';
alter table public.sell_requests add column if not exists reference_mrp numeric(10,2);

do $$
declare r record;
begin
  for r in
    select conname from pg_constraint
    where conrelid = 'public.sell_requests'::regclass
      and contype = 'c'
      and pg_get_constraintdef(pg_constraint.oid) like '%category in%'
  loop
    execute format('alter table public.sell_requests drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.sell_requests
  add constraint sell_requests_category_check
  check (category in (
    'Self-Help','Finance','Business','Psychology',
    'Biography','Novel / Fiction','Stories / Literature','Philosophy'
  ));

alter table public.sell_requests
  drop constraint if exists sell_requests_language_check;
alter table public.sell_requests
  add constraint sell_requests_language_check
  check (language in ('English','Hindi','Gujarati'));

-- ----------------------------------------------------------------------------
-- 3. ORDERS: full checkout + Sunday batch dispatch
--    order_code via ORD-101, ORD-102 ... ; items/address snapshotted as jsonb
--    so the catalog can change without corrupting history.
-- ----------------------------------------------------------------------------
create sequence if not exists public.order_code_seq start 101;

create table if not exists public.orders (
  id             uuid primary key default gen_random_uuid(),
  order_code     text unique,                      -- ORD-101, ORD-102 ...
  user_id        uuid not null references auth.users (id) on delete cascade,
  items          jsonb not null,                   -- [{book_id, book_code, title, author, language, selling_price, printed_mrp}]
  subtotal       numeric(10,2) not null check (subtotal > 0),
  wallet_applied numeric(10,2) not null default 0 check (wallet_applied >= 0),
  payable        numeric(10,2) not null check (payable >= 0),   -- cash/UPI on delivery
  address        jsonb not null,                   -- delivery address snapshot
  area           text not null,                    -- Surat area for the Sunday batch route
  status         text not null default 'Order Placed' check (status in (
                   'Order Placed','Out for Sunday Delivery','Delivered','Cancelled'
                 )),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

alter table public.orders enable row level security;

drop policy if exists "orders_select_own" on public.orders;
create policy "orders_select_own" on public.orders
  for select using (auth.uid() = user_id);

drop policy if exists "orders_insert_own" on public.orders;
create policy "orders_insert_own" on public.orders
  for insert with check (auth.uid() = user_id);

drop policy if exists "orders_admin_select" on public.orders;
create policy "orders_admin_select" on public.orders
  for select using (public.is_admin());

drop policy if exists "orders_admin_update" on public.orders;
create policy "orders_admin_update" on public.orders
  for update using (public.is_admin());

create index if not exists idx_orders_user   on public.orders (user_id);
create index if not exists idx_orders_area   on public.orders (area);
create index if not exists idx_orders_status on public.orders (status);

create or replace function public.assign_order_code()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if new.order_code is null or new.order_code = '' then
    new.order_code := 'ORD-' || nextval('public.order_code_seq');
  end if;
  return new;
end;
$$;

drop trigger if exists trg_assign_order_code on public.orders;
create trigger trg_assign_order_code
  before insert on public.orders
  for each row execute function public.assign_order_code();

-- reuse the Phase 1 updated_at toucher
drop trigger if exists trg_orders_touch on public.orders;
create trigger trg_orders_touch
  before update on public.orders
  for each row execute function public.touch_updated_at();

-- ----------------------------------------------------------------------------
-- 4. RPC: place_order — fully atomic checkout
--    a) locks the requested books, rejects any Sold copy (race-safe)
--    b) enforces the ₹199 minimum order subtotal
--    c) deducts the applied wallet balance + writes the Debit ledger entry
--    d) inserts the ORD-… order and marks every book 'Sold'
-- ----------------------------------------------------------------------------
create or replace function public.place_order(
  p_book_ids   uuid[],
  p_address_id uuid,
  p_use_wallet boolean default false
)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  v_uid        uuid := auth.uid();
  v_rows       record;
  v_count      int;
  v_subtotal   numeric(10,2) := 0;
  v_balance    numeric(10,2);
  v_applied    numeric(10,2) := 0;
  v_payable    numeric(10,2);
  v_addr       public.addresses;
  v_code       text;
  v_items      jsonb;
begin
  if v_uid is null then
    raise exception 'Sign in to place an order';
  end if;
  if p_book_ids is null or array_length(p_book_ids, 1) is null then
    raise exception 'Your cart is empty';
  end if;

  -- a) lock + validate every requested copy (row-level locks stop double-sells)
  select count(*), coalesce(sum(selling_price), 0), jsonb_agg(
    jsonb_build_object(
      'book_id',       b.id,
      'book_code',     b.book_code,
      'title',         b.title,
      'author',        b.author,
      'language',      b.language,
      'selling_price', b.selling_price,
      'printed_mrp',   b.printed_mrp
    ) order by b.book_code
  )
  into v_count, v_subtotal, v_items
  from (
    select * from public.books
    where id = any(p_book_ids)
    order by book_code
    for update
  ) b;

  if v_count <> (select count(distinct x) from unnest(p_book_ids) x) then
    raise exception 'Some books in your cart are no longer available';
  end if;

  if exists (
    select 1 from public.books
    where id = any(p_book_ids) and status <> 'Available'
  ) then
    raise exception 'A book in your cart has just been sold — remove it and try again';
  end if;

  if v_subtotal < 199 then
    raise exception 'Minimum order subtotal is ₹199 — add ₹% more to checkout',
      (199 - v_subtotal)::int;
  end if;

  -- b) validate the delivery address
  select * into v_addr from public.addresses
  where id = p_address_id and user_id = v_uid;
  if not found then
    raise exception 'Save a Surat delivery address before checkout';
  end if;

  -- c) wallet redemption (never more than the order total)
  select wallet_balance into v_balance from public.profiles where id = v_uid;
  if p_use_wallet and coalesce(v_balance, 0) > 0 then
    v_applied := least(v_balance, v_subtotal);
  end if;
  v_payable := v_subtotal - v_applied;

  -- d) order row + book status + wallet ledger, all-or-nothing
  insert into public.orders (user_id, items, subtotal, wallet_applied, payable, address, area)
  values (
    v_uid, v_items, v_subtotal, v_applied, v_payable,
    jsonb_build_object(
      'house',     v_addr.house,
      'apartment', v_addr.apartment,
      'street',    v_addr.street,
      'area',      v_addr.area,
      'pincode',   v_addr.pincode
    ),
    v_addr.area
  )
  returning order_code into v_code;

  update public.books
  set status = 'Sold', updated_at = now()
  where id = any(p_book_ids);

  if v_applied > 0 then
    update public.profiles
    set wallet_balance = wallet_balance - v_applied
    where id = v_uid;

    insert into public.wallet_transactions (user_id, type, amount, description)
    values (v_uid, 'Debit', v_applied, 'Wallet redemption for order ' || v_code);
  end if;

  return jsonb_build_object(
    'order_code',    v_code,
    'subtotal',      v_subtotal,
    'wallet_applied',v_applied,
    'payable',       v_payable
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 5. RPC: confirm_pickup_and_credit — now carries Language + auto-Category
--    into the published catalog entry (admin can override via chips).
-- ----------------------------------------------------------------------------
create or replace function public.confirm_pickup_and_credit(
  p_request_id    uuid,
  p_cover_url     text,
  p_actual_photos text[]   default null,
  p_selling_price numeric  default null,
  p_verified_mrp  numeric  default null,
  p_language      text     default null,
  p_categories    text[]   default null
)
returns text
language plpgsql
security definer set search_path = public
as $$
declare
  req        public.sell_requests;
  v_payout   numeric(10,2);
  v_mrp      numeric(10,2);
  v_price    numeric(10,2);
  v_code     text;
  v_lang     text;
  v_cats     text[];
  v_cat      text;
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

  v_lang := coalesce(nullif(p_language, ''), req.language, 'English');
  if v_lang not in ('English','Hindi','Gujarati') then v_lang := 'English'; end if;

  v_cats := coalesce(p_categories, req.categories, '{}');
  v_cats := (select array_agg(distinct c) from unnest(v_cats) c
             where c in ('Self-Help','Finance','Business','Psychology',
                         'Biography','Novel / Fiction','Stories / Literature','Philosophy'));
  if coalesce(array_length(v_cats, 1), 0) = 0 then v_cats := array[req.category]; end if;
  v_cat := v_cats[1];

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
    title, author, category, categories, language,
    printed_mrp, selling_price, condition_grade, condition_notes,
    cover_url, actual_photos, is_bestseller, status
  ) values (
    req.title,
    req.author,
    v_cat,
    v_cats,
    v_lang,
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
-- 6. GRANTS — explicit permissions so no call ever hits a permission error
-- ----------------------------------------------------------------------------
grant usage on schema public to anon, authenticated;

grant select on public.books to anon, authenticated;

grant select, insert, delete on public.wishlists to authenticated;

grant select, insert, update on public.sell_requests to authenticated;

grant select, insert, update, delete on public.addresses to authenticated;

grant select on public.profiles to anon, authenticated;

grant select on public.wallet_transactions to authenticated;

grant select, insert on public.orders to authenticated;
grant select, update on public.orders to authenticated;  -- admin writes pass via RLS is_admin()

grant usage, select on all sequences in schema public to authenticated;

revoke execute on function public.respond_to_counter_offer(uuid, boolean) from public, anon;
grant execute on function public.respond_to_counter_offer(uuid, boolean) to authenticated;

revoke execute on function public.confirm_pickup_and_credit(uuid, text, text[], numeric, numeric, text, text[]) from public, anon;
grant execute on function public.confirm_pickup_and_credit(uuid, text, text[], numeric, numeric, text, text[]) to authenticated;

revoke execute on function public.place_order(uuid[], uuid, boolean) from public, anon;
grant execute on function public.place_order(uuid[], uuid, boolean) to authenticated;

grant usage on schema storage to anon, authenticated;

-- ============================================================================
-- DONE. Verification (optional):
--   select order_code, subtotal, wallet_applied, payable, status from public.orders limit 5;
--   select title, language, categories from public.books limit 5;
--   select routine_name from information_schema.routines
--    where routine_schema='public' and routine_name in ('place_order','confirm_pickup_and_credit');
-- ============================================================================
