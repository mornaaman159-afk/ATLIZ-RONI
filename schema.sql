-- Atliz Roni Shared Real-Time Schema (Website + KDS App)
-- Run this once in Supabase SQL Editor

create table if not exists public.store_settings (
  id int primary key default 1,
  is_online boolean not null default true,
  default_eta_mins int not null default 35,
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
  order_number serial unique,
  customer_name text not null,
  customer_phone text not null,
  delivery_type text not null check (delivery_type in ('delivery', 'pickup')),
  address text not null,
  notes text,
  status text not null default 'new' check (status in ('new', 'picking', 'ready', 'delivery', 'completed', 'cancelled')),
  eta_time text,
  payment_provider text not null, -- 'grow' | 'cardcom' | 'payplus'
  j5_token text,
  j5_max_amount numeric(10,2) not null,
  final_charged_amount numeric(10,2),
  three_ds_verified boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id text references public.products(id),
  name text not null,
  cut_badge text not null, -- Steaks strictly: "סטייק 1 • 300 גרם" / "2 סטייקים • 500 גרם"
  price_per_kg numeric(10,2) not null,
  ordered_kg numeric(8,3) not null,
  actual_kg numeric(8,3) not null,
  weighed boolean not null default false,
  out_of_stock boolean not null default false
);

-- Enable Supabase Realtime so KDS & Website stay 100% in sync instantly
alter publication supabase_realtime add table public.orders;
alter publication supabase_realtime add table public.order_items;
alter publication supabase_realtime add table public.products;
alter publication supabase_realtime add table public.store_settings;
