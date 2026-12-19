-- Sondos tracking system: database schema (PostgreSQL)
-- Money is stored in Egyptian pounds as float8, rounded to 2 decimals by the app.

create table if not exists users (
  id serial primary key,
  name text not null,
  username text not null unique,
  pass_hash text not null,
  role text not null check (role in ('partner','factory','cashier','moderator')),
  is_admin boolean not null default false,      -- technical super admin (server, users)
  is_approver boolean not null default false,   -- may approve single-approval requests
  partner_share float8 not null default 0,      -- profit share in percent (partners only)
  location_id int,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists sessions (
  token text primary key,
  user_id int not null references users(id),
  expires_at timestamptz not null
);

create table if not exists settings (
  key text primary key,
  value jsonb not null
);

create table if not exists locations (
  id serial primary key,
  code text not null unique,
  name text not null
);

create table if not exists models (
  id serial primary key,
  code text not null unique,
  name text not null,
  category text,
  factory_price float8 not null,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists variants (
  id serial primary key,
  model_id int not null references models(id),
  color text not null,
  size text not null,
  sku text not null unique,
  unique (model_id, color, size)
);

create table if not exists prices (
  model_id int not null references models(id),
  channel text not null check (channel in ('store','online','wholesale')),
  price float8 not null,
  primary key (model_id, channel)
);

create table if not exists batches (
  id serial primary key,
  kind text not null check (kind in ('production','opening')),
  location_id int not null references locations(id),
  status text not null default 'printed' check (status in ('printed','confirmed')),
  note text,
  created_by int references users(id),
  created_at timestamptz not null default now()
);

create sequence if not exists piece_seq start 1;

create table if not exists pieces (
  id serial primary key,
  code text not null unique,
  variant_id int not null references variants(id),
  batch_id int references batches(id),
  factory_price float8 not null,            -- snapshot when the piece was made
  location_id int references locations(id),
  status text not null check (status in ('labelled','in_stock','in_transit','reserved','with_courier','sold','lost')),
  grade text not null default 'first' check (grade in ('first','second')),
  second_price float8,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists pieces_variant_idx on pieces(variant_id);
create index if not exists pieces_status_idx on pieces(status, location_id);

create table if not exists movements (
  id serial primary key,
  piece_id int not null references pieces(id),
  kind text not null,
  from_location int references locations(id),
  to_location int references locations(id),
  ref_type text,
  ref_id int,
  note text,
  user_id int references users(id),
  created_at timestamptz not null default now()
);
create index if not exists movements_piece_idx on movements(piece_id);

create table if not exists transfers (
  id serial primary key,
  from_location int not null references locations(id),
  to_location int not null references locations(id),
  status text not null default 'draft' check (status in ('draft','in_transit','received','received_with_diff','cancelled')),
  note text,
  created_by int references users(id),
  received_by int references users(id),
  created_at timestamptz not null default now(),
  received_at timestamptz
);

create table if not exists transfer_items (
  transfer_id int not null references transfers(id),
  piece_id int not null references pieces(id),
  received boolean not null default false,
  primary key (transfer_id, piece_id)
);

create table if not exists customers (
  id serial primary key,
  name text,
  phone text not null unique,
  credit float8 not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists approvals (
  id serial primary key,
  kind text not null,
  title text not null,
  payload jsonb not null default '{}',
  status text not null default 'pending' check (status in ('pending','approved','rejected','used')),
  required int not null default 1,          -- 1 = approver partner, 3 = all partners
  requested_by int references users(id),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);

create table if not exists approval_votes (
  approval_id int not null references approvals(id),
  user_id int not null references users(id),
  decision text not null check (decision in ('approve','reject')),
  note text,
  created_at timestamptz not null default now(),
  primary key (approval_id, user_id)
);

create table if not exists sales (
  id serial primary key,
  number text not null unique,
  location_id int not null references locations(id),
  cashier_id int references users(id),
  customer_id int references customers(id),
  subtotal float8 not null,
  discount float8 not null default 0,
  credit_used float8 not null default 0,
  total float8 not null,                    -- money actually paid
  payment_method text not null,
  discount_code text,
  approval_id int references approvals(id),
  status text not null default 'done' check (status in ('done','cancelled')),
  public_key text not null default md5(random()::text),
  created_at timestamptz not null default now()
);

create table if not exists sale_items (
  id serial primary key,
  sale_id int not null references sales(id),
  piece_id int not null references pieces(id),
  list_price float8 not null,
  price float8 not null,                    -- after discount
  factory_price float8 not null,
  exchanged boolean not null default false
);

create table if not exists exchanges (
  id serial primary key,
  sale_item_id int not null references sale_items(id),
  old_piece_id int not null references pieces(id),
  new_piece_id int not null references pieces(id),
  old_price float8 not null,
  new_price float8 not null,
  difference float8 not null,               -- new - old (positive: customer paid)
  settlement text not null check (settlement in ('paid','cash_back','credit','none')),
  user_id int references users(id),
  created_at timestamptz not null default now()
);

create table if not exists manifests (
  id serial primary key,
  number text not null unique,
  courier text not null,
  created_by int references users(id),
  created_at timestamptz not null default now()
);

create table if not exists settlements (
  id serial primary key,
  amount float8 not null,
  note text,
  created_by int references users(id),
  created_at timestamptz not null default now()
);

create table if not exists orders (
  id serial primary key,
  number text not null unique,
  source text not null default 'social',    -- social / website
  customer_name text not null,
  phone text not null,
  governorate text not null,
  address text not null,
  notes text,
  shipping_fee float8 not null default 0,   -- paid by customer
  courier_cost float8 not null default 0,   -- what the courier charges us
  payment text not null default 'cod' check (payment in ('cod','prepaid')),
  subtotal float8 not null default 0,
  discount float8 not null default 0,
  status text not null default 'new' check (status in ('new','ready','with_courier','delivered','refused','returned','cancelled')),
  is_exchange boolean not null default false,
  exchange_of int references orders(id),
  manifest_id int references manifests(id),
  settlement_id int references settlements(id),
  moderator_id int references users(id),
  created_at timestamptz not null default now(),
  shipped_at timestamptz,
  closed_at timestamptz
);

create table if not exists order_lines (
  id serial primary key,
  order_id int not null references orders(id),
  variant_id int not null references variants(id),
  qty int not null,
  price float8 not null
);

create table if not exists order_pieces (
  order_id int not null references orders(id),
  piece_id int not null references pieces(id),
  line_id int references order_lines(id),
  price float8 not null,
  factory_price float8 not null,
  returned boolean not null default false,
  primary key (order_id, piece_id)
);

create table if not exists merchants (
  id serial primary key,
  name text not null,
  phone text,
  city text,
  credit_limit float8 not null default 0,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists wholesale_orders (
  id serial primary key,
  number text not null unique,
  merchant_id int not null references merchants(id),
  status text not null default 'pending_approval' check (status in ('pending_approval','approved','rejected','delivered')),
  total float8 not null default 0,
  factory_cost float8 not null default 0,
  due_date date,
  notes text,
  approval_id int references approvals(id),
  created_by int references users(id),
  created_at timestamptz not null default now(),
  delivered_at timestamptz
);

create table if not exists wholesale_lines (
  id serial primary key,
  order_id int not null references wholesale_orders(id),
  model_id int not null references models(id),
  qty int not null,
  price float8 not null
);

create table if not exists wholesale_pieces (
  order_id int not null references wholesale_orders(id),
  piece_id int not null references pieces(id),
  price float8 not null,
  factory_price float8 not null,
  primary key (order_id, piece_id)
);

create table if not exists wholesale_payments (
  id serial primary key,
  order_id int not null references wholesale_orders(id),
  amount float8 not null,
  method text not null,
  note text,
  user_id int references users(id),
  created_at timestamptz not null default now()
);

create table if not exists profit_entries (
  id serial primary key,
  month text not null,                      -- YYYY-MM
  source text not null,                     -- store / online / wholesale / exchange / loss
  ref_type text,
  ref_id int,
  revenue float8 not null default 0,
  cost float8 not null default 0,
  profit float8 not null,
  note text,
  created_at timestamptz not null default now()
);
create index if not exists profit_month_idx on profit_entries(month);

create table if not exists month_closes (
  month text primary key,
  status text not null check (status in ('pending','closed')),
  summary jsonb not null,
  approval_id int references approvals(id),
  closed_at timestamptz
);

create table if not exists stocktakes (
  id serial primary key,
  location_id int not null references locations(id),
  status text not null default 'open' check (status in ('open','closed')),
  created_by int references users(id),
  created_at timestamptz not null default now(),
  closed_at timestamptz,
  result jsonb
);

create table if not exists stocktake_scans (
  stocktake_id int not null references stocktakes(id),
  piece_id int not null references pieces(id),
  scanned_at timestamptz not null default now(),
  primary key (stocktake_id, piece_id)
);

create table if not exists audit_log (
  id serial primary key,
  user_id int references users(id),
  action text not null,
  entity text,
  entity_id int,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);

-- The audit log can never be edited or deleted, not even by admins.
create or replace function audit_log_readonly() returns trigger as $$
begin
  raise exception 'audit_log is append-only';
end;
$$ language plpgsql;

drop trigger if exists audit_log_no_update on audit_log;
create trigger audit_log_no_update before update or delete on audit_log
  for each row execute function audit_log_readonly();

-- transfers: return reason, who sent it and when, shortage note (idempotent for existing databases)
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'transfers_status_check' and pg_get_constraintdef(oid) like '%cancelled%') then
    alter table transfers drop constraint if exists transfers_status_check;
    alter table transfers add constraint transfers_status_check check (status in ('draft','in_transit','received','received_with_diff','cancelled'));
  end if;
end $$;
alter table transfers add column if not exists reason text;
alter table transfers add column if not exists sent_by int references users(id);
alter table transfers add column if not exists sent_at timestamptz;
alter table transfers add column if not exists receive_note text;
