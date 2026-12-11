create table npay.sepay_codes (
  code text primary key,
  group_id uuid not null references npay.groups(id),
  payment uuid not null unique
);

-- The provider transaction ID survives delivery retries and manual replays.
create table npay.sepay_receipts (
  transaction_id bigint primary key,
  code text not null references npay.sepay_codes(code),
  amount bigint not null check (amount > 0),
  outcome text not null check (outcome in ('credited','review')),
  received_at timestamptz not null default now()
);
