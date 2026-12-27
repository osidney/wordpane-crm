-- contact.channel e conversation.channel são text. Não há enum de PostgreSQL
-- para alterar nem valores novos a usar na mesma transação da migração.
-- A chave permanece estável mesmo depois de desativar uma instância WAME.
CREATE OR REPLACE FUNCTION crm_contact_connection(channel text, identity text) RETURNS text
LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT CASE WHEN identity LIKE 'wame:%' THEN channel || ':wame-' || split_part(identity, ':', 2)
              WHEN channel='whatsapp' AND identity LIKE 'form:%' THEN NULL
              WHEN channel='whatsapp' AND identity LIKE 'prospect-email:%' THEN NULL
              WHEN channel='whatsapp' THEN 'whatsapp:' || coalesce(substring(identity from '^uazacct:([a-zA-Z0-9_-]+):'),'principal')
              ELSE channel || ':principal'
         END
$$;
