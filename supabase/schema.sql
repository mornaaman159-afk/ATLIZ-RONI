-- Atliz Roni Shared Real-Time Schema (Website + KDS /likut + Digital Invoices)
-- Run this once in Supabase SQL Editor

create table if not exists public.store_settings (
  id int primary key default 1,
  is_online boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.store_settings (id, is_online) values (1, true) on conflict do nothing;

create table if not exists public.products (
  id text primary key,
  name text not null,
  category text not null,
  price_per_kg numeric(10,2) not null,
  in_stock boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text unique not null,
  customer_name text not null,
  customer_phone text not null,
  customer_email text,
  delivery_type text not null check (delivery_type in ('delivery', 'pickup')),
  delivery_window text not null default 'חלוקה 14:00–17:00',
  address text not null,
  notes text,
  status text not null default 'new' check (status in ('new', 'picking', 'ready', 'delivery', 'completed', 'cancelled')),
  payment_provider text not null default 'grow', -- 'grow' | 'cardcom' | 'payplus'
  payment_method text,
  j5_auth_code text,
  j5_max_amount numeric(10,2) not null,
  delivery_fee numeric(10,2) not null default 0,
  discount_amount numeric(10,2) not null default 0,
  final_charged_amount numeric(10,2),
  three_ds_verified boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id text,
  name text not null,
  unit text not null default 'kg', -- 'kg' | 'unit'
  cut_badge text not null default '', -- Steaks strictly: "סטייק 1 • 300 ג׳" / "2 סטייקים • 500 ג׳"
  price_per_kg numeric(10,2) not null,
  ordered_kg numeric(8,3) not null,
  actual_kg numeric(8,3) not null,
  weighed boolean not null default false,
  out_of_stock boolean not null default false
);

create sequence if not exists public.invoice_number_seq start with 10001;

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  invoice_number bigint unique not null default nextval('public.invoice_number_seq'),
  order_id uuid references public.orders(id) on delete set null,
  order_number text not null,
  customer_name text not null,
  customer_phone text not null,
  customer_email text,
  vat_rate numeric(4,2) not null default 0.18,
  net_amount numeric(10,2) not null,
  vat_amount numeric(10,2) not null,
  total_amount numeric(10,2) not null,
  j5_capture_ref text,
  provider text not null default 'morning', -- 'morning' | 'grow' | 'cardcom' | 'payplus' | 'demo'
  pdf_url text,
  whatsapp_sent boolean not null default false,
  issued_at timestamptz not null default now()
);

-- Enable Supabase Realtime so KDS, Website & Invoices stay 100% in sync instantly
alter publication supabase_realtime add table public.orders;
alter publication supabase_realtime add table public.order_items;
alter publication supabase_realtime add table public.products;
alter publication supabase_realtime add table public.store_settings;
alter publication supabase_realtime add table public.invoices;
