alter table npay.orders drop constraint orders_kind_check;
alter table npay.orders add constraint orders_kind_check check(kind in ('deposit','payment','refund','return'));
alter table npay.orders drop constraint orders_status_check;
alter table npay.orders add constraint orders_status_check check(status in ('pending','confirmed','failed','review','returned'));
create unique index one_return_per_deposit on npay.orders((terms->>'returnFor')) where kind='return' and status<>'failed';
do $$
begin
 if exists(select 1 from pg_roles where rolname='anon') then
  revoke all on schema npay from anon;
  revoke all on all tables in schema npay from anon;
 end if;
 if exists(select 1 from pg_roles where rolname='authenticated') then
  revoke all on schema npay from authenticated;
  revoke all on all tables in schema npay from authenticated;
 end if;
end $$;
