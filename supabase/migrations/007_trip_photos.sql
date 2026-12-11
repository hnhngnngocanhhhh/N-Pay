create table npay.trip_photos (
  group_id uuid not null references npay.groups(id),
  bill_id uuid not null,
  image bytea not null check (octet_length(image) <= 1200000),
  primary key (group_id,bill_id)
);
