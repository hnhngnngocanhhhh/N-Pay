-- Private schema: browser roles have no access. Every group command locks one aggregate.
create schema if not exists npay;
revoke all on schema npay from public;
create table npay.groups (
 id uuid primary key, state jsonb not null, revision bigint not null default 1,
 created_at timestamptz not null default now()
);
create index groups_members on npay.groups using gin ((state->'members'));
create table npay.invites (
 id uuid primary key, group_id uuid not null references npay.groups, email text not null,
 expires timestamptz not null, accepted_at timestamptz
);
create index on npay.invites (lower(email)) where accepted_at is null;
create table npay.events (
 id uuid primary key, group_id uuid not null references npay.groups, actor text not null,
 kind text not null, details jsonb not null, changes jsonb not null,
 created_at timestamptz not null default clock_timestamp()
);
create index on npay.events(group_id,created_at desc);
create table npay.commands (
 actor text not null, id uuid not null, digest text not null, result jsonb not null,
 primary key(actor,id)
);
create table npay.orders (
 id uuid primary key, group_id uuid not null references npay.groups, member uuid not null,
 kind text not null check(kind in ('deposit','payment','refund')), amount integer not null check(amount>0),
 status text not null check(status in ('pending','confirmed','failed','review')),
 terms jsonb not null, bank_reference text unique, signature text unique, signed_tx text,
 created_at timestamptz not null default now()
);
create index on npay.orders(group_id);
create unique index one_open_order on npay.orders(group_id,member,kind,coalesce(terms->>'activity',''))
 where status in ('pending','review');
create table npay.wallets (
 owner uuid primary key, address text unique not null, verified_at timestamptz not null, proof jsonb not null
);
create table npay.challenges (
 owner uuid primary key, address text not null, message text not null, expires timestamptz not null
);
create table npay.wallet_events(owner uuid not null, address text not null, kind text not null, created_at timestamptz not null default now());
create table npay.settings(owner uuid primary key, display_name text not null);
