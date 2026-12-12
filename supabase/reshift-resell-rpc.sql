-- ============================================================================
-- ReShift — RESELL FINAL-STEP RPCs (fixes the error on the final
-- "Confirm Pickup & Credit Wallet" tab after approving a resell request)
--
-- WHY: the app calls confirm_pickup_and_credit with 7 parameters
--      (p_language + p_categories included), but the database only has the
--      older 5-parameter version (or none at all) → PostgREST replies
--      "Could not find the function confirm_pickup_and_credit in the
--      schema cache" exactly at the final publish step.
--
-- Run this ONCE in the Supabase SQL Editor (safe to re-run).
-- After running: log out/in of the app once (or wait ~30 s) so PostgREST
-- reloads the schema cache.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. SCHEMA SAFETY (idempotent — only adds what is missing)
--    The publish step writes language / categories / actual_photos into
--    books, so make sure every column and widened check exists.
-- ----------------------------------------------------------------------------
alter table public.books add column if not exists language        text not null default 'English';
alter table public.books add column if not exists categories      text[] not null default '{}';
alter table public.books add column if not exists actual_photos   text[];

alter table public.sell_requests add column if not exists language       text not null default 'English';
alter table public.sell_requests add column if not exists categories     text[] not null default '{}';

-- Widen the legacy 4-category check on books to the full storefront set
do $$
declare r record;
begin
  for r in
    select conname from pg_constraint
    where conrelid = 'public.books'::regclass
      and contype = 'c'
      and pg_get_constraintdef(pg_constraint.oid) ilike '%category%'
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

-- Same widening for sell_requests
do $$
declare r record;
begin
  for r in
    select conname from pg_constraint
    where conrelid = 'public.sell_requests'::regclass
      and contype = 'c'
      and pg_get_constraintdef(pg_constraint.oid) ilike '%category%'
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

-- ----------------------------------------------------------------------------
-- 2. RPC: respond_to_counter_offer — seller accepts / declines a counter-offer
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
-- 3. RPC: confirm_pickup_and_credit — the FINAL step
--    a) sell request -> 'Picked Up & Credited'
--    b) seller wallet credited INSTANTLY + ledger entry "Resale credit for <title>"
--    c) book published live with the next sequential BK- code
--
--    NOTE: replace the OLD 5-parameter version (phase 2) with this full
--    7-parameter one so the app's named-argument call matches exactly.
-- ----------------------------------------------------------------------------
drop function if exists public.confirm_pickup_and_credit(uuid, text, text[], numeric, numeric);
drop function if exists public.confirm_pickup_and_credit(uuid, text, text[], numeric, numeric, text, text[]);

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
-- 4. GRANTS — explicit execute permissions
-- ----------------------------------------------------------------------------
revoke execute on function public.respond_to_counter_offer(uuid, boolean) from public, anon;
grant execute on function public.respond_to_counter_offer(uuid, boolean) to authenticated;

revoke execute on function public.confirm_pickup_and_credit(uuid, text, text[], numeric, numeric, text, text[]) from public, anon;
grant execute on function public.confirm_pickup_and_credit(uuid, text, text[], numeric, numeric, text, text[]) to authenticated;

-- ----------------------------------------------------------------------------
-- 5. Reload the PostgREST schema cache
-- ----------------------------------------------------------------------------
notify pgrst, 'reload schema';

-- ============================================================================
-- DONE. Verify:
--   select routine_name, string_agg(parameter_name || ':' || data_type, ', ' order by ordinal_position)
--   from information_schema.parameters
--   where routine_schema='public' and routine_name='confirm_pickup_and_credit'
--   group by routine_name;   -- should list 7 parameters ending with p_categories
-- ============================================================================
