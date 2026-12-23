-- ============================================================
--  HISAB — all migrations in one idempotent file
--
--  Equivalent to migration_qa_fixes.sql: it folds in every earlier
--  migration (credit notes, cash register, stock adjustments, expenses,
--  public invoice, edit invoice, shop terms/signature) plus the
--  23 Dec 2026 QA security/validation fixes. Safe to re-run any number
--  of times, on a database created from an old schema.sql or from the
--  current one. For a brand-new project, run schema.sql instead.
--
--  HOW TO RUN: Supabase Dashboard > SQL Editor > New query > paste
--  this whole file > Run. Watch the Messages output for NOTICEs about
--  constraints/indexes that existing bad rows prevented from validating
--  (section 7) — fix those rows and re-run to finish.
-- ============================================================
-- ============================================================
--  1. TABLES
--  "create table if not exists" everywhere: on an existing database the
--  tables (and their data) are left untouched and only the missing
--  columns/tables below are added. On a fresh database this creates the
--  complete schema, check constraints included.
-- ============================================================

-- ---------- TENANTS ----------
create table if not exists public.shops (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null default 'My Shop',
  address            text default '',
  pin                text default '',
  gstin              text default '',
  state              text default '',
  phone              text default '',
  invoice_prefix     text not null default 'INV-',
  next_invoice_no    int  not null default 1,
  next_credit_note_no int not null default 1,
  logo_url           text,
  upi_qr_url         text,
  upi_id             text default '',
  terms              text default '',
  signature_url      text,
  created_at         timestamptz default now(),
  constraint shops_next_invoice_no_positive     check (next_invoice_no > 0),
  constraint shops_next_credit_note_no_positive check (next_credit_note_no > 0)
);

-- ---------- USER -> SHOP MAPPING ----------
-- SECURITY: clients may only SELECT their own profile row (see RLS below).
-- The shop_id link is written once by the signup trigger (security definer)
-- and can never be repointed by a client, which closes the shop-takeover hole.
create table if not exists public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  shop_id    uuid not null references public.shops(id) on delete cascade,
  email      text,
  role       text not null default 'owner',
  created_at timestamptz default now()
);
create index if not exists profiles_shop_idx on public.profiles(shop_id);

-- ---------- PRODUCTS ----------
create table if not exists public.products (
  id         uuid primary key default gen_random_uuid(),
  shop_id    uuid not null references public.shops(id) on delete cascade,
  name       text not null,
  hsn        text default '',
  unit       text default 'pcs',
  price      numeric not null default 0,
  gst        numeric not null default 0,
  stock      numeric not null default 0,
  low        numeric not null default 5,
  cost       numeric not null default 0,
  created_at timestamptz default now(),
  constraint products_price_nonneg check (price >= 0),
  constraint products_gst_slab     check (gst in (0, 5, 12, 18, 28)),
  constraint products_stock_nonneg check (stock >= 0),
  constraint products_low_nonneg   check (low >= 0),
  constraint products_cost_nonneg  check (cost >= 0)
);
create index if not exists products_shop_idx on public.products(shop_id);

-- ---------- CUSTOMERS ----------
create table if not exists public.customers (
  id         uuid primary key default gen_random_uuid(),
  shop_id    uuid not null references public.shops(id) on delete cascade,
  name       text not null,
  phone      text default '',
  gstin      text default '',
  state      text default '',
  address    text default '',
  created_at timestamptz default now(),
  constraint customers_gstin_format check (
    gstin is null or gstin = ''
    or gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$'
  )
);
create index if not exists customers_shop_idx on public.customers(shop_id);

-- ---------- INVOICES ----------
create table if not exists public.invoices (
  id               uuid primary key default gen_random_uuid(),
  shop_id          uuid not null references public.shops(id) on delete cascade,
  no               text not null,
  date             date not null default current_date,
  customer_id      uuid references public.customers(id) on delete set null,
  customer_name    text default 'Walk-in Customer',
  customer_gstin   text default '',
  customer_state   text default '',
  customer_phone   text default '',
  customer_address text default '',
  items            jsonb not null default '[]',
  inter_state      boolean default false,
  no_tax           boolean default false,
  taxable          numeric default 0,
  cgst             numeric default 0,
  sgst             numeric default 0,
  igst             numeric default 0,
  round            numeric default 0,
  total            numeric default 0,
  pay_mode         text default 'Cash',
  paid             numeric default 0,
  payments         jsonb not null default '[]',
  created_at       timestamptz default now(),
  constraint invoices_amounts_nonneg check (
    coalesce(taxable, 0) >= 0 and coalesce(cgst, 0) >= 0
    and coalesce(sgst, 0) >= 0 and coalesce(igst, 0) >= 0
    and coalesce(total, 0) >= 0 and coalesce(paid, 0) >= 0
  ),
  constraint invoices_paid_within_total check (
    coalesce(paid, 0) <= coalesce(total, 0) + 0.01
  ),
  constraint invoices_pay_mode_valid check (
    pay_mode is null or pay_mode in ('Cash', 'UPI', 'Card', 'Credit')
  )
);
create index if not exists invoices_shop_idx     on public.invoices(shop_id);
create index if not exists invoices_date_idx     on public.invoices(shop_id, date);
create index if not exists invoices_customer_idx on public.invoices(customer_id);
create index if not exists invoices_shop_created_idx on public.invoices(shop_id, created_at);

-- ---------- PURCHASES (Stock In) ----------
create table if not exists public.purchases (
  id           uuid primary key default gen_random_uuid(),
  shop_id      uuid not null references public.shops(id) on delete cascade,
  date         date not null default current_date,
  product_id   uuid references public.products(id) on delete set null,
  product_name text default '',
  qty          numeric not null default 0,
  cost         numeric not null default 0,
  supplier     text default '',
  note         text default '',
  created_at   timestamptz default now(),
  constraint purchases_qty_positive check (qty > 0),
  constraint purchases_cost_nonneg  check (cost >= 0)
);
create index if not exists purchases_shop_idx on public.purchases(shop_id);

-- ---------- CREDIT NOTES (Sales Returns) ----------
create table if not exists public.credit_notes (
  id         uuid primary key default gen_random_uuid(),
  shop_id    uuid not null references public.shops(id) on delete cascade,
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  no         text not null,
  date       date not null default current_date,
  items      jsonb not null default '[]',
  total      numeric not null default 0,
  reason     text default '',
  note       text default '',
  created_at timestamptz default now(),
  constraint credit_notes_total_nonneg check (total >= 0)
);
create index if not exists credit_notes_shop_idx    on public.credit_notes(shop_id);
create index if not exists credit_notes_invoice_idx on public.credit_notes(invoice_id);
create index if not exists credit_notes_date_idx    on public.credit_notes(shop_id, date);

-- ---------- CASH REGISTER ----------
create table if not exists public.cash_register (
  id         uuid primary key default gen_random_uuid(),
  shop_id    uuid not null references public.shops(id) on delete cascade,
  date       date not null default current_date,
  opening    numeric not null default 0,
  expenses   numeric not null default 0,
  closing    numeric not null default 0,
  notes      text default '',
  created_at timestamptz default now(),
  unique (shop_id, date),
  constraint cash_register_amounts_nonneg check (opening >= 0 and expenses >= 0 and closing >= 0)
);
create index if not exists cash_register_shop_idx on public.cash_register(shop_id);
create index if not exists cash_register_date_idx on public.cash_register(shop_id, date);

-- ---------- STOCK ADJUSTMENTS ----------
create table if not exists public.stock_adjustments (
  id           uuid primary key default gen_random_uuid(),
  shop_id      uuid not null references public.shops(id) on delete cascade,
  date         date not null default current_date,
  product_id   uuid references public.products(id) on delete set null,
  product_name text default '',
  qty_change   numeric not null default 0,
  reason       text not null default 'other',
  note         text default '',
  created_at   timestamptz default now(),
  constraint stock_adjustments_qty_change_nonzero check (qty_change <> 0)
);
create index if not exists stock_adjustments_shop_idx on public.stock_adjustments(shop_id);
create index if not exists stock_adjustments_date_idx on public.stock_adjustments(shop_id, date);

-- ---------- EXPENSES ----------
create table if not exists public.expenses (
  id          uuid primary key default gen_random_uuid(),
  shop_id     uuid not null references public.shops(id) on delete cascade,
  date        date not null default current_date,
  category    text not null default 'Other',
  amount      numeric not null default 0,
  description text default '',
  created_at  timestamptz default now(),
  constraint expenses_amount_positive check (amount > 0)
);
create index if not exists expenses_shop_idx on public.expenses(shop_id);
create index if not exists expenses_date_idx on public.expenses(shop_id, date);

-- ============================================================
--  2. COLUMNS THAT OLDER DATABASES MAY BE MISSING (schema drift)
-- ============================================================
alter table public.shops    add column if not exists terms text default '';
alter table public.shops    add column if not exists signature_url text;
alter table public.shops    add column if not exists next_credit_note_no int not null default 1;
alter table public.invoices add column if not exists no_tax boolean default false;
alter table public.invoices add column if not exists payments jsonb not null default '[]';

-- Keep the number counters ahead of every number already issued, so a
-- drifted/seeded database can never hand out a duplicate invoice or
-- credit-note number. This only ever RAISES a counter (a gap is harmless);
-- re-running it after new bills are issued is a no-op. Old credit notes
-- were numbered from next_invoice_no without incrementing it, so their
-- numbers are folded in here too.
update public.shops s set
  next_invoice_no = greatest(
    coalesce(s.next_invoice_no, 1), 1,
    coalesce((select max(substring(i.no from '([0-9]+)$')::int) + 1
                from public.invoices i
               where i.shop_id = s.id and i.no ~ '[0-9]+$'
                 and length(substring(i.no from '([0-9]+)$')) <= 9), 1)
  ),
  next_credit_note_no = greatest(
    coalesce(s.next_credit_note_no, 1), 1,
    coalesce((select max(substring(c.no from '([0-9]+)$')::int) + 1
                from public.credit_notes c
               where c.shop_id = s.id and c.no ~ '[0-9]+$'
                 and length(substring(c.no from '([0-9]+)$')) <= 9), 1)
  );

-- ============================================================
--  3. HELPERS + SIGNUP TRIGGER
-- ============================================================

-- Current user's shop id (null when signed out / no profile yet).
create or replace function public.auth_shop_id()
returns uuid language sql stable security definer set search_path = public as $$
  select shop_id from public.profiles where id = auth.uid()
$$;
revoke all on function public.auth_shop_id() from public;
grant execute on function public.auth_shop_id() to anon, authenticated;

-- New auth user -> new shop + profile. Security definer, so it can write
-- profiles even though clients themselves have no insert policy (below).
-- shop_name / state are read from the signup metadata.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare new_shop uuid;
begin
  insert into public.shops (name, state)
  values (
    coalesce(nullif(new.raw_user_meta_data->>'shop_name', ''), 'My Shop'),
    coalesce(new.raw_user_meta_data->>'state', '')
  )
  returning id into new_shop;

  insert into public.profiles (id, shop_id, email)
  values (new.id, new_shop, new.email);

  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================
--  4. RPCs — all security definer, all re-check the caller's shop and
--  validate money/stock inputs server-side. Names and argument lists are
--  unchanged from the originals (the app already calls them this way).
-- ============================================================

-- ---------- create_invoice (19 args): numbering + stock, atomically ----------
create or replace function public.create_invoice(
  p_date date,
  p_customer_id uuid,
  p_customer_name text,
  p_customer_gstin text,
  p_customer_state text,
  p_customer_phone text,
  p_customer_address text,
  p_items jsonb,
  p_inter_state boolean,
  p_no_tax boolean,
  p_taxable numeric,
  p_cgst numeric,
  p_sgst numeric,
  p_igst numeric,
  p_round numeric,
  p_total numeric,
  p_pay_mode text,
  p_paid numeric,
  p_payments jsonb
) returns public.invoices
language plpgsql security definer set search_path = public as $$
declare
  v_shop uuid := public.auth_shop_id();
  v_inv  public.invoices;
  it     jsonb;
  v_pid  text;
  v_qty  numeric;
  v_price numeric;
  v_disc numeric;
  v_gst  numeric;
  v_stock numeric;
  v_pname text;
  v_lines int;
  v_tol  numeric;
  v_taxable_calc numeric := 0;
  v_tax_calc     numeric := 0;
  v_prefix text;
  v_no     int;
begin

  if v_shop is null then raise exception 'No shop for current user'; end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Invoice must have at least one item';
  end if;
  if p_pay_mode is null or p_pay_mode not in ('Cash', 'UPI', 'Card', 'Credit') then
    raise exception 'Invalid payment mode: %', coalesce(p_pay_mode, '(none)');
  end if;
  if p_taxable is null or p_cgst is null or p_sgst is null or p_igst is null
     or p_total is null or p_paid is null then
    raise exception 'Invoice totals are required';
  end if;
  if p_taxable < 0 or p_cgst < 0 or p_sgst < 0 or p_igst < 0 or p_total < 0 then
    raise exception 'Invoice amounts cannot be negative';
  end if;
  if p_paid < 0 or p_paid > p_total + 0.01 then
    raise exception 'Paid amount (%) must be between 0 and the invoice total (%)', p_paid, p_total;
  end if;
  if abs(coalesce(p_round, 0)) > 1 then
    raise exception 'Round-off must be within 1 rupee';
  end if;
  if p_payments is not null and jsonb_typeof(p_payments) <> 'array' then
    raise exception 'Payments must be a list';
  end if;
  for it in select * from jsonb_array_elements(coalesce(p_payments, '[]'::jsonb)) loop
    if jsonb_typeof(it) <> 'object'
       or jsonb_typeof(it->'amount') is distinct from 'number'
       or (it->>'amount')::numeric < 0 then
      raise exception 'Invalid payment entry';
    end if;
    if coalesce(it->>'mode', 'Cash') not in ('Cash', 'UPI', 'Card', 'Credit', 'Cheque', 'Bank') then
      raise exception 'Invalid payment mode in payments: %', it->>'mode';
    end if;
  end loop;
  if p_customer_id is not null and not exists (
    select 1 from public.customers where id = p_customer_id and shop_id = v_shop
  ) then
    raise exception 'Customer not found in your shop';
  end if;

  -- Per-line validation + recompute taxable/tax from the lines themselves,
  -- so client-sent totals cannot quietly disagree with the items.
  v_lines := jsonb_array_length(p_items);
  for it in select * from jsonb_array_elements(p_items) loop
    if jsonb_typeof(it) <> 'object' then
      raise exception 'Invalid invoice item';
    end if;
    if coalesce(btrim(it->>'name'), '') = '' then
      raise exception 'Every invoice item needs a name';
    end if;
    if jsonb_typeof(it->'qty') is distinct from 'number'
       or jsonb_typeof(it->'price') is distinct from 'number' then
      raise exception 'Item "%" needs a numeric quantity and price', it->>'name';
    end if;
    if (it ? 'disc') and jsonb_typeof(it->'disc') not in ('number', 'null') then
      raise exception 'Discount for "%" must be a number', it->>'name';
    end if;
    if (it ? 'gst') and jsonb_typeof(it->'gst') not in ('number', 'null') then
      raise exception 'GST rate for "%" must be a number', it->>'name';
    end if;
    v_qty   := (it->>'qty')::numeric;
    v_price := (it->>'price')::numeric;
    v_disc  := case when jsonb_typeof(it->'disc') = 'number' then (it->>'disc')::numeric else 0 end;
    v_gst   := case when jsonb_typeof(it->'gst')  = 'number' then (it->>'gst')::numeric  else 0 end;
    if v_qty <= 0 then
      raise exception 'Quantity for "%" must be more than 0', it->>'name';
    end if;
    if v_price < 0 then
      raise exception 'Price for "%" cannot be negative', it->>'name';
    end if;
    if v_disc < 0 or v_disc > 100 then
      raise exception 'Discount for "%" must be between 0 and 100%%', it->>'name';
    end if;
    if not coalesce(p_no_tax, false) and v_gst not in (0, 5, 12, 18, 28) then
      raise exception 'GST rate for "%" must be 0, 5, 12, 18 or 28%%', it->>'name';
    end if;
    v_pid := nullif(btrim(coalesce(it->>'productId', '')), '');
    if v_pid is not null
       and v_pid !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
      raise exception 'Invalid product id for "%"', it->>'name';
    end if;
    v_taxable_calc := v_taxable_calc + v_qty * v_price * (1 - v_disc / 100);
    if not coalesce(p_no_tax, false) then
      v_tax_calc := v_tax_calc + v_qty * v_price * (1 - v_disc / 100) * v_gst / 100;
    end if;
  end loop;

  -- Tolerances: the app rounds each line to 2dp, so allow a couple of paise
  -- per line on taxable/tax, and 1 rupee on the (rupee-rounded) total.
  v_tol := 0.02 * v_lines + 0.05;
  if abs(p_taxable - v_taxable_calc) > v_tol then
    raise exception 'Taxable amount does not match the items (expected about %)',
      round(v_taxable_calc, 2);
  end if;
  if coalesce(p_no_tax, false) then
    if p_cgst > v_tol or p_sgst > v_tol or p_igst > v_tol then
      raise exception 'Tax amounts must be 0 on a no-tax bill';
    end if;
  elsif coalesce(p_inter_state, false) then
    if abs(p_igst - v_tax_calc) > v_tol or p_cgst > v_tol or p_sgst > v_tol then
      raise exception 'IGST does not match the items (expected about %)', round(v_tax_calc, 2);
    end if;
  else
    if abs(p_cgst - v_tax_calc / 2) > v_tol
       or abs(p_sgst - v_tax_calc / 2) > v_tol or p_igst > v_tol then
      raise exception 'CGST/SGST do not match the items (expected about % each)',
        round(v_tax_calc / 2, 2);
    end if;
  end if;
  if abs(p_total - (p_taxable + p_cgst + p_sgst + p_igst + coalesce(p_round, 0))) > 1 then
    raise exception 'Invoice total does not match taxable + tax + round-off';
  end if;
  if abs(p_total - (v_taxable_calc + v_tax_calc)) > 1 then
    raise exception 'Invoice total does not match the items (expected about %)',
      round(v_taxable_calc + v_tax_calc, 2);
  end if;

  -- Lock the shop row so two sales cannot grab the same number.
  select invoice_prefix, next_invoice_no into v_prefix, v_no
    from public.shops where id = v_shop for update;
  if not found then raise exception 'Shop not found'; end if;


  for it in select * from jsonb_array_elements(p_items) loop
    v_pid := nullif(btrim(coalesce(it->>'productId', '')), '');
    if v_pid is not null then
      v_qty := (it->>'qty')::numeric;
      select stock, name into v_stock, v_pname
        from public.products
       where id = v_pid::uuid and shop_id = v_shop
       for update;
      if not found then
        raise exception 'Product "%" was not found in your shop', coalesce(it->>'name', v_pid);
      end if;
      if v_stock < v_qty then
        raise exception 'Not enough stock for "%": % available, % billed', v_pname, v_stock, v_qty;
      end if;
      update public.products set stock = stock - v_qty
       where id = v_pid::uuid and shop_id = v_shop;
    end if;
  end loop;

  insert into public.invoices (
    shop_id, no, date, customer_id, customer_name, customer_gstin,
    customer_state, customer_phone, customer_address, items, inter_state,
    no_tax, taxable, cgst, sgst, igst, round, total, pay_mode, paid, payments
  ) values (
    v_shop, coalesce(v_prefix, 'INV-') || lpad(v_no::text, 4, '0'),
    coalesce(p_date, current_date), p_customer_id,
    coalesce(nullif(btrim(p_customer_name), ''), 'Walk-in Customer'),
    coalesce(p_customer_gstin, ''), coalesce(p_customer_state, ''),
    coalesce(p_customer_phone, ''), coalesce(p_customer_address, ''),
    p_items, coalesce(p_inter_state, false), coalesce(p_no_tax, false),
    p_taxable, p_cgst, p_sgst, p_igst, coalesce(p_round, 0), p_total,
    p_pay_mode, p_paid, coalesce(p_payments, '[]'::jsonb)
  ) returning * into v_inv;

  update public.shops set next_invoice_no = next_invoice_no + 1 where id = v_shop;

  return v_inv;
end $$;
revoke all on function public.create_invoice(date,uuid,text,text,text,text,text,jsonb,boolean,boolean,numeric,numeric,numeric,numeric,numeric,numeric,text,numeric,jsonb) from public, anon;
grant execute on function public.create_invoice(date,uuid,text,text,text,text,text,jsonb,boolean,boolean,numeric,numeric,numeric,numeric,numeric,numeric,text,numeric,jsonb) to authenticated;

-- ---------- update_invoice (19 args): restore old stock, deduct new ----------
-- Restoring the old quantities first means "stock + old qty >= new qty" is
-- exactly the check the deduction step performs; if it raises, the whole
-- transaction (including the restore) rolls back.
create or replace function public.update_invoice(
  p_id uuid,
  p_customer_id uuid,
  p_customer_name text,
  p_customer_gstin text,
  p_customer_state text,
  p_customer_phone text,
  p_customer_address text,
  p_items jsonb,
  p_inter_state boolean,
  p_no_tax boolean,
  p_taxable numeric,
  p_cgst numeric,
  p_sgst numeric,
  p_igst numeric,
  p_round numeric,
  p_total numeric,
  p_pay_mode text,
  p_paid numeric,
  p_payments jsonb
) returns public.invoices
language plpgsql security definer set search_path = public as $$
declare
  v_shop uuid := public.auth_shop_id();
  v_inv  public.invoices;
  it     jsonb;
  v_pid  text;
  v_qty  numeric;
  v_price numeric;
  v_disc numeric;
  v_gst  numeric;
  v_stock numeric;
  v_pname text;
  v_lines int;
  v_tol  numeric;
  v_taxable_calc numeric := 0;
  v_tax_calc     numeric := 0;
  old_it jsonb;
begin

  if v_shop is null then raise exception 'No shop for current user'; end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Invoice must have at least one item';
  end if;
  if p_pay_mode is null or p_pay_mode not in ('Cash', 'UPI', 'Card', 'Credit') then
    raise exception 'Invalid payment mode: %', coalesce(p_pay_mode, '(none)');
  end if;
  if p_taxable is null or p_cgst is null or p_sgst is null or p_igst is null
     or p_total is null or p_paid is null then
    raise exception 'Invoice totals are required';
  end if;
  if p_taxable < 0 or p_cgst < 0 or p_sgst < 0 or p_igst < 0 or p_total < 0 then
    raise exception 'Invoice amounts cannot be negative';
  end if;
  if p_paid < 0 or p_paid > p_total + 0.01 then
    raise exception 'Paid amount (%) must be between 0 and the invoice total (%)', p_paid, p_total;
  end if;
  if abs(coalesce(p_round, 0)) > 1 then
    raise exception 'Round-off must be within 1 rupee';
  end if;
  if p_payments is not null and jsonb_typeof(p_payments) <> 'array' then
    raise exception 'Payments must be a list';
  end if;
  for it in select * from jsonb_array_elements(coalesce(p_payments, '[]'::jsonb)) loop
    if jsonb_typeof(it) <> 'object'
       or jsonb_typeof(it->'amount') is distinct from 'number'
       or (it->>'amount')::numeric < 0 then
      raise exception 'Invalid payment entry';
    end if;
    if coalesce(it->>'mode', 'Cash') not in ('Cash', 'UPI', 'Card', 'Credit', 'Cheque', 'Bank') then
      raise exception 'Invalid payment mode in payments: %', it->>'mode';
    end if;
  end loop;
  if p_customer_id is not null and not exists (
    select 1 from public.customers where id = p_customer_id and shop_id = v_shop
  ) then
    raise exception 'Customer not found in your shop';
  end if;

  -- Per-line validation + recompute taxable/tax from the lines themselves,
  -- so client-sent totals cannot quietly disagree with the items.
  v_lines := jsonb_array_length(p_items);
  for it in select * from jsonb_array_elements(p_items) loop
    if jsonb_typeof(it) <> 'object' then
      raise exception 'Invalid invoice item';
    end if;
    if coalesce(btrim(it->>'name'), '') = '' then
      raise exception 'Every invoice item needs a name';
    end if;
    if jsonb_typeof(it->'qty') is distinct from 'number'
       or jsonb_typeof(it->'price') is distinct from 'number' then
      raise exception 'Item "%" needs a numeric quantity and price', it->>'name';
    end if;
    if (it ? 'disc') and jsonb_typeof(it->'disc') not in ('number', 'null') then
      raise exception 'Discount for "%" must be a number', it->>'name';
    end if;
    if (it ? 'gst') and jsonb_typeof(it->'gst') not in ('number', 'null') then
      raise exception 'GST rate for "%" must be a number', it->>'name';
    end if;
    v_qty   := (it->>'qty')::numeric;
    v_price := (it->>'price')::numeric;
    v_disc  := case when jsonb_typeof(it->'disc') = 'number' then (it->>'disc')::numeric else 0 end;
    v_gst   := case when jsonb_typeof(it->'gst')  = 'number' then (it->>'gst')::numeric  else 0 end;
    if v_qty <= 0 then
      raise exception 'Quantity for "%" must be more than 0', it->>'name';
    end if;
    if v_price < 0 then
      raise exception 'Price for "%" cannot be negative', it->>'name';
    end if;
    if v_disc < 0 or v_disc > 100 then
      raise exception 'Discount for "%" must be between 0 and 100%%', it->>'name';
    end if;
    if not coalesce(p_no_tax, false) and v_gst not in (0, 5, 12, 18, 28) then
      raise exception 'GST rate for "%" must be 0, 5, 12, 18 or 28%%', it->>'name';
    end if;
    v_pid := nullif(btrim(coalesce(it->>'productId', '')), '');
    if v_pid is not null
       and v_pid !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
      raise exception 'Invalid product id for "%"', it->>'name';
    end if;
    v_taxable_calc := v_taxable_calc + v_qty * v_price * (1 - v_disc / 100);
    if not coalesce(p_no_tax, false) then
      v_tax_calc := v_tax_calc + v_qty * v_price * (1 - v_disc / 100) * v_gst / 100;
    end if;
  end loop;

  -- Tolerances: the app rounds each line to 2dp, so allow a couple of paise
  -- per line on taxable/tax, and 1 rupee on the (rupee-rounded) total.
  v_tol := 0.02 * v_lines + 0.05;
  if abs(p_taxable - v_taxable_calc) > v_tol then
    raise exception 'Taxable amount does not match the items (expected about %)',
      round(v_taxable_calc, 2);
  end if;
  if coalesce(p_no_tax, false) then
    if p_cgst > v_tol or p_sgst > v_tol or p_igst > v_tol then
      raise exception 'Tax amounts must be 0 on a no-tax bill';
    end if;
  elsif coalesce(p_inter_state, false) then
    if abs(p_igst - v_tax_calc) > v_tol or p_cgst > v_tol or p_sgst > v_tol then
      raise exception 'IGST does not match the items (expected about %)', round(v_tax_calc, 2);
    end if;
  else
    if abs(p_cgst - v_tax_calc / 2) > v_tol
       or abs(p_sgst - v_tax_calc / 2) > v_tol or p_igst > v_tol then
      raise exception 'CGST/SGST do not match the items (expected about % each)',
        round(v_tax_calc / 2, 2);
    end if;
  end if;
  if abs(p_total - (p_taxable + p_cgst + p_sgst + p_igst + coalesce(p_round, 0))) > 1 then
    raise exception 'Invoice total does not match taxable + tax + round-off';
  end if;
  if abs(p_total - (v_taxable_calc + v_tax_calc)) > 1 then
    raise exception 'Invoice total does not match the items (expected about %)',
      round(v_taxable_calc + v_tax_calc, 2);
  end if;

  select * into v_inv from public.invoices
   where id = p_id and shop_id = v_shop for update;
  if not found then raise exception 'Invoice not found'; end if;

  -- Use the locked row: a collection can commit while an edit is in flight.
  if exists (select 1 from public.credit_notes where invoice_id = p_id and shop_id = v_shop) then
    raise exception 'Invoices with recorded returns cannot be edited';
  end if;
  p_paid := coalesce(v_inv.paid, 0);
  p_payments := coalesce(v_inv.payments, '[]'::jsonb);
  if p_paid > p_total then raise exception 'Invoice total is below recorded payments'; end if;

  -- Put the old quantities back (skip service lines, deleted products and
  -- any legacy line whose qty is not a number).
  for old_it in select * from jsonb_array_elements(coalesce(v_inv.items, '[]'::jsonb)) loop
    v_pid := nullif(btrim(coalesce(old_it->>'productId', '')), '');
    if v_pid is not null
       and v_pid ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
       and jsonb_typeof(old_it->'qty') = 'number' then
      update public.products
         set stock = stock + (old_it->>'qty')::numeric
       where id = v_pid::uuid and shop_id = v_shop;
    end if;
  end loop;


  for it in select * from jsonb_array_elements(p_items) loop
    v_pid := nullif(btrim(coalesce(it->>'productId', '')), '');
    if v_pid is not null then
      v_qty := (it->>'qty')::numeric;
      select stock, name into v_stock, v_pname
        from public.products
       where id = v_pid::uuid and shop_id = v_shop
       for update;
      if not found then
        raise exception 'Product "%" was not found in your shop', coalesce(it->>'name', v_pid);
      end if;
      if v_stock < v_qty then
        raise exception 'Not enough stock for "%": % available, % billed', v_pname, v_stock, v_qty;
      end if;
      update public.products set stock = stock - v_qty
       where id = v_pid::uuid and shop_id = v_shop;
    end if;
  end loop;

  update public.invoices set
    customer_id = p_customer_id,
    customer_name = coalesce(nullif(btrim(p_customer_name), ''), 'Walk-in Customer'),
    customer_gstin = coalesce(p_customer_gstin, ''),
    customer_state = coalesce(p_customer_state, ''),
    customer_phone = coalesce(p_customer_phone, ''),
    customer_address = coalesce(p_customer_address, ''),
    items = p_items,
    inter_state = coalesce(p_inter_state, false),
    no_tax = coalesce(p_no_tax, false),
    taxable = p_taxable, cgst = p_cgst, sgst = p_sgst, igst = p_igst,
    round = coalesce(p_round, 0), total = p_total,
    pay_mode = p_pay_mode, paid = p_paid,
    payments = coalesce(p_payments, '[]'::jsonb)
   where id = p_id and shop_id = v_shop
   returning * into v_inv;

  return v_inv;
end $$;
revoke all on function public.update_invoice(uuid,uuid,text,text,text,text,text,jsonb,boolean,boolean,numeric,numeric,numeric,numeric,numeric,numeric,text,numeric,jsonb) from public, anon;
grant execute on function public.update_invoice(uuid,uuid,text,text,text,text,text,jsonb,boolean,boolean,numeric,numeric,numeric,numeric,numeric,numeric,text,numeric,jsonb) to authenticated;

-- ---------- add_payment (4 args): collect against the real due ----------
-- Due = total - paid - credit notes. Overpayment is rejected, not stored.
create or replace function public.add_payment(
  p_invoice_id uuid, p_amount numeric, p_mode text, p_date date
) returns public.invoices
language plpgsql security definer set search_path = public as $$
declare
  v_shop   uuid := public.auth_shop_id();
  v_inv    public.invoices;
  v_credit numeric;
  v_due    numeric;
begin
  if v_shop is null then raise exception 'No shop for current user'; end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Payment amount must be more than 0';
  end if;
  if p_mode is null or p_mode not in ('Cash', 'UPI', 'Card', 'Cheque', 'Bank') then
    raise exception 'Invalid payment mode: %', coalesce(p_mode, '(none)');
  end if;

  select * into v_inv from public.invoices
   where id = p_invoice_id and shop_id = v_shop for update;
  if not found then raise exception 'Invoice not found'; end if;

  select coalesce(sum(total), 0) into v_credit
    from public.credit_notes
   where invoice_id = p_invoice_id and shop_id = v_shop;

  v_due := coalesce(v_inv.total, 0) - coalesce(v_inv.paid, 0) - v_credit;
  if p_amount > v_due + 0.01 then
    raise exception 'Payment (%) is more than the amount due (%)',
      p_amount, greatest(round(v_due, 2), 0);
  end if;

  update public.invoices
     set paid = round(coalesce(paid, 0) + p_amount, 2),
         payments = coalesce(payments, '[]'::jsonb) || jsonb_build_array(
           jsonb_build_object('date', coalesce(p_date, current_date),
                              'amount', p_amount, 'mode', p_mode))
   where id = p_invoice_id and shop_id = v_shop
   returning * into v_inv;

  return v_inv;
end $$;
revoke all on function public.add_payment(uuid,numeric,text,date) from public, anon;
grant execute on function public.add_payment(uuid,numeric,text,date) to authenticated;

-- ---------- create_credit_note (6 args): sales return ----------
-- p_total is kept for compatibility but IGNORED: the refund is recomputed
-- server-side pro-rata from the original invoice lines, honouring each
-- line's discount and the invoice's no-tax flag. Returned quantity per
-- product (or per name for service lines) can never exceed what was billed,
-- counting all earlier credit notes on the invoice. The credit-note number
-- comes from shops.next_credit_note_no and always increments.
create or replace function public.create_credit_note(
  p_invoice_id uuid,
  p_date date,
  p_items jsonb,
  p_total numeric,
  p_reason text,
  p_note text
) returns public.credit_notes
language plpgsql security definer set search_path = public as $$
declare
  v_shop    uuid := public.auth_shop_id();
  v_inv     public.invoices;
  v_prefix  text;
  v_no      int;
  v_cn      public.credit_notes;
  it        jsonb;
  orig      jsonb;
  v_key     text;
  v_qty     numeric;
  v_orig_qty     numeric;
  v_orig_taxable numeric;
  v_orig_tax     numeric;
  v_returned_qty numeric;
  v_requested_qty numeric;
  v_line_taxable numeric;
  v_line_tax     numeric;
  v_total   numeric := 0;
  v_items_out jsonb := '[]'::jsonb;
begin
  if v_shop is null then raise exception 'No shop for current user'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Select at least one item to return';
  end if;

  -- Lock the invoice: serialises credit notes (and payments/edits) on it,
  -- so the cumulative-returned check below cannot race.
  select * into v_inv from public.invoices
   where id = p_invoice_id and shop_id = v_shop for update;
  if not found then raise exception 'Invoice not found'; end if;

  for it in select * from jsonb_array_elements(p_items) loop
    if jsonb_typeof(it) <> 'object'
       or jsonb_typeof(it->'qty') is distinct from 'number' then
      raise exception 'Invalid return item';
    end if;
    v_qty := (it->>'qty')::numeric;
    if v_qty <= 0 then
      raise exception 'Return quantity for "%" must be more than 0',
        coalesce(it->>'name', 'item');
    end if;
    -- Match original lines by productId, or by name for service lines.
    v_key := coalesce(nullif(btrim(coalesce(it->>'productId', '')), ''),
                      'name:' || lower(btrim(coalesce(it->>'name', ''))));

    -- What was billed for this key, and its taxable/tax value. If the same
    -- product was billed on several lines at different prices, the refund
    -- uses the quantity-weighted average unit value.
    select coalesce(sum((o->>'qty')::numeric), 0),
           coalesce(sum((o->>'qty')::numeric
             * (case when jsonb_typeof(o->'price') = 'number' then (o->>'price')::numeric else 0 end)
             * (1 - (case when jsonb_typeof(o->'disc') = 'number' then (o->>'disc')::numeric else 0 end) / 100)), 0),
           coalesce(sum((o->>'qty')::numeric
             * (case when jsonb_typeof(o->'price') = 'number' then (o->>'price')::numeric else 0 end)
             * (1 - (case when jsonb_typeof(o->'disc') = 'number' then (o->>'disc')::numeric else 0 end) / 100)
             * (case when coalesce(v_inv.no_tax, false) then 0
                     when jsonb_typeof(o->'gst') = 'number' then (o->>'gst')::numeric
                     else 0 end) / 100), 0)
      into v_orig_qty, v_orig_taxable, v_orig_tax
      from jsonb_array_elements(coalesce(v_inv.items, '[]'::jsonb)) o
     where jsonb_typeof(o->'qty') = 'number'
       and coalesce(nullif(btrim(coalesce(o->>'productId', '')), ''),
                    'name:' || lower(btrim(coalesce(o->>'name', '')))) = v_key;

    if v_orig_qty <= 0 then
      raise exception 'Item "%" is not on invoice %',
        coalesce(it->>'name', v_key), v_inv.no;
    end if;

    select coalesce(sum((c->>'qty')::numeric), 0) into v_returned_qty
      from public.credit_notes cn,
           jsonb_array_elements(coalesce(cn.items, '[]'::jsonb)) c
     where cn.invoice_id = v_inv.id and cn.shop_id = v_shop
       and jsonb_typeof(c->'qty') = 'number'
       and coalesce(nullif(btrim(coalesce(c->>'productId', '')), ''),
                    'name:' || lower(btrim(coalesce(c->>'name', '')))) = v_key;

    select coalesce(sum((c->>'qty')::numeric), 0) into v_requested_qty
      from jsonb_array_elements(v_items_out) c
     where coalesce(nullif(btrim(coalesce(c->>'productId', '')), ''),
                    'name:' || lower(btrim(coalesce(c->>'name', '')))) = v_key;

    if v_returned_qty + v_requested_qty + v_qty > v_orig_qty + 0.000001 then
      raise exception 'Cannot return % of "%": only % of % billed can still be returned',
        v_qty, coalesce(it->>'name', v_key),
        greatest(v_orig_qty - v_returned_qty - v_requested_qty, 0), v_orig_qty;
    end if;

    -- Representative original line for display fields (name/hsn/price/gst/disc).
    select o into orig
      from jsonb_array_elements(coalesce(v_inv.items, '[]'::jsonb)) o
     where coalesce(nullif(btrim(coalesce(o->>'productId', '')), ''),
                    'name:' || lower(btrim(coalesce(o->>'name', '')))) = v_key
     limit 1;

    v_line_taxable := v_orig_taxable / v_orig_qty * v_qty;
    v_line_tax     := v_orig_tax / v_orig_qty * v_qty;
    v_total := v_total + v_line_taxable + v_line_tax;

    v_items_out := v_items_out || jsonb_build_array(jsonb_build_object(
      'productId', coalesce(nullif(btrim(coalesce(it->>'productId', '')), ''), ''),
      'name',      coalesce(orig->>'name', it->>'name', ''),
      'hsn',       coalesce(orig->>'hsn', ''),
      'price',     case when jsonb_typeof(orig->'price') = 'number' then (orig->>'price')::numeric else 0 end,
      'gst',       case when coalesce(v_inv.no_tax, false) then 0
                        when jsonb_typeof(orig->'gst') = 'number' then (orig->>'gst')::numeric
                        else 0 end,
      'disc',      case when jsonb_typeof(orig->'disc') = 'number' then (orig->>'disc')::numeric else 0 end,
      'qty',       v_qty,
      'taxable',   round(v_line_taxable, 2),
      'gstAmt',    round(v_line_tax, 2),
      'amount',    round(v_line_taxable + v_line_tax, 2)
    ));
  end loop;

  -- Number from the shop counter, under the shop row lock, always advancing.
  select invoice_prefix, next_credit_note_no into v_prefix, v_no
    from public.shops where id = v_shop for update;
  if not found then raise exception 'Shop not found'; end if;
  update public.shops
     set next_credit_note_no = next_credit_note_no + 1
   where id = v_shop;

  -- Restore stock for returned inventory lines (a since-deleted product is
  -- simply skipped; the refund record still stands).
  for it in select * from jsonb_array_elements(v_items_out) loop
    if coalesce(it->>'productId', '') <> ''
       and (it->>'productId') ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
      update public.products
         set stock = stock + (it->>'qty')::numeric
       where id = (it->>'productId')::uuid and shop_id = v_shop;
    end if;
  end loop;

  insert into public.credit_notes (
    shop_id, invoice_id, no, date, items, total, reason, note
  ) values (
    v_shop, p_invoice_id,
    coalesce(v_prefix, 'INV-') || 'CN-' || lpad(v_no::text, 4, '0'),
    coalesce(p_date, current_date), v_items_out, round(v_total, 2),
    coalesce(p_reason, ''), coalesce(p_note, '')
  ) returning * into v_cn;

  return v_cn;
end $$;
revoke all on function public.create_credit_note(uuid,date,jsonb,numeric,text,text) from public, anon;
grant execute on function public.create_credit_note(uuid,date,jsonb,numeric,text,text) to authenticated;

-- ---------- stock_in: purchase + stock + latest cost, atomically ----------
-- Returns the inserted purchases row. Cost is only overwritten when > 0,
-- so a free/replacement stock-in does not wipe the known cost.
create or replace function public.stock_in(
  p_product_id uuid, p_date date, p_qty numeric,
  p_cost numeric, p_supplier text, p_note text
) returns public.purchases
language plpgsql security definer set search_path = public as $$
declare
  v_shop uuid := public.auth_shop_id();
  v_prod public.products;
  v_pur  public.purchases;
begin
  if v_shop is null then raise exception 'No shop for current user'; end if;
  if p_qty is null or p_qty <= 0 then
    raise exception 'Stock-in quantity must be more than 0';
  end if;
  if p_cost is null or p_cost < 0 then
    raise exception 'Stock-in cost cannot be negative';
  end if;

  select * into v_prod from public.products
   where id = p_product_id and shop_id = v_shop for update;
  if not found then raise exception 'Product not found in your shop'; end if;

  insert into public.purchases (
    shop_id, date, product_id, product_name, qty, cost, supplier, note
  ) values (
    v_shop, coalesce(p_date, current_date), v_prod.id, v_prod.name,
    p_qty, p_cost, coalesce(p_supplier, ''), coalesce(p_note, '')
  ) returning * into v_pur;

  update public.products
     set stock = stock + p_qty,
         cost  = case when p_cost > 0 then p_cost else cost end
   where id = v_prod.id and shop_id = v_shop;

  return v_pur;
end $$;
revoke all on function public.stock_in(uuid,date,numeric,numeric,text,text) from public, anon;
grant execute on function public.stock_in(uuid,date,numeric,numeric,text,text) to authenticated;

-- ---------- stock_adjust: adjustment record + stock, atomically ----------
-- Returns the inserted stock_adjustments row. Stock can never go negative.
create or replace function public.stock_adjust(
  p_product_id uuid, p_date date, p_qty_change numeric,
  p_reason text, p_note text
) returns public.stock_adjustments
language plpgsql security definer set search_path = public as $$
declare
  v_shop uuid := public.auth_shop_id();
  v_prod public.products;
  v_adj  public.stock_adjustments;
begin
  if v_shop is null then raise exception 'No shop for current user'; end if;
  if p_qty_change is null or p_qty_change = 0 then
    raise exception 'Quantity change cannot be zero';
  end if;

  select * into v_prod from public.products
   where id = p_product_id and shop_id = v_shop for update;
  if not found then raise exception 'Product not found in your shop'; end if;
  if v_prod.stock + p_qty_change < 0 then
    raise exception 'Adjustment would make stock of "%" negative (% in stock)',
      v_prod.name, v_prod.stock;
  end if;

  insert into public.stock_adjustments (
    shop_id, date, product_id, product_name, qty_change, reason, note
  ) values (
    v_shop, coalesce(p_date, current_date), v_prod.id, v_prod.name,
    p_qty_change, coalesce(nullif(btrim(p_reason), ''), 'other'),
    coalesce(p_note, '')
  ) returning * into v_adj;

  update public.products set stock = stock + p_qty_change
   where id = v_prod.id and shop_id = v_shop;

  return v_adj;
end $$;
revoke all on function public.stock_adjust(uuid,date,numeric,text,text) from public, anon;
grant execute on function public.stock_adjust(uuid,date,numeric,text,text) to authenticated;

-- ---------- delete_invoice: restore stock, then delete ----------
-- Returns true. Credit notes on the invoice are deleted with it (the app's
-- confirm dialog must say so). The invoice number is NOT reused, so the
-- numbering sequence keeps a gap where the deleted bill was.
create or replace function public.delete_invoice(p_id uuid)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_shop uuid := public.auth_shop_id();
  v_inv  public.invoices;
  it     jsonb;
  v_pid  text;
begin
  if v_shop is null then raise exception 'No shop for current user'; end if;

  select * into v_inv from public.invoices
   where id = p_id and shop_id = v_shop for update;
  if not found then raise exception 'Invoice not found'; end if;

  for it in select * from jsonb_array_elements(coalesce(v_inv.items, '[]'::jsonb)) loop
    v_pid := nullif(btrim(coalesce(it->>'productId', '')), '');
    if v_pid is not null
       and v_pid ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
       and jsonb_typeof(it->'qty') = 'number' then
      update public.products
         set stock = stock + (it->>'qty')::numeric
       where id = v_pid::uuid and shop_id = v_shop;
    end if;
  end loop;

  delete from public.credit_notes where invoice_id = p_id and shop_id = v_shop;
  delete from public.invoices     where id = p_id and shop_id = v_shop;

  return true;
end $$;
revoke all on function public.delete_invoice(uuid) from public, anon;
grant execute on function public.delete_invoice(uuid) to authenticated;

-- ---------- public_invoice: shareable customer link, no login ----------
-- Whitelist only. Deliberately NOT returned: shop_id, customer_id, customer
-- phone/GSTIN/address, paid and the payments list. The customer sees the
-- bill, the credit-note total and the amount still due
-- (due = total - paid - credit notes, never below 0).
create or replace function public.public_invoice(p_id uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'invoice', jsonb_build_object(
      'id',             i.id,
      'no',             i.no,
      'date',           i.date,
      'customer_name',  i.customer_name,
      'customer_state', i.customer_state,
      'items',          i.items,
      'inter_state',    coalesce(i.inter_state, false),
      'no_tax',         coalesce(i.no_tax, false),
      'taxable',        i.taxable,
      'cgst',           i.cgst,
      'sgst',           i.sgst,
      'igst',           i.igst,
      'round',          i.round,
      'total',          i.total,
      'pay_mode',       i.pay_mode,
      'credit_total',   round(coalesce(cn.credit_total, 0), 2),
      'due',            greatest(
                          round(coalesce(i.total, 0) - coalesce(i.paid, 0)
                                - coalesce(cn.credit_total, 0), 2), 0)
    ),
    'shop', jsonb_build_object(
      'name',          s.name,
      'address',       s.address,
      'pin',           s.pin,
      'gstin',         s.gstin,
      'state',         s.state,
      'phone',         s.phone,
      'logo_url',      s.logo_url,
      'upi_qr_url',    s.upi_qr_url,
      'upi_id',        s.upi_id,
      'terms',         coalesce(s.terms, ''),
      'signature_url', s.signature_url
    )
  )
  from public.invoices i
  join public.shops s on s.id = i.shop_id
  left join lateral (
    select sum(total) as credit_total
      from public.credit_notes
     where invoice_id = i.id
  ) cn on true
  where i.id = p_id
$$;
revoke all on function public.public_invoice(uuid) from public;
grant execute on function public.public_invoice(uuid) to anon, authenticated;

-- ============================================================
--  5. ROW LEVEL SECURITY — every shop sees only its own rows
-- ============================================================
alter table public.shops             enable row level security;
alter table public.profiles          enable row level security;
alter table public.products          enable row level security;
alter table public.customers         enable row level security;
alter table public.invoices          enable row level security;
alter table public.purchases         enable row level security;
alter table public.credit_notes      enable row level security;
alter table public.cash_register     enable row level security;
alter table public.stock_adjustments enable row level security;
alter table public.expenses          enable row level security;

-- shops: a user sees / edits only their own shop
drop policy if exists shops_rw on public.shops;
create policy shops_rw on public.shops
  for all using (id = public.auth_shop_id())
  with check (id = public.auth_shop_id());

-- profiles: SELECT own row only. No client insert/update/delete at all —
-- the signup trigger (security definer) creates the row, and nobody can
-- repoint their profile at another shop. This is the P0 takeover fix.
drop policy if exists profiles_rw on public.profiles;
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated using (id = auth.uid());
revoke insert, update, delete on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;

-- generic per-shop tables
drop policy if exists products_rw on public.products;
create policy products_rw on public.products
  for all using (shop_id = public.auth_shop_id())
  with check (shop_id = public.auth_shop_id());

drop policy if exists customers_rw on public.customers;
create policy customers_rw on public.customers
  for all using (shop_id = public.auth_shop_id())
  with check (shop_id = public.auth_shop_id());

drop policy if exists invoices_rw on public.invoices;
create policy invoices_rw on public.invoices
  for all using (shop_id = public.auth_shop_id())
  with check (shop_id = public.auth_shop_id());

drop policy if exists purchases_rw on public.purchases;
create policy purchases_rw on public.purchases
  for all using (shop_id = public.auth_shop_id())
  with check (shop_id = public.auth_shop_id());

drop policy if exists credit_notes_rw on public.credit_notes;
create policy credit_notes_rw on public.credit_notes
  for all using (shop_id = public.auth_shop_id())
  with check (shop_id = public.auth_shop_id());

drop policy if exists cash_register_rw on public.cash_register;
create policy cash_register_rw on public.cash_register
  for all using (shop_id = public.auth_shop_id())
  with check (shop_id = public.auth_shop_id());

drop policy if exists stock_adjustments_rw on public.stock_adjustments;
create policy stock_adjustments_rw on public.stock_adjustments
  for all using (shop_id = public.auth_shop_id())
  with check (shop_id = public.auth_shop_id());

drop policy if exists expenses_rw on public.expenses;
create policy expenses_rw on public.expenses
  for all using (shop_id = public.auth_shop_id())
  with check (shop_id = public.auth_shop_id());

-- ============================================================
--  6. STORAGE: shop-assets bucket (logo / UPI QR / signature)
--  Public read (the images appear on printed/shared invoices), but a shop
--  can only write inside its own folder: "<shop_id>/logo-....png".
-- ============================================================
insert into storage.buckets (id, name, public)
values ('shop-assets', 'shop-assets', true)
on conflict (id) do nothing;

-- 2 MB limit, images only. Guarded: if the SQL-editor role cannot update
-- storage.buckets on this project, the migration still succeeds and a
-- NOTICE tells you to set the same limits in Storage > shop-assets >
-- Settings (file size limit 2 MB; allowed MIME types image/png,
-- image/jpeg, image/webp).
do $$
begin
  update storage.buckets
     set public = true,
         file_size_limit = 2097152,
         allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp']
   where id = 'shop-assets';
exception when others then
  raise notice 'Could not set shop-assets size/MIME limits (%). Set them in Storage > shop-assets > Settings: 2 MB, image/png, image/jpeg, image/webp.', sqlerrm;
end $$;

drop policy if exists shop_assets_read on storage.objects;
create policy shop_assets_read on storage.objects
  for select using (bucket_id = 'shop-assets');

drop policy if exists shop_assets_write on storage.objects;
create policy shop_assets_write on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'shop-assets'
    and (storage.foldername(name))[1] = public.auth_shop_id()::text
  );

drop policy if exists shop_assets_update on storage.objects;
create policy shop_assets_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'shop-assets'
    and (storage.foldername(name))[1] = public.auth_shop_id()::text
  )
  with check (
    bucket_id = 'shop-assets'
    and (storage.foldername(name))[1] = public.auth_shop_id()::text
  );

drop policy if exists shop_assets_delete on storage.objects;
create policy shop_assets_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'shop-assets'
    and (storage.foldername(name))[1] = public.auth_shop_id()::text
  );

-- ============================================================
--  7. CHECK CONSTRAINTS + UNIQUE NUMBER INDEXES (existing databases)
--  Each constraint is added NOT VALID (if missing) and then validated
--  inside an exception handler. If old rows break a rule (negative stock,
--  GST 999, an overpaid bill, duplicate numbers from the old credit-note
--  bug...), the migration still succeeds: you get a NOTICE naming the
--  constraint/index, the rule is enforced for all new and updated rows,
--  and re-running this file after fixing/deleting those rows completes
--  the validation / creates the unique index. Watch the SQL editor's
--  "Messages" output for these NOTICEs.
-- ============================================================

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'shops_next_invoice_no_positive' and conrelid = 'public.shops'::regclass
  ) then
    alter table public.shops
      add constraint shops_next_invoice_no_positive check (next_invoice_no > 0) not valid;
  end if;
  begin
    alter table public.shops validate constraint shops_next_invoice_no_positive;
  exception when others then
    raise notice 'Constraint shops_next_invoice_no_positive on shops is NOT VALID yet (existing rows break it: %). Fix those rows, then re-run this file.', sqlerrm;
  end;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'shops_next_credit_note_no_positive' and conrelid = 'public.shops'::regclass
  ) then
    alter table public.shops
      add constraint shops_next_credit_note_no_positive check (next_credit_note_no > 0) not valid;
  end if;
  begin
    alter table public.shops validate constraint shops_next_credit_note_no_positive;
  exception when others then
    raise notice 'Constraint shops_next_credit_note_no_positive on shops is NOT VALID yet (existing rows break it: %). Fix those rows, then re-run this file.', sqlerrm;
  end;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'products_price_nonneg' and conrelid = 'public.products'::regclass
  ) then
    alter table public.products
      add constraint products_price_nonneg check (price >= 0) not valid;
  end if;
  begin
    alter table public.products validate constraint products_price_nonneg;
  exception when others then
    raise notice 'Constraint products_price_nonneg on products is NOT VALID yet (existing rows break it: %). Fix those rows, then re-run this file.', sqlerrm;
  end;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'products_gst_slab' and conrelid = 'public.products'::regclass
  ) then
    alter table public.products
      add constraint products_gst_slab check (gst in (0, 5, 12, 18, 28)) not valid;
  end if;
  begin
    alter table public.products validate constraint products_gst_slab;
  exception when others then
    raise notice 'Constraint products_gst_slab on products is NOT VALID yet (existing rows break it: %). Fix those rows, then re-run this file.', sqlerrm;
  end;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'products_stock_nonneg' and conrelid = 'public.products'::regclass
  ) then
    alter table public.products
      add constraint products_stock_nonneg check (stock >= 0) not valid;
  end if;
  begin
    alter table public.products validate constraint products_stock_nonneg;
  exception when others then
    raise notice 'Constraint products_stock_nonneg on products is NOT VALID yet (existing rows break it: %). Fix those rows, then re-run this file.', sqlerrm;
  end;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'products_low_nonneg' and conrelid = 'public.products'::regclass
  ) then
    alter table public.products
      add constraint products_low_nonneg check (low >= 0) not valid;
  end if;
  begin
    alter table public.products validate constraint products_low_nonneg;
  exception when others then
    raise notice 'Constraint products_low_nonneg on products is NOT VALID yet (existing rows break it: %). Fix those rows, then re-run this file.', sqlerrm;
  end;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'products_cost_nonneg' and conrelid = 'public.products'::regclass
  ) then
    alter table public.products
      add constraint products_cost_nonneg check (cost >= 0) not valid;
  end if;
  begin
    alter table public.products validate constraint products_cost_nonneg;
  exception when others then
    raise notice 'Constraint products_cost_nonneg on products is NOT VALID yet (existing rows break it: %). Fix those rows, then re-run this file.', sqlerrm;
  end;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'customers_gstin_format' and conrelid = 'public.customers'::regclass
  ) then
    alter table public.customers
      add constraint customers_gstin_format check (gstin is null or gstin = '' or gstin ~ '^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$') not valid;
  end if;
  begin
    alter table public.customers validate constraint customers_gstin_format;
  exception when others then
    raise notice 'Constraint customers_gstin_format on customers is NOT VALID yet (existing rows break it: %). Fix those rows, then re-run this file.', sqlerrm;
  end;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'invoices_amounts_nonneg' and conrelid = 'public.invoices'::regclass
  ) then
    alter table public.invoices
      add constraint invoices_amounts_nonneg check (coalesce(taxable, 0) >= 0 and coalesce(cgst, 0) >= 0 and coalesce(sgst, 0) >= 0 and coalesce(igst, 0) >= 0 and coalesce(total, 0) >= 0 and coalesce(paid, 0) >= 0) not valid;
  end if;
  begin
    alter table public.invoices validate constraint invoices_amounts_nonneg;
  exception when others then
    raise notice 'Constraint invoices_amounts_nonneg on invoices is NOT VALID yet (existing rows break it: %). Fix those rows, then re-run this file.', sqlerrm;
  end;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'invoices_paid_within_total' and conrelid = 'public.invoices'::regclass
  ) then
    alter table public.invoices
      add constraint invoices_paid_within_total check (coalesce(paid, 0) <= coalesce(total, 0) + 0.01) not valid;
  end if;
  begin
    alter table public.invoices validate constraint invoices_paid_within_total;
  exception when others then
    raise notice 'Constraint invoices_paid_within_total on invoices is NOT VALID yet (existing rows break it: %). Fix those rows, then re-run this file.', sqlerrm;
  end;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'invoices_pay_mode_valid' and conrelid = 'public.invoices'::regclass
  ) then
    alter table public.invoices
      add constraint invoices_pay_mode_valid check (pay_mode is null or pay_mode in ('Cash', 'UPI', 'Card', 'Credit')) not valid;
  end if;
  begin
    alter table public.invoices validate constraint invoices_pay_mode_valid;
  exception when others then
    raise notice 'Constraint invoices_pay_mode_valid on invoices is NOT VALID yet (existing rows break it: %). Fix those rows, then re-run this file.', sqlerrm;
  end;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'purchases_qty_positive' and conrelid = 'public.purchases'::regclass
  ) then
    alter table public.purchases
      add constraint purchases_qty_positive check (qty > 0) not valid;
  end if;
  begin
    alter table public.purchases validate constraint purchases_qty_positive;
  exception when others then
    raise notice 'Constraint purchases_qty_positive on purchases is NOT VALID yet (existing rows break it: %). Fix those rows, then re-run this file.', sqlerrm;
  end;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'purchases_cost_nonneg' and conrelid = 'public.purchases'::regclass
  ) then
    alter table public.purchases
      add constraint purchases_cost_nonneg check (cost >= 0) not valid;
  end if;
  begin
    alter table public.purchases validate constraint purchases_cost_nonneg;
  exception when others then
    raise notice 'Constraint purchases_cost_nonneg on purchases is NOT VALID yet (existing rows break it: %). Fix those rows, then re-run this file.', sqlerrm;
  end;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'credit_notes_total_nonneg' and conrelid = 'public.credit_notes'::regclass
  ) then
    alter table public.credit_notes
      add constraint credit_notes_total_nonneg check (total >= 0) not valid;
  end if;
  begin
    alter table public.credit_notes validate constraint credit_notes_total_nonneg;
  exception when others then
    raise notice 'Constraint credit_notes_total_nonneg on credit_notes is NOT VALID yet (existing rows break it: %). Fix those rows, then re-run this file.', sqlerrm;
  end;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'cash_register_amounts_nonneg' and conrelid = 'public.cash_register'::regclass
  ) then
    alter table public.cash_register
      add constraint cash_register_amounts_nonneg check (opening >= 0 and expenses >= 0 and closing >= 0) not valid;
  end if;
  begin
    alter table public.cash_register validate constraint cash_register_amounts_nonneg;
  exception when others then
    raise notice 'Constraint cash_register_amounts_nonneg on cash_register is NOT VALID yet (existing rows break it: %). Fix those rows, then re-run this file.', sqlerrm;
  end;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'stock_adjustments_qty_change_nonzero' and conrelid = 'public.stock_adjustments'::regclass
  ) then
    alter table public.stock_adjustments
      add constraint stock_adjustments_qty_change_nonzero check (qty_change <> 0) not valid;
  end if;
  begin
    alter table public.stock_adjustments validate constraint stock_adjustments_qty_change_nonzero;
  exception when others then
    raise notice 'Constraint stock_adjustments_qty_change_nonzero on stock_adjustments is NOT VALID yet (existing rows break it: %). Fix those rows, then re-run this file.', sqlerrm;
  end;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conname = 'expenses_amount_positive' and conrelid = 'public.expenses'::regclass
  ) then
    alter table public.expenses
      add constraint expenses_amount_positive check (amount > 0) not valid;
  end if;
  begin
    alter table public.expenses validate constraint expenses_amount_positive;
  exception when others then
    raise notice 'Constraint expenses_amount_positive on expenses is NOT VALID yet (existing rows break it: %). Fix those rows, then re-run this file.', sqlerrm;
  end;
end $$;

-- One invoice number / credit-note number per shop, ever. Guarded the same
-- way: pre-existing duplicates (the old credit-note numbering bug created
-- them) produce a NOTICE instead of failing the migration. The RPCs number
-- under the shop row lock, so no NEW duplicates can appear meanwhile.
do $$
begin
  create unique index if not exists invoices_shop_no_uidx
    on public.invoices (shop_id, no);
exception when others then
  raise notice 'Unique index invoices_shop_no_uidx not created (duplicate invoice numbers exist: %). Remove the duplicates, then re-run this file.', sqlerrm;
end $$;

do $$
begin
  create unique index if not exists credit_notes_shop_no_uidx
    on public.credit_notes (shop_id, no);
exception when others then
  raise notice 'Unique index credit_notes_shop_no_uidx not created (duplicate credit-note numbers exist: %). Renumber/remove the duplicates, then re-run this file.', sqlerrm;
end $$;

-- Platform administration and workspace access controls
-- Run in the Supabase SQL Editor. Enrol the owner's verified Auth user ID separately:
-- insert into public.hisab_admins (user_id) values ('YOUR-AUTH-USER-UUID');
begin;

create table if not exists public.hisab_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.hisab_admins enable row level security;
revoke all on public.hisab_admins from public, anon, authenticated;
grant select on public.hisab_admins to authenticated;
drop policy if exists read_own_admin_role on public.hisab_admins;
create policy read_own_admin_role on public.hisab_admins for select to authenticated
  using (user_id = (select auth.uid()));

create table if not exists public.hisab_workspace_notice (
  id integer primary key check (id = 1),
  message text not null default '' check (char_length(message) <= 280),
  revision integer not null default 0
);
insert into public.hisab_workspace_notice(id) values (1) on conflict do nothing;
alter table public.hisab_workspace_notice enable row level security;
revoke all on public.hisab_workspace_notice from public, anon, authenticated;
grant select on public.hisab_workspace_notice to authenticated;
drop policy if exists read_workspace_notice on public.hisab_workspace_notice;
create policy read_workspace_notice on public.hisab_workspace_notice for select to authenticated using (true);

create or replace function public.hisab_admin_summary()
returns table(shops bigint, invoices bigint)
language sql stable security definer set search_path = '' as $$
  select (select count(*) from public.shops), (select count(*) from public.invoices)
  where exists (select 1 from public.hisab_admins where user_id = auth.uid());
$$;

create or replace function public.hisab_set_notice(body text, expected_revision integer)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.hisab_admins where user_id = auth.uid()) then
    raise insufficient_privilege;
  end if;
  update public.hisab_workspace_notice set message = btrim(body), revision = revision + 1
    where id = 1 and revision = expected_revision;
  return found;
end;
$$;
revoke all on function public.hisab_admin_summary(), public.hisab_set_notice(text,integer) from public, anon;
grant execute on function public.hisab_admin_summary(), public.hisab_set_notice(text,integer) to authenticated;
create table if not exists public.hisab_blocked_shops (
  id uuid primary key references public.shops(id) on delete cascade
);
create table if not exists public.hisab_blocked_users (
  id uuid primary key references auth.users(id) on delete cascade
);
alter table public.hisab_blocked_shops enable row level security;
alter table public.hisab_blocked_users enable row level security;
revoke all on public.hisab_blocked_users, public.hisab_blocked_shops from public, anon, authenticated;

create or replace function public.auth_shop_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select p.shop_id from public.profiles p where p.id = auth.uid()
    and not exists(select 1 from public.hisab_blocked_users b where b.id=p.id)
    and not exists(select 1 from public.hisab_blocked_shops b where b.id=p.shop_id);
$$;

create or replace function public.hisab_directory(kind text, term text, page_start integer)
returns table(id uuid, label text, detail text, blocked boolean, protected boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists(select 1 from public.hisab_admins where user_id=auth.uid()) then raise insufficient_privilege; end if;
  if kind='shop' then
    return query select s.id,s.name,s.state,b.id is not null,
      exists(select 1 from public.profiles p join public.hisab_admins a on a.user_id=p.id where p.shop_id=s.id)
      from public.shops s left join public.hisab_blocked_shops b on b.id=s.id
      where strpos(lower(s.name),lower(coalesce(term,'')))>0 order by s.name,s.id limit 26 offset greatest(page_start,0);
  elsif kind='user' then
    return query select u.id,coalesce(u.email::text,u.id::text),coalesce(s.name,'No shop'),b.id is not null,a.user_id is not null
      from auth.users u left join public.profiles p on p.id=u.id left join public.shops s on s.id=p.shop_id
      left join public.hisab_blocked_users b on b.id=u.id left join public.hisab_admins a on a.user_id=u.id
      where strpos(lower(coalesce(u.email::text,'')),lower(coalesce(term,'')))>0
      order by u.email,u.id limit 26 offset greatest(page_start,0);
  else raise exception 'Invalid directory'; end if;
end;
$$;

create or replace function public.hisab_set_block(kind text,target_id uuid,blocked boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists(select 1 from public.hisab_admins where user_id=auth.uid()) then raise insufficient_privilege; end if;
  if blocked is null then raise exception 'Missing status'; end if;
  if kind='shop' then
    if blocked then
      if exists(select 1 from public.profiles p join public.hisab_admins a on a.user_id=p.id where p.shop_id=target_id)
        then raise exception 'Admin shop is protected'; end if;
      insert into public.hisab_blocked_shops values(target_id) on conflict do nothing;
    else delete from public.hisab_blocked_shops where id=target_id; end if;
  elsif kind='user' then
    if blocked then
      if exists(select 1 from public.hisab_admins where user_id=target_id) then raise exception 'Admin is protected'; end if;
      insert into public.hisab_blocked_users values(target_id) on conflict do nothing;
    else delete from public.hisab_blocked_users where id=target_id; end if;
  else raise exception 'Invalid directory'; end if;
end;
$$;
revoke all on function public.hisab_directory(text,text,integer), public.hisab_set_block(text,uuid,boolean) from public,anon;
grant execute on function public.hisab_directory(text,text,integer), public.hisab_set_block(text,uuid,boolean) to authenticated;
commit;

-- Platform management and shop team roles
-- Apply after migration_platform_admin.sql. Existing shops retain unrestricted access.
begin;
alter table public.hisab_admins add column if not exists platform_role text not null default 'owner'
  check(platform_role in ('owner','support'));
create or replace function public.platform_owner() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.hisab_admins where user_id=auth.uid() and platform_role='owner')
$$;
create or replace function public.platform_staff() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.hisab_admins where user_id=auth.uid())
$$;
create table if not exists public.hisab_access_events (
 id bigint generated always as identity primary key, actor uuid not null, actor_email text, target uuid not null,
 kind text not null, action text not null, reason text not null, occurred_at timestamptz not null default now()
);
create index if not exists hisab_events_target on public.hisab_access_events(target,kind,id desc);
create table if not exists public.hisab_plans (
 shop_id uuid primary key references public.shops on delete cascade, plan text not null check(plan in ('trial','standard','pro')),
 valid_until date, grace_days int not null check(grace_days between 0 and 90)
);
create table if not exists public.hisab_campaigns (
 id bigint generated always as identity primary key, message text not null check(char_length(trim(message)) between 1 and 280),
 shop_id uuid references public.shops on delete cascade, plan text check(plan in ('trial','standard','pro')),
 starts_at timestamptz not null, ends_at timestamptz not null, check(ends_at>starts_at),check(shop_id is null or plan is null)
);
create table if not exists public.hisab_team_invites (
 email text primary key, shop_id uuid not null references public.shops on delete cascade,
 role text not null check(role in ('manager','viewer')), expires_at timestamptz not null
);
do $$declare t text; begin foreach t in array array['hisab_access_events','hisab_plans','hisab_campaigns','hisab_team_invites'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from public,anon,authenticated',t);
end loop;end$$;

create or replace function public.workspace_denial() returns text language sql stable security definer set search_path='' as $$
 select case when bu.id is not null then coalesce((select reason from public.hisab_access_events where kind='user' and target=p.id and action='block' order by id desc limit 1),'User access paused.')
 when bs.id is not null then coalesce((select reason from public.hisab_access_events where kind='shop' and target=p.shop_id and action='block' order by id desc limit 1),'Shop access paused.')
 when sub.valid_until+sub.grace_days < (now() at time zone 'Asia/Kolkata')::date then 'The shop plan and grace period have expired.'
 end from public.profiles p left join public.hisab_blocked_users bu on bu.id=p.id
 left join public.hisab_blocked_shops bs on bs.id=p.shop_id left join public.hisab_plans sub on sub.shop_id=p.shop_id where p.id=auth.uid()
$$;
create or replace function public.auth_shop_id() returns uuid language sql stable security definer set search_path='' as $$
 select shop_id from public.profiles where id=auth.uid() and public.workspace_denial() is null
$$;
create or replace function public.workspace_role() returns text language sql stable security definer set search_path='' as $$
 select role from public.profiles where id=auth.uid() and shop_id=public.auth_shop_id()
$$;
-- Protect operational tables even when an invoice or stock RPC runs as its definer.
create or replace function public.guard_workspace_write() returns trigger language plpgsql set search_path='' as $$
declare r text; begin
 if auth.uid() is not null then
 r:=public.workspace_role();
 if coalesce(r,'') not in ('owner','manager') or (tg_table_name='shops' and tg_op='UPDATE' and r='manager' and
 (to_jsonb(new)-'next_invoice_no'-'next_credit_note_no') is distinct from (to_jsonb(old)-'next_invoice_no'-'next_credit_note_no')) or
 (tg_table_name='shops' and tg_op='DELETE' and r<>'owner') then raise exception 'Your shop role does not allow this change' using errcode='42501'; end if;
 end if;
 if tg_op='DELETE' then return old;end if;return new;
end$$;
do $$declare t text;begin foreach t in array array['products','customers','invoices','purchases','credit_notes','cash_register','stock_adjustments','expenses','shops'] loop
 execute format('drop trigger if exists hisab_role_guard on public.%I',t);
 execute format('create trigger hisab_role_guard before %s on public.%I for each row execute function public.guard_workspace_write()',case when t='shops' then 'update or delete' else 'insert or update or delete' end,t);
end loop;end$$;
-- Shop metadata, numbering and assets are owner-controlled; RPCs increment counters as definer.
drop policy if exists hisab_shop_update_owner on public.shops;
create policy hisab_shop_update_owner on public.shops as restrictive for update to authenticated using(public.workspace_role()='owner') with check(public.workspace_role()='owner');
do $$begin if to_regclass('storage.objects') is not null then
 execute 'drop policy if exists hisab_asset_insert_owner on storage.objects';
 execute 'create policy hisab_asset_insert_owner on storage.objects as restrictive for insert to authenticated with check(bucket_id<>''shop-assets'' or public.workspace_role()=''owner'')';
 execute 'drop policy if exists hisab_asset_update_owner on storage.objects';
 execute 'create policy hisab_asset_update_owner on storage.objects as restrictive for update to authenticated using(bucket_id<>''shop-assets'' or public.workspace_role()=''owner'') with check(bucket_id<>''shop-assets'' or public.workspace_role()=''owner'')';
 execute 'drop policy if exists hisab_asset_delete_owner on storage.objects';
 execute 'create policy hisab_asset_delete_owner on storage.objects as restrictive for delete to authenticated using(bucket_id<>''shop-assets'' or public.workspace_role()=''owner'')';
end if;end$$;

create or replace function public.manage_access(kind text,target_id uuid,blocked boolean,reason text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.platform_owner() then raise insufficient_privilege;end if;
 if reason is null or char_length(trim(reason)) not between 1 and 300 then raise exception 'Enter a reason (1–300 characters)';end if;
 perform public.hisab_set_block(kind,target_id,blocked);
 insert into public.hisab_access_events(actor,actor_email,target,kind,action,reason)
 select auth.uid(),u.email,target_id,kind,case when blocked then 'block' else 'activate' end,trim(reason) from auth.users u where u.id=auth.uid();
end$$;
revoke execute on function public.hisab_set_block(text,uuid,boolean) from authenticated;
create or replace function public.guard_admin_notice() returns trigger language plpgsql set search_path='' as $$
begin if auth.uid() is not null and not public.platform_owner() then raise insufficient_privilege;end if;return new;end$$;
drop trigger if exists owner_notice on public.hisab_workspace_notice;
create trigger owner_notice before update on public.hisab_workspace_notice for each row execute function public.guard_admin_notice();

create or replace function public.assign_platform_support(account_email text,enabled boolean) returns void language plpgsql security definer set search_path='' as $$
declare target uuid;begin
 if not public.platform_owner() then raise insufficient_privilege;end if;
 select id into strict target from auth.users where lower(email)=lower(trim(account_email)) and email_confirmed_at is not null;
 if exists(select 1 from public.hisab_admins where user_id=target and platform_role='owner') then raise exception 'Owner is protected';end if;
 if enabled then insert into public.hisab_admins values(target,'support') on conflict do nothing;
 else delete from public.hisab_admins where user_id=target and platform_role='support';end if;
end$$;
create or replace function public.set_shop_plan(target uuid,tier text,through_date date,grace integer) returns void language plpgsql security definer set search_path='' as $$
begin if not public.platform_owner() then raise insufficient_privilege;end if;
 if tier='trial' and through_date is null then raise exception 'A trial needs an end date';end if;
 insert into public.hisab_plans values(target,tier,through_date,grace) on conflict(shop_id) do update set plan=excluded.plan,valid_until=excluded.valid_until,grace_days=excluded.grace_days;
end$$;
create or replace function public.schedule_notice(body text,target uuid,tier text,start_time timestamptz,end_time timestamptz) returns void language plpgsql security definer set search_path='' as $$
begin if not public.platform_owner() then raise insufficient_privilege;end if;
 insert into public.hisab_campaigns(message,shop_id,plan,starts_at,ends_at) values(trim(body),target,tier,start_time,end_time);
end$$;
create or replace function public.cancel_notice(target bigint) returns void language plpgsql security definer set search_path='' as $$
begin if not public.platform_owner() then raise insufficient_privilege;end if;delete from public.hisab_campaigns where id=target;end$$;
create or replace function public.my_notices() returns setof text language sql stable security definer set search_path='' as $$
 select c.message from public.hisab_campaigns c where public.auth_shop_id() is not null and now()>=c.starts_at and now()<c.ends_at
 and (c.shop_id is null or c.shop_id=public.auth_shop_id()) and (c.plan is null or exists(select 1 from public.hisab_plans p where p.shop_id=public.auth_shop_id() and p.plan=c.plan)) order by c.id desc
$$;
create or replace function public.shop_team(target uuid) returns table(member_id uuid,email text,role text,last_sign_in timestamptz)
language sql stable security definer set search_path='' as $$
 select p.id,u.email::text,p.role,u.last_sign_in_at from public.profiles p join auth.users u on u.id=p.id where p.shop_id=target
 and (public.platform_staff() or (target=public.auth_shop_id() and public.workspace_role()='owner')) order by u.email
$$;
create or replace function public.team_role(target uuid,new_role text) returns void language plpgsql security definer set search_path='' as $$
begin if public.workspace_role() is distinct from 'owner' or new_role not in ('manager','viewer') or new_role is null then raise insufficient_privilege;end if;
 update public.profiles set role=new_role where id=target and shop_id=public.auth_shop_id() and role<>'owner';
 if not found then raise exception 'Member unavailable or protected';end if;
end$$;
create or replace function public.invite_shop_member(account_email text,new_role text) returns void language plpgsql security definer set search_path='' as $$
begin if public.workspace_role() is distinct from 'owner' then raise insufficient_privilege;end if;
 if account_email is null or trim(account_email) !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'Enter an email address';end if;
 if exists(select 1 from auth.users where lower(email)=lower(trim(account_email))) then raise exception 'Use an email that has not registered a Hisab account';end if;
 insert into public.hisab_team_invites values(lower(trim(account_email)),public.auth_shop_id(),new_role,now()+interval '7 days')
 on conflict(email) do update set role=excluded.role,shop_id=excluded.shop_id,expires_at=excluded.expires_at
 where hisab_team_invites.shop_id=excluded.shop_id or hisab_team_invites.expires_at<now();
 if not found then raise exception 'An invitation is already pending';end if;
end$$;
-- Do not expose an invited shop until the recipient proves ownership of their email.
create or replace function public.accept_shop_invite() returns boolean language plpgsql security definer set search_path='' as $$
declare i public.hisab_team_invites;u auth.users; p public.profiles;begin
 select * into u from auth.users where id=auth.uid() and email_confirmed_at is not null;
 if not found then return false;end if;
 select * into i from public.hisab_team_invites where email=lower(u.email) and expires_at>now() for update;
 if not found or u.created_at < i.expires_at-interval '7 days' then return false;end if;
 select * into strict p from public.profiles where id=u.id for update;
 if p.role<>'owner' or exists(select 1 from public.customers where shop_id=p.shop_id) or exists(select 1 from public.expenses where shop_id=p.shop_id) or exists(select 1 from public.cash_register where shop_id=p.shop_id) or exists(select 1 from public.purchases where shop_id=p.shop_id) or exists(select 1 from public.invoices where shop_id=p.shop_id) or exists(select 1 from public.products where shop_id=p.shop_id) or exists(select 1 from public.profiles where shop_id=p.shop_id and id<>p.id) then raise exception 'Existing workspace needs manual review';end if;
 if public.auth_shop_id() is null then raise insufficient_privilege;end if;
 update public.profiles set shop_id=i.shop_id,role=i.role where id=u.id;
 delete from public.hisab_team_invites where email=i.email;return true;
end$$;
grant select on public.hisab_access_events,public.hisab_plans,public.hisab_campaigns,public.hisab_team_invites to authenticated;
drop policy if exists staff_read_events on public.hisab_access_events;
create policy staff_read_events on public.hisab_access_events for select to authenticated using(public.platform_staff());
drop policy if exists staff_read_plans on public.hisab_plans;
create policy staff_read_plans on public.hisab_plans for select to authenticated using(public.platform_staff());
drop policy if exists staff_read_campaigns on public.hisab_campaigns;
create policy staff_read_campaigns on public.hisab_campaigns for select to authenticated using(public.platform_staff());
drop policy if exists owner_read_invites on public.hisab_team_invites;
create policy owner_read_invites on public.hisab_team_invites for select to authenticated using(shop_id=public.auth_shop_id() and public.workspace_role()='owner');
create or replace function public.cancel_shop_invite(account_email text) returns void language plpgsql security definer set search_path='' as $$
begin if public.workspace_role() is distinct from 'owner' then raise insufficient_privilege;end if;
 delete from public.hisab_team_invites where shop_id=public.auth_shop_id() and email=account_email;end$$;
create or replace function public.platform_staff_directory() returns table(email text,role text)
language sql stable security definer set search_path='' as $$
 select u.email::text,a.platform_role from public.hisab_admins a join auth.users u on u.id=a.user_id
 where public.platform_owner() order by u.email
$$;
create or replace function public.shop_overview(target uuid) returns table(name text,created_at timestamptz,blocked boolean,last_invoice timestamptz)
language sql stable security definer set search_path='' as $$
 select s.name,s.created_at,b.id is not null,(select max(i.created_at) from public.invoices i where i.shop_id=s.id)
 from public.shops s left join public.hisab_blocked_shops b on b.id=s.id where s.id=target and public.platform_staff()
$$;
do $$declare fn regprocedure;begin for fn in select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace and proname in
 ('platform_owner','platform_staff','workspace_denial','workspace_role','manage_access','assign_platform_support','set_shop_plan','schedule_notice','cancel_notice','my_notices','shop_team','team_role','invite_shop_member','accept_shop_invite','cancel_shop_invite','shop_overview','platform_staff_directory')
 loop execute format('revoke all on function %s from public,anon',fn);execute format('grant execute on function %s to authenticated',fn);end loop;end$$;
grant execute on function public.workspace_denial() to anon;
commit;

-- Run after migration_roles_and_plans.sql. Custom roles are scoped to one shop.
begin;
create table if not exists public.hisab_custom_roles (
 id uuid primary key default gen_random_uuid(),
 shop_id uuid not null references public.shops on delete cascade,
 name text not null check(char_length(btrim(name)) between 1 and 60),
 permissions text[] not null default '{}' check(permissions <@ array['trade','expenses','register']::text[] and array_position(permissions,null) is null),
 revision integer not null default 0
);
create unique index if not exists hisab_role_name on public.hisab_custom_roles(shop_id,lower(btrim(name)));
alter table public.hisab_custom_roles enable row level security;
revoke all on public.hisab_custom_roles from public,anon,authenticated;
grant select on public.hisab_custom_roles to authenticated;
drop policy if exists read_role_templates on public.hisab_custom_roles;
create policy read_role_templates on public.hisab_custom_roles for select to authenticated using(public.platform_staff() or shop_id=public.auth_shop_id());

create or replace function public.configure_shop_role(target_shop uuid,role_id uuid,title text,abilities text[],expected integer)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.platform_owner() then raise insufficient_privilege; end if;
 if lower(trim(title)) in ('owner','manager','viewer') then raise exception 'Choose a name distinct from the built-in roles'; end if;
 if role_id is null then
  insert into public.hisab_custom_roles(shop_id,name,permissions) values(target_shop,trim(title),abilities);
 else
  update public.hisab_custom_roles set name=trim(title),permissions=abilities,revision=revision+1 where shop_id=target_shop and id=role_id and revision=expected;
  if not found then raise exception 'Role changed or no longer available. Refresh and try again.';end if;
 end if;
exception when unique_violation then raise exception 'This shop already has a role with that name';
end$$;

create or replace function public.assignable_shop_role(shop uuid,role_key text)
returns boolean language sql stable security definer set search_path='' as $$
 select role_key in ('manager','viewer') or exists(select 1 from public.hisab_custom_roles where shop_id=shop and 'custom:'||id::text=role_key)
$$;
create or replace function public.team_role(target uuid,new_role text) returns void language plpgsql security definer set search_path='' as $$
declare dest uuid;begin
 select shop_id into strict dest from public.profiles where id=target;
 if not public.platform_owner() and (public.workspace_role() is distinct from 'owner' or public.auth_shop_id() is distinct from dest) then raise insufficient_privilege;end if;
 if public.assignable_shop_role(dest,new_role) is not true then raise exception 'Choose a role belonging to this shop';end if;
 update public.profiles set role=new_role where id=target and shop_id=dest and role<>'owner';
 if not found then raise exception 'Owner role is protected';end if;
end$$;
alter table public.hisab_team_invites drop constraint if exists hisab_team_invites_role_check;
create or replace function public.check_invited_shop_role() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if public.assignable_shop_role(new.shop_id,new.role) is not true then raise exception 'Choose a role belonging to this shop';end if;
 return new;
end$$;
drop trigger if exists validate_invited_role on public.hisab_team_invites;
create trigger validate_invited_role before insert or update on public.hisab_team_invites for each row execute function public.check_invited_shop_role();

create or replace function public.guard_workspace_write() returns trigger language plpgsql set search_path='' as $$
declare r text; ability text; granted boolean;begin
 if auth.uid() is not null then
 r:=public.workspace_role();
 ability:=case tg_table_name when 'expenses' then 'expenses' when 'cash_register' then 'register' else 'trade' end;
 granted:=r in ('owner','manager') or exists(select 1 from public.hisab_custom_roles where shop_id=public.auth_shop_id() and 'custom:'||id::text=r and ability=any(permissions));
 if granted is not true or (tg_table_name='shops' and r<>'owner' and (tg_op='DELETE' or
 (to_jsonb(new)-'next_invoice_no'-'next_credit_note_no') is distinct from (to_jsonb(old)-'next_invoice_no'-'next_credit_note_no'))) then
 raise exception 'Your shop role does not allow this change' using errcode='42501';end if;
 end if;
 if tg_op='DELETE' then return old;end if;return new;
end$$;
revoke all on function public.configure_shop_role(uuid,uuid,text,text[],integer),public.assignable_shop_role(uuid,text) from public,anon,authenticated;
grant execute on function public.configure_shop_role(uuid,uuid,text,text[],integer) to authenticated;
commit;
