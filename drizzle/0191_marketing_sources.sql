ALTER TABLE marketing_account
 DROP CONSTRAINT marketing_account_provider_check,
 ADD CONSTRAINT marketing_account_provider_check CHECK(provider in ('google','meta','tiktok','linkedin','microsoft','pinterest','amazon','openai','x')),
 ADD COLUMN source text NOT NULL DEFAULT 'direct' CHECK(source in ('direct','zernio')),
 ADD CONSTRAINT marketing_source_network CHECK(source='zernio' OR provider in ('google','meta'));
