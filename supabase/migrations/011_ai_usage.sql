-- One row per account across API workers. Never store prompts or model outputs.
create table npay.ai_usage (
  actor uuid primary key,
  minute_start timestamptz not null,
  minute_count integer not null,
  day_start timestamptz not null,
  day_count integer not null
);
revoke all on npay.ai_usage from public;
