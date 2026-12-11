create table npay.identity_checks (
  owner uuid primary key,
  reference uuid not null unique default gen_random_uuid(),
  status text not null default 'new' check (status in ('new','pending','verified','unsuccessful')),
  session_id uuid unique,
  workflow_id uuid,
  resume_url text,
  started_at timestamptz,
  next_check timestamptz not null default now()
);
create index identity_checks_due on npay.identity_checks(next_check) where session_id is not null;
revoke all on npay.identity_checks from public;
