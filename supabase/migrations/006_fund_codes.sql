create table npay.fund_codes (
  code text primary key check (code ~ '^[0-9]{9}$'),
  group_id uuid not null references npay.groups(id),
  revoked_at timestamptz
);
create unique index one_current_fund_code on npay.fund_codes(group_id) where revoked_at is null;

-- Keep retired codes reserved so a previously shared code never opens another fund.
create function npay.issue_fund_code(target_group uuid) returns text
language plpgsql as $$
declare candidate text;
begin
  loop
    candidate := lpad(((('x' || left(replace(gen_random_uuid()::text, '-', ''), 12))::bit(48)::bigint)
      % 1000000000)::text, 9, '0');
    insert into npay.fund_codes(code,group_id) values(candidate,target_group)
      on conflict(code) do nothing;
    if found then return candidate; end if;
  end loop;
end;
$$;
select npay.issue_fund_code(id) from npay.groups;

create table npay.fund_code_limits (
  actor uuid primary key,
  started_at timestamptz not null,
  attempts integer not null
);
