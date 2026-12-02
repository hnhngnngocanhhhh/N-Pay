create table npay.bank_reviewers (
  group_id uuid not null references npay.groups(id),
  member_id uuid not null,
  granted_by text not null,
  granted_at timestamptz not null default now(),
  primary key (group_id, member_id)
);
create unique index orders_bank_memo on npay.orders ((terms->>'bankMemo'))
where terms ? 'bankMemo';
