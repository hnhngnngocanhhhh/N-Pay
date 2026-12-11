create table npay.receipt_proofs (
  group_id uuid not null references npay.groups(id),
  bill_id uuid not null,
  salt bytea not null check (octet_length(salt)=32),
  digest text not null check (length(digest)=64),
  state text not null default 'queued',
  signature text,
  issuer text,
  wire text,
  last_height bigint,
  signed_at timestamptz,
  verified_slot bigint,
  next_try timestamptz not null default now(),
  primary key (group_id,bill_id)
);
create index receipt_proofs_due on npay.receipt_proofs(next_try)
  where verified_slot is null and state not in ('review','mismatch');

-- Count signing attempts, including replacements after a blockhash expires.
create table npay.receipt_signatures (
  signature text primary key,
  created_at timestamptz not null default now()
);
create index receipt_signatures_date on npay.receipt_signatures(created_at);
revoke all on npay.receipt_proofs,npay.receipt_signatures from public;
