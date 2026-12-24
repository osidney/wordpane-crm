alter table crm_label add column if not exists block_campaigns boolean not null default false;
create table crm_label_segment (
  organization_id text not null references organization(id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  name text not null check(length(trim(name)) between 1 and 72),
  mode text not null check(mode in ('all','any')),
  included uuid[] not null, excluded uuid[] not null,
  days integer not null check(days between 0 and 3650),
  archived boolean not null default false,
  primary key(organization_id,id),
  check(cardinality(included)+cardinality(excluded)+days>0)
);
create unique index crm_label_segment_name on crm_label_segment(organization_id,lower(name)) where not archived;
alter table followup_rule add column segment_id uuid,
  add foreign key(organization_id,segment_id) references crm_label_segment(organization_id,id);

-- Invalid references, including archived exclusions, must never broaden an audience.
create function crm_matches_label_filter(org text, ct text, match_mode text, inc uuid[], exc uuid[], idle integer)
returns boolean language sql stable as $$
  select exists (
    select 1 from contact c
    where c.organization_id=org and c.id=ct and c.archived_at is null
      and coalesce(c.wa_identity,'') not like '%@g.us'
      and not exists(select 1 from conversation v where v.organization_id=org and v.contact_id=ct and v.is_test)
      and (idle=0 or coalesce((
        select max(greatest(v.last_message_at,v.last_inbound_at)) from conversation v
        where v.organization_id=org and v.contact_id=ct and not v.is_test
      ),c.created_at)<=now()-idle*interval '24 hours')
      and (select count(*) from crm_label l where l.organization_id=org and not l.archived and l.id=any(inc||exc))
        =cardinality(inc)+cardinality(exc)
      and not exists(select 1 from crm_contact_label x where x.organization_id=org and x.contact_id=ct and x.label_id=any(exc))
      and (cardinality(inc)=0 or
        (select count(*) from crm_contact_label x where x.organization_id=org and x.contact_id=ct and x.label_id=any(inc))
        >=case when match_mode='all' then cardinality(inc) else 1 end)
  )
$$;
create function crm_in_label_segment(org text, ct text, sid uuid) returns boolean language sql stable as $$
  select exists(select 1 from crm_label_segment seg where seg.organization_id=org and seg.id=sid
    and not seg.archived and crm_matches_label_filter(org,ct,seg.mode,seg.included,seg.excluded,seg.days))
$$;
create function crm_label_audience(org text, ct text, lab uuid, sid uuid) returns boolean language sql stable as $$
  select not exists(select 1 from crm_contact_label x join crm_label y on y.organization_id=x.organization_id and y.id=x.label_id
    where x.organization_id=org and x.contact_id=ct and y.block_campaigns and not y.archived)
    and (lab is null or exists(select 1 from crm_contact_label x join crm_label y on y.organization_id=x.organization_id and y.id=x.label_id
      where x.organization_id=org and x.contact_id=ct and x.label_id=lab and not y.archived))
    and (sid is null or crm_in_label_segment(org,ct,sid))
$$;

-- Queue, agenda, reports, execution and last-mile dispatch all use the same stop decision.
alter function crm_cadence_stop(prospect_company) rename to crm_cadence_consent_stop;
create function crm_cadence_stop(c prospect_company) returns text language sql stable as $$
 select coalesce(crm_cadence_consent_stop(c), case
   when c.contact_id is not null and not crm_label_audience(c.organization_id,c.contact_id,null,null)
   then 'Contato bloqueado por etiqueta' end)
$$;
