-- ============================================================================
-- ReShift - UI/UX & BUSINESS-LOGIC POLISH · INCREMENTAL MIGRATION
-- Coupons (WELCOME30 / READ50) · ₹250 minimum order · coupon-aware checkout
-- 2-hour self-service order cancellation (restores stock + refunds wallet)
-- Delivery status renamed: 'Out for Sunday Delivery' → 'Out for Delivery'
--
-- Run in the Supabase SQL Editor AFTER setup.sql, phase2-migration.sql and
-- final-master-migration.sql. Safe to re-run: every statement is idempotent
-- or guarded. Includes ALL GRANT permissions for anon + authenticated.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. COUPONS — admin-managed, flat ₹ discounts with a minimum order subtotal
--    Starter codes: WELCOME30 (₹30 off on ₹250+) · READ50 (₹50 off on ₹449+)
-- ----------------------------------------------------------------------------
create table if not exists public.coupons (
  id              uuid primary key default gen_random_uuid(),
  code            text not null unique,
  discount_amount numeric(10,2) not null check (discount_amount > 0),
  min_order       numeric(10,2) not null default 0 check (min_order >= 0),
  active          boolean not null default true,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

alter table public.coupons enable row level security;

drop policy if exists "coupons_select_active" on public.coupons;
create policy "coupons_select_active" on public.coupons
  for select using (active = true or public.is_admin());

drop policy if exists "coupons_admin_insert" on public.coupons;
create policy "coupons_admin_insert" on public.coupons
  for insert with check (public.is_admin());

drop policy if exists "coupons_admin_update" on public.coupons;
create policy "coupons_admin_update" on public.coupons
  for update using (public.is_admin());

drop policy if exists "coupons_admin_delete" on public.coupons;
create policy "coupons_admin_delete" on public.coupons
  for delete using (public.is_admin());

-- reuse the Phase 1 updated_at toucher
drop trigger if exists trg_touch_coupons on public.coupons;
create trigger trg_touch_coupons
  before update on public.coupons
  for each row execute function public.touch_updated_at();

-- starter codes (idempotent upsert)
insert into public.coupons (code, discount_amount, min_order, active)
values
  ('WELCOME30', 30, 250, true),
  ('READ50',    50, 449, true)
on conflict (code) do update
  set discount_amount = excluded.discount_amount,
      min_order       = excluded.min_order,
      active          = true;

-- ----------------------------------------------------------------------------
-- 2. ORDERS — coupon snapshot columns + delivery-status rename
-- ----------------------------------------------------------------------------
alter table public.orders add column if not exists coupon_code     text;
alter table public.orders add column if not exists coupon_discount numeric(10,2) not null default 0
  check (coupon_discount >= 0);

-- Rename the dispatch status everywhere, then re-install the check
-- constraint with the new label set.
update public.orders set status = 'Out for Delivery' where status = 'Out for Sunday Delivery';

do $$
declare r record;
begin
  for r in
    select conname from pg_constraint
    where conrelid = 'public.orders'::regclass
      and contype = 'c'
      and pg_get_constraintdef(pg_constraint.oid) like '%status in%'
  loop
    execute format('alter table public.orders drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.orders
  add constraint orders_status_check
  check (status in ('Order Placed', 'Out for Delivery', 'Delivered', 'Cancelled'));

create index if not exists idx_orders_status on public.orders (status);

-- ----------------------------------------------------------------------------
-- 3. RPC: place_order (v2) — coupon-aware, ₹250 minimum, atomic checkout
--    a) locks the requested books, rejects any Sold copy (race-safe)
--    b) enforces the ₹250 minimum order subtotal (BEFORE discounts)
--    c) validates the coupon (active + minimum met), caps it at the subtotal
--    d) wallet applies only to what is left after the coupon
--    e) inserts the ORD-… order and marks every book 'Sold'
-- ----------------------------------------------------------------------------
drop function if exists public.place_order(uuid[], uuid, boolean);

create or replace function public.place_order(
  p_book_ids    uuid[],
  p_address_id  uuid,
  p_use_wallet  boolean default false,
  p_coupon_code text    default null
)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  v_uid        uuid := auth.uid();
  v_count      int;
  v_subtotal   numeric(10,2) := 0;
  v_balance    numeric(10,2);
  v_applied    numeric(10,2) := 0;
  v_payable    numeric(10,2);
  v_addr       public.addresses;
  v_code       text;
  v_items      jsonb;
  v_coup_code  text;
  v_coup_disc  numeric(10,2) := 0;
  v_coup_min   numeric(10,2);
  v_left       numeric(10,2);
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

  -- b) minimum order value, checked on the items subtotal BEFORE discounts
  if v_subtotal < 250 then
    raise exception 'Minimum order subtotal is ₹250 — add ₹% more to checkout',
      (250 - v_subtotal)::int;
  end if;

  -- c) validate the delivery address
  select * into v_addr from public.addresses
  where id = p_address_id and user_id = v_uid;
  if not found then
    raise exception 'Save a Surat delivery address before checkout';
  end if;

  -- d) coupon: must exist, be active, and meet its minimum order subtotal
  if p_coupon_code is not null and btrim(p_coupon_code) <> '' then
    select upper(btrim(c.code)), c.discount_amount, c.min_order
    into v_coup_code, v_coup_disc, v_coup_min
    from public.coupons c
    where upper(btrim(c.code)) = upper(btrim(p_coupon_code))
      and c.active = true;

    if not found then
      raise exception 'Coupon "%" is not valid', upper(btrim(p_coupon_code));
    end if;
    if v_subtotal < v_coup_min then
      raise exception 'Coupon % needs a minimum order of ₹% — add ₹% more',
        v_coup_code, v_coup_min::int, (v_coup_min - v_subtotal)::int;
    end if;
    v_coup_disc := least(v_coup_disc, v_subtotal);
  end if;

  -- e) wallet applies only to what is left after the coupon
  select wallet_balance into v_balance from public.profiles where id = v_uid;
  v_left := v_subtotal - v_coup_disc;
  if p_use_wallet and coalesce(v_balance, 0) > 0 and v_left > 0 then
    v_applied := least(v_balance, v_left);
  end if;
  v_payable := v_left - v_applied;

  -- f) order row + book status + wallet ledger, all-or-nothing
  insert into public.orders (
    user_id, items, subtotal, coupon_code, coupon_discount,
    wallet_applied, payable, address, area
  )
  values (
    v_uid, v_items, v_subtotal, v_coup_code, v_coup_disc,
    v_applied, v_payable,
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
    'order_code',      v_code,
    'subtotal',        v_subtotal,
    'coupon_code',     v_coup_code,
    'coupon_discount', v_coup_disc,
    'wallet_applied',  v_applied,
    'payable',         v_payable
  );
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. RPC: cancel_order — buyer self-service within 2 hours of placement
--    Atomic: sets 'Cancelled', restores every book to 'Available', and
--    refunds any applied wallet balance with a Credit ledger entry.
-- ----------------------------------------------------------------------------
create or replace function public.cancel_order(p_order_id uuid)
returns text
language plpgsql
security definer set search_path = public
as $$
declare
  v_uid     uuid := auth.uid();
  v_order   public.orders;
  v_book_ids uuid[];
begin
  if v_uid is null then
    raise exception 'Sign in to manage your orders';
  end if;

  select * into v_order from public.orders
  where id = p_order_id and user_id = v_uid
  for update;
  if not found then
    raise exception 'Order not found';
  end if;
  if v_order.status <> 'Order Placed' then
    raise exception 'Only orders still in Order Placed state can be cancelled';
  end if;
  if v_order.created_at < now() - interval '2 hours' then
    raise exception 'The 2-hour cancellation window has passed';
  end if;

  update public.orders
  set status = 'Cancelled', updated_at = now()
  where id = p_order_id;

  -- restore every copy in the order to the catalog
  v_book_ids := (
    select coalesce(array_agg(x->>'book_id')::uuid[], array[]::uuid[])
    from jsonb_array_elements(v_order.items) x
    where x->>'book_id' is not null
  );
  if array_length(v_book_ids, 1) > 0 then
    update public.books
    set status = 'Available', updated_at = now()
    where id = any(v_book_ids) and status = 'Sold';
  end if;

  -- refund any redeemed wallet balance
  if coalesce(v_order.wallet_applied, 0) > 0 then
    update public.profiles
    set wallet_balance = wallet_balance + v_order.wallet_applied
    where id = v_uid;

    insert into public.wallet_transactions (user_id, type, amount, description)
    values (v_uid, 'Credit', v_order.wallet_applied,
            'Refund for cancelled order ' || v_order.order_code);
  end if;

  return v_order.order_code;
end;
$$;

-- ----------------------------------------------------------------------------
-- 5. GRANTS — explicit permissions so no call ever hits a permission error
-- ----------------------------------------------------------------------------
grant usage on schema public to anon, authenticated;

grant select on public.coupons to anon, authenticated;   -- RLS: active rows only

grant select, insert on public.orders to authenticated;
grant select, update on public.orders to authenticated;  -- admin writes pass via RLS is_admin()

revoke execute on function public.place_order(uuid[], uuid, boolean, text) from public, anon;
grant execute on function public.place_order(uuid[], uuid, boolean, text) to authenticated;

revoke execute on function public.cancel_order(uuid) from public, anon;
grant execute on function public.cancel_order(uuid) to authenticated;

-- ============================================================================
-- DONE. Verification (optional):
--   select code, discount_amount, min_order, active from public.coupons;
--   select order_code, subtotal, coupon_discount, wallet_applied, payable, status
--     from public.orders limit 5;
--   select routine_name from information_schema.routines
--    where routine_schema='public'
--      and routine_name in ('place_order','cancel_order');
-- ============================================================================
