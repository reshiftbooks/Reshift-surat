-- ============================================================================
-- ReShift - Pre-loved Book Marketplace (Surat, India)
-- Complete database setup script
-- Run this ONCE in the Supabase SQL Editor (Dashboard > SQL Editor > New query)
-- Safe to re-run: every statement is idempotent.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. EXTENSIONS
-- ----------------------------------------------------------------------------
create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 2. SEQUENCES  (sequential codes: USR-101, USR-102 ... / BK-101, BK-102 ...)
-- ----------------------------------------------------------------------------
create sequence if not exists public.user_code_seq start 101;
create sequence if not exists public.book_code_seq start 101;

-- ----------------------------------------------------------------------------
-- 3. TABLES
-- ----------------------------------------------------------------------------

-- Public profile, auto-created from auth.users by trigger (section 4).
-- PRIVACY: contains no address. Seller identity is never exposed publicly.
create table if not exists public.profiles (
  id             uuid primary key references auth.users (id) on delete cascade,
  user_code      text unique,
  full_name      text,
  mobile         text,
  email          text,
  wallet_balance numeric(10,2) not null default 0 check (wallet_balance >= 0),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- Amazon/Meesho-style saved addresses. Strictly private to the owner.
create table if not exists public.addresses (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  house       text not null,                -- House / Flat / Shop No.
  apartment   text,                         -- Apartment / Society / Building
  street      text,                         -- Street / Road / Landmark
  area        text not null check (area in (
                'Varachha','Kapodra','Adajan','Vesu','Katargam',
                'Piplod','City Light','Pal','Udhna','Other')),
  pincode     text not null check (pincode ~ '^[1-9][0-9]{5}$'),
  is_default  boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- Catalog. Deliberately has NO seller name / phone / address / seller_id
-- columns, so no public query can ever leak seller identity.
create table if not exists public.books (
  id              uuid primary key default gen_random_uuid(),
  book_code       text unique,              -- BK-101, BK-102 ...
  title           text not null,
  author          text not null,
  category        text not null check (category in (
                    'Self-Help','Finance','Psychology','Business')),
  printed_mrp     numeric(10,2) not null check (printed_mrp > 0),
  selling_price   numeric(10,2) not null check (selling_price > 0),
  condition_grade text not null check (condition_grade in ('Mint','Good')),
  condition_notes text,
  cover_url       text,
  is_bestseller   boolean not null default false,
  status          text not null default 'Available' check (status in ('Available','Sold')),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

-- "Sell Books" submissions from logged-in users (reviewed by admin).
create table if not exists public.sell_requests (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade,
  title          text not null,
  author         text not null,
  category       text not null check (category in (
                   'Self-Help','Finance','Psychology','Business')),
  condition_grade text not null check (condition_grade in ('Mint','Good')),
  printed_mrp    numeric(10,2),
  expected_price numeric(10,2),
  notes          text,
  photo_url      text,
  status         text not null default 'Pending' check (status in ('Pending','Approved','Rejected')),
  created_at     timestamptz not null default now()
);

-- Wallet ledger (Phase 1: balance display; ready for future top-ups).
create table if not exists public.wallet_transactions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users (id) on delete cascade,
  type        text not null check (type in ('Credit','Debit')),
  amount      numeric(10,2) not null check (amount > 0),
  description text,
  created_at  timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 4. TRIGGERS
-- ----------------------------------------------------------------------------

-- 4a. Auto-create a profile for every new auth user (sign-up) with wallet 0.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, mobile, wallet_balance)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data ->> 'mobile',
    0
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 4b. Sequential user_code: USR-101, USR-102, USR-103 ...
create or replace function public.assign_user_code()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if new.user_code is null or new.user_code = '' then
    new.user_code := 'USR-' || nextval('public.user_code_seq');
  end if;
  return new;
end;
$$;

drop trigger if exists trg_assign_user_code on public.profiles;
create trigger trg_assign_user_code
  before insert on public.profiles
  for each row execute function public.assign_user_code();

-- 4c. Sequential book_code: BK-101, BK-102, BK-103 ...
create or replace function public.assign_book_code()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  if new.book_code is null or new.book_code = '' then
    new.book_code := 'BK-' || nextval('public.book_code_seq');
  end if;
  return new;
end;
$$;

drop trigger if exists trg_assign_book_code on public.books;
create trigger trg_assign_book_code
  before insert on public.books
  for each row execute function public.assign_book_code();

-- 4d. Keep updated_at fresh.
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_touch_profiles on public.profiles;
create trigger trg_touch_profiles before update on public.profiles
  for each row execute function public.touch_updated_at();

drop trigger if exists trg_touch_addresses on public.addresses;
create trigger trg_touch_addresses before update on public.addresses
  for each row execute function public.touch_updated_at();

drop trigger if exists trg_touch_books on public.books;
create trigger trg_touch_books before update on public.books
  for each row execute function public.touch_updated_at();

-- ----------------------------------------------------------------------------
-- 5. ADMIN HELPER
-- ----------------------------------------------------------------------------
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select coalesce(auth.email(), '') = 'upadhyayshivam909@gmail.com';
$$;

-- ----------------------------------------------------------------------------
-- 6. ROW LEVEL SECURITY
-- ----------------------------------------------------------------------------

alter table public.profiles             enable row level security;
alter table public.addresses            enable row level security;
alter table public.books                enable row level security;
alter table public.sell_requests        enable row level security;
alter table public.wallet_transactions  enable row level security;

-- profiles ---------------------------------------------------------------
drop policy if exists "profiles_select" on public.profiles;
create policy "profiles_select" on public.profiles
  for select using (auth.uid() = id or public.is_admin());

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

-- Lock down columns: a user may edit name/mobile only. user_code and
-- wallet_balance are system-managed and cannot be written by clients.
revoke update on table public.profiles from authenticated;
grant update (full_name, mobile) on table public.profiles to authenticated;

-- addresses ---------------------------------------------------------------
drop policy if exists "addresses_select_own" on public.addresses;
create policy "addresses_select_own" on public.addresses
  for select using (auth.uid() = user_id);

drop policy if exists "addresses_insert_own" on public.addresses;
create policy "addresses_insert_own" on public.addresses
  for insert with check (auth.uid() = user_id);

drop policy if exists "addresses_update_own" on public.addresses;
create policy "addresses_update_own" on public.addresses
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "addresses_delete_own" on public.addresses;
create policy "addresses_delete_own" on public.addresses
  for delete using (auth.uid() = user_id);

-- books -------------------------------------------------------------------
drop policy if exists "books_public_read" on public.books;
create policy "books_public_read" on public.books
  for select using (true);   -- public catalog; table holds no seller data

drop policy if exists "books_admin_insert" on public.books;
create policy "books_admin_insert" on public.books
  for insert with check (public.is_admin());

drop policy if exists "books_admin_update" on public.books;
create policy "books_admin_update" on public.books
  for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists "books_admin_delete" on public.books;
create policy "books_admin_delete" on public.books
  for delete using (public.is_admin());

-- sell_requests -----------------------------------------------------------
drop policy if exists "sell_requests_insert_own" on public.sell_requests;
create policy "sell_requests_insert_own" on public.sell_requests
  for insert with check (auth.uid() = user_id);

drop policy if exists "sell_requests_select" on public.sell_requests;
create policy "sell_requests_select" on public.sell_requests
  for select using (auth.uid() = user_id or public.is_admin());

drop policy if exists "sell_requests_admin_update" on public.sell_requests;
create policy "sell_requests_admin_update" on public.sell_requests
  for update using (public.is_admin()) with check (public.is_admin());

-- wallet_transactions ------------------------------------------------------
drop policy if exists "wallet_select" on public.wallet_transactions;
create policy "wallet_select" on public.wallet_transactions
  for select using (auth.uid() = user_id or public.is_admin());

drop policy if exists "wallet_admin_insert" on public.wallet_transactions;
create policy "wallet_admin_insert" on public.wallet_transactions
  for insert with check (public.is_admin());

-- ----------------------------------------------------------------------------
-- 7. STORAGE: public bucket "book-covers"
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('book-covers', 'book-covers', true)
on conflict (id) do update set public = true;

drop policy if exists "book_covers_public_read" on storage.objects;
create policy "book_covers_public_read" on storage.objects
  for select using (bucket_id = 'book-covers');

drop policy if exists "book_covers_admin_upload" on storage.objects;
create policy "book_covers_admin_upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'book-covers' and public.is_admin());

drop policy if exists "book_covers_admin_update" on storage.objects;
create policy "book_covers_admin_update" on storage.objects
  for update to authenticated
  using (bucket_id = 'book-covers' and public.is_admin())
  with check (bucket_id = 'book-covers' and public.is_admin());

drop policy if exists "book_covers_admin_delete" on storage.objects;
create policy "book_covers_admin_delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'book-covers' and public.is_admin());

-- ----------------------------------------------------------------------------
-- 8. INDEXES
-- ----------------------------------------------------------------------------
create index if not exists idx_books_category on public.books (category);
create index if not exists idx_books_status   on public.books (status);
create index if not exists idx_books_search   on public.books using gin (to_tsvector('english', title || ' ' || author));
create index if not exists idx_addresses_user on public.addresses (user_id);
create index if not exists idx_sells_user     on public.sell_requests (user_id);
create index if not exists idx_wallet_user    on public.wallet_transactions (user_id);

-- ----------------------------------------------------------------------------
-- 9. SEED DATA - 6 pre-loved books so the storefront opens rich and complete.
--    Covers ship with the app at /covers/*.jpg (swap for Supabase storage
--    URLs later if you upload them to the book-covers bucket).
--    book_code is set explicitly so the storefront opens as BK-101 ... BK-106;
--    the sequence is then advanced so the next admin-added book gets BK-107.
-- ----------------------------------------------------------------------------
insert into public.books (book_code, title, author, category, printed_mrp, selling_price, condition_grade, condition_notes, cover_url, is_bestseller, status)
values
  ('BK-101', 'Atomic Habits', 'James Clear', 'Self-Help', 799.00, 299.00, 'Mint',
   'Pristine copy. Pages crisp and unmarked, tight spine, no folds or highlights. Reads like new.',
   '/covers/atomic-habits.jpg', true, 'Available'),
  ('BK-102', 'The Psychology of Money', 'Morgan Housel', 'Finance', 499.00, 249.00, 'Mint',
   'Nearly new. Clean pages, sharp corners, intact binding. A couple of light shelf lines only.',
   '/covers/psychology-of-money.jpg', true, 'Available'),
  ('BK-103', 'Rich Dad Poor Dad', 'Robert T. Kiyosaki', 'Finance', 599.00, 229.00, 'Good',
   'Well-kept pre-owned copy. Mild crease on the front cover and gentle page yellowing. All pages intact and readable.',
   '/covers/rich-dad-poor-dad.jpg', true, 'Available'),
  ('BK-104', 'Deep Work', 'Cal Newport', 'Self-Help', 599.00, 259.00, 'Mint',
   'Excellent condition. No annotations, firm binding, bright clean covers. Barely flipped through.',
   '/covers/deep-work.jpg', true, 'Available'),
  ('BK-105', 'Ikigai', 'Hector Garcia & Francesc Miralles', 'Psychology', 550.00, 219.00, 'Good',
   'Loved but cared for. Light cover wear and faint spine crease; interior pages clean with no writing.',
   '/covers/ikigai.jpg', true, 'Available'),
  ('BK-106', 'The Almanack of Naval Ravikant', 'Eric Jorgenson', 'Business', 699.00, 279.00, 'Mint',
   'Fresh copy in top shape. Crisp matte cover, spotless pages, zero markings. A collector-grade used book.',
   '/covers/almanack-naval.jpg', true, 'Available')
on conflict (book_code) do nothing;

-- Advance the sequence past the seeded codes.
select setval('public.book_code_seq', 106, true);

-- ============================================================================
-- DONE. Verification queries (optional):
--   select * from public.books order by book_code;
--   select * from storage.buckets where id = 'book-covers';
-- ============================================================================
