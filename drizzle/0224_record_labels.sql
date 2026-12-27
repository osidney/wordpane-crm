create table crm_record_label (
 organization_id text not null, record_kind text not null check(record_kind in ('lead','task','prospect','conversation','project')),
 record_id text not null, label_id uuid not null, created_at timestamptz not null default now(),
 primary key(organization_id,record_kind,record_id,label_id),
 foreign key(organization_id,label_id) references crm_label on delete cascade
);
create index crm_record_label_usage on crm_record_label(organization_id,label_id,record_kind);
create table crm_record_label_history (
 organization_id text not null, record_kind text not null, record_id text not null, label_id uuid not null,
 added boolean not null, actor text not null, created_at timestamptz not null default now(),
 foreign key(organization_id,label_id) references crm_label on delete cascade
);
create index crm_record_label_timeline on crm_record_label_history(organization_id,record_kind,record_id,created_at desc);

create function crm_cleanup_record_labels() returns trigger language plpgsql as $$
begin
 delete from crm_record_label where organization_id=old.organization_id and record_kind=tg_argv[0] and record_id=old.id::text;
 delete from crm_record_label_history where organization_id=old.organization_id and record_kind=tg_argv[0] and record_id=old.id::text;
 return old;
end $$;
create trigger crm_cleanup_labels after delete on lead for each row execute function crm_cleanup_record_labels('lead');
create trigger crm_cleanup_labels after delete on conversation for each row execute function crm_cleanup_record_labels('conversation');
create trigger crm_cleanup_labels after delete on crm_task for each row execute function crm_cleanup_record_labels('task');
create trigger crm_cleanup_labels after delete on agency_project for each row execute function crm_cleanup_record_labels('project');
create trigger crm_cleanup_labels after delete on prospect_company for each row execute function crm_cleanup_record_labels('prospect');
