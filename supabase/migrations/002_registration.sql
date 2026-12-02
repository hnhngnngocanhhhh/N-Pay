create table npay.registrations (
 email text primary key, attempt_id uuid not null, code_hash text, proof_hash text,
 sent_at timestamptz not null, expires timestamptz not null, failures integer not null default 0
);
create table npay.email_limits (source text primary key, starts timestamptz not null, requests integer not null);
create table npay.login_notices(session_id uuid primary key, created_at timestamptz not null default now());
