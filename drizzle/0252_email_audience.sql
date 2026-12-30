-- The list is a predicate on the directory, never a copy of contact data.
create table email_marketing_lists (
  id text primary key default gen_random_uuid()::text,
  organization_id text not null references organization(id) on delete cascade,
  name text not null check(length(trim(name)) between 1 and 48),
  filter jsonb not null,
  created_by text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
--> statement-breakpoint
create unique index email_marketing_list_name on email_marketing_lists(organization_id, lower(name));
--> statement-breakpoint
-- Evidence is immutable and address-specific. A change of address never inherits consent.
create table email_marketing_consents (
  organization_id text not null references organization(id) on delete cascade,
  contact_id text not null references contact(id) on delete cascade,
  address_hash text not null,
  granted_at timestamptz not null default now(),
  evidence_date date not null,
  evidence_source jsonb not null,
  recorded_by text not null,
  primary key(organization_id,contact_id,address_hash)
);
--> statement-breakpoint
-- Suppressions take priority over all grants and survive deletion / reimport.
create table email_marketing_suppressions (
  organization_id text not null references organization(id) on delete cascade,
  address_hash text not null,
  reason text not null check(reason in ('unsubscribe','bounce','complaint')),
  created_at timestamptz not null default now(),
  recorded_by text,
  primary key(organization_id,address_hash,reason)
);
