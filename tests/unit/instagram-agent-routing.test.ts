import { getSql } from "@/lib/db";
import { it, expect } from "vitest";
import {
  instagramPreference,
  handoffInstagram,
} from "@/server/instagram/automation-agent";
it.skipIf(process.env.INSTAGRAM_AUTOMATIONS_DATABASE_QA !== "1")(
  "confirma a origem do Direct, isola contas e preserva pausa humana",
  async () => {
    const org = crypto.randomUUID(),
      sql = getSql();
    await sql`insert into organization(id,name,slug) values(${org},'Teste',${org})`;
    try {
      await sql`insert into settings_module(organization_id,module) values(${org},'instagram_automations')`;
      await sql`insert into instagram_credentials(id,organization_id,source,ig_user_id,account_ref,token_cipher,token_iv,token_tag) values(${org},${org},'zernio',${org},'test','x','x','x')`;
      await sql`insert into contact(id,organization_id,name,wa_identity,channel) values(${org},${org},'Teste','ig:555','instagram')`;
      await sql`insert into conversation(id,contact_id,organization_id,channel) values(${org},${org},${org},'instagram')`;
      await sql`with r as (insert into instagram_automation(organization_id,connection_key,name,settings,active_since) values(${org},'zernio:test','Teste','{"agentId":"B","product":"Curso"}',now()) returning id)
 insert into instagram_automation_event(organization_id,connection_key,automation_id,kind,person_id,external_id,text,received_at,direct_sent_at,direct_recipient_id)
 select ${org},'zernio:test',id,'comment','123','456','Oi',now(),now(),'555' from r`;
      expect(await instagramPreference(org, org)).toEqual({
        agent: "B",
        product: "Curso",
      });
      expect(await instagramPreference("outro", org)).toBeUndefined();
      await sql`update instagram_credentials set account_ref='another' where organization_id=${org}`;
      expect(await instagramPreference(org, org)).toBeUndefined();
      await handoffInstagram(org, org);
      expect(
        (
          await sql`select ai_enabled,handoff_reason from conversation where id=${org}`
        )[0],
      ).toMatchObject({ ai_enabled: false, handoff_reason: "cliente" });
    } finally {
      await sql`delete from organization where id=${org}`;
    }
  },
);
