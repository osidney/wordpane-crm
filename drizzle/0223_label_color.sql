alter table crm_label add column hex varchar(7) check (hex ~ '^#[0-9a-fA-F]{6}$');
