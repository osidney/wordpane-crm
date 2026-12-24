create table agent_expertise_memory (
 organization_id text not null references organization(id) on delete cascade,
 id uuid not null default gen_random_uuid(),
 state text not null default 'draft' check(state in ('draft','approved','retired')),
 content jsonb not null,
 created_by text not null,
 approved_by text,
 retired_by text,
 created_at timestamptz not null default now(),
 approved_at timestamptz,
 retired_at timestamptz,
 primary key (organization_id,id)
);
create index agent_expertise_state on agent_expertise_memory(organization_id,state,approved_at desc);
--> statement-breakpoint
create table agent_expertise_probe (
 organization_id text not null,
 id uuid not null default gen_random_uuid(),
 memory_id uuid not null,
 agent text not null,
 revision integer not null,
 actor text not null,
 result jsonb not null, context_key text not null,
 passed boolean not null,
 created_at timestamptz not null default now(),
 primary key(organization_id,id),
 foreign key(organization_id,memory_id) references agent_expertise_memory(organization_id,id) on delete cascade
);
create index agent_expertise_latest on agent_expertise_probe(organization_id,memory_id,created_at desc,id desc);
