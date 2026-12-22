import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getSql } from "@/lib/db";
import { instagramOverview, getInstagramResults, instagramEventDate, instagramResultsQuery } from "@/server/instagram/automation-results";

it("aceita datas textuais lidas do Postgres e parâmetros de busca repetidos", () => {
  expect(instagramEventDate("2026-12-10 14:35:20.123456+00")?.toISOString()).toBe("2026-12-10T14:35:20.123Z");
  expect(instagramEventDate(null)).toBeNull();
  expect(instagramEventDate("inválida")).toBeNull();
  expect(instagramResultsQuery("resultados", { busca: [" Ana ", "Bia"], pagina: ["2", "3"], automacao: "inválida" }))
    .toMatchObject({ query: "Ana", page: 2, rule: "", days: 30 });
});

describe.skipIf(process.env.INSTAGRAM_AUTOMATIONS_DATABASE_QA !== "1")("Resultados de Instagram com registros reais no Postgres", () => {
  const org = "ig-results-" + randomUUID();
  const a = randomUUID(), b = randomUUID(), contact = "ct_" + randomUUID(), conversation = "cv_" + randomUUID();
  beforeAll(async () => {
    if (!["127.0.0.1", "localhost", "[::1]"].includes(new URL(process.env.DATABASE_URL!).hostname)) throw new Error("Use um banco local.");
    const sql = getSql();
    await sql`insert into organization (id,name,slug) values(${org},'QA',${org})`;
    await sql`insert into instagram_automation (id,organization_id,connection_key,name,settings)
      values(${a}::uuid,${org},'meta:qa','Campanha A','{}'),(${b}::uuid,${org},'meta:qa','Campanha B','{}')`;
    await sql`insert into contact (id,organization_id,channel,name,wa_identity)
      values(${contact},${org},'instagram','Ana Perfil','ig:recipient-a')`;
    await sql`insert into conversation (id,organization_id,contact_id,channel,last_inbound_at)
      values(${conversation},${org},${contact},'instagram',now() - interval '1 hour')`;
    await sql`insert into instagram_automation_event (organization_id,connection_key,kind,external_id,automation_id,person_id,person_name,text,received_at,direct_sent_at,direct_recipient_id,state)
      values(${org},'meta:qa','comment','a',${a}::uuid,'public-a',null,'eu quero',now()-interval '4 days',now()-interval '4 days','recipient-a','completed'),
        (${org},'meta:qa','comment','b',${b}::uuid,'public-a',null,'tenho interesse',now()-interval '2 days',now()-interval '2 days','recipient-a','completed'),
        (${org},'meta:qa','comment','c',${b}::uuid,'public-b','Bia','eu quero',now()-interval '2 days',now()-interval '2 days','recipient-b','completed'),
        (${org},'meta:qa','comment','d',null,'public-c','Caio','Comentário espontâneo',now()-interval '1 day',null,null,'observed'),
        (${org},'meta:qa','direct','cont',${b}::uuid,'recipient-a',null,'sim',now()-interval '1 hour',now()-interval '1 hour',null,'completed')`;
    await sql`update instagram_automation_event set public_status='sent',public_reply_origin='automation',public_reply_text='Obrigada, Bia',
      person_username='bia_qa',person_photo_url='https://scontent.cdninstagram.com/photo.jpg'
      where external_id='c' and organization_id=${org}`;
    await sql`update instagram_automation_event set funnel_result='moved' where external_id='cont' and organization_id=${org}`;
    await sql`insert into message (id,organization_id,conversation_id,direction,text,created_at)
      values (${randomUUID()},${org},${conversation},'in','Antes das campanhas',now()-interval '5 days'),
        (${randomUUID()},${org},${conversation},'in','Pode me mandar os valores?',now()-interval '3 days'),
        (${randomUUID()},${org},${conversation},'in','Tenho outra pergunta',now()-interval '1 hour'),
        (${randomUUID()},${org},${conversation},'out','Mensagem da equipe',now())`;
  });

  it("mantém os indicadores da listagem em sintonia com os resultados de 30 dias e isolados por empresa", async () => {
    const overview = await instagramOverview(org);
    expect(overview).toEqual({ matched: 3, contacted: 2, opportunities: 0 });
    const result = await getInstagramResults(org, instagramResultsQuery("resultados", {}));
    expect(result.totals).toMatchObject(overview!);
    expect(await instagramOverview(randomUUID())).toEqual({ matched: 0, contacted: 0, opportunities: 0 });
  });

  afterAll(async () => {
    await getSql()`delete from organization where id=${org}`;
    await getSql().end();
  });

  it("atribui as respostas reais uma vez, separando pessoas, envios e mudanças de etapa", async () => {
    const data = await getInstagramResults(org, instagramResultsQuery("resultados", {}));
    expect(data.totals).toMatchObject({ matched: 3, contacted: 2, replied: 1, incoming: 2, automatic_dms: 4, moved: 1 });
    expect(data.byRule).toEqual(expect.arrayContaining([
      expect.objectContaining({ name: "Campanha A", replied: 1, incoming: 1 }),
      expect.objectContaining({ name: "Campanha B", replied: 1, incoming: 1 }),
    ]));
    expect(data.entries).toEqual(expect.arrayContaining([expect.objectContaining({
      rule_name: "Campanha B", incoming_count: 1, reply_text: "Tenho outra pergunta", conversation_id: conversation,
    })]));
  });

  it("filtra por automação, pessoa que respondeu e conteúdo da mensagem", async () => {
    const data = await getInstagramResults(org, instagramResultsQuery("resultados", { automacao: b, engajamento: "responderam", busca: "outra pergunta" }));
    expect(data.entries).toHaveLength(1);
    expect(data.entries[0]).toMatchObject({ person_name: "Ana Perfil", conversation_id: conversation, continuation_sent: true });
    const other = await getInstagramResults(org, instagramResultsQuery("resultados", { engajamento: "sem-resposta" }));
    expect(other.entries).toHaveLength(1);
    expect(other.entries[0]?.person_name).toBe("Bia");
    const comments = await getInstagramResults(org, instagramResultsQuery("comentarios", { busca: "espontâneo" }));
    expect(comments.entries[0]?.person_name).toBe("Caio");
    const replied = await getInstagramResults(org, instagramResultsQuery("comentarios", { respostas: "respondidos", busca: "bia_qa" }));
    expect(replied.entries).toHaveLength(1);
    expect(replied.entries[0]).toMatchObject({ public_reply_text: "Obrigada, Bia", person_photo_url: "https://scontent.cdninstagram.com/photo.jpg" });
    const pending = await getInstagramResults(org, instagramResultsQuery("comentarios", { respostas: "pendentes" }));
    expect(pending.entries.map(entry => entry.person_name)).not.toContain("Bia");
  });
  it("mede dias sem atividade, pessoas distintas, origem e isolamento da fila",async()=>{
    const result=await getInstagramResults(org,instagramResultsQuery("resultados",{periodo:"7"}));
    expect(result.trend.reduce((n,v)=>n+v.matched,0)).toBe(3);
    expect(result.trend.some(v=>v.matched===0)).toBe(true);
    expect(result.trend.reduce((n,v)=>n+v.contacted,0)).toBe(3);
    expect(result.totals?.contacted).toBe(2);
    const queue=await getInstagramResults(org,instagramResultsQuery("comentarios",{respostas:"automacao"}));
    expect(queue.comments).toMatchObject({total:4,pending:3,automatic:1,team:0});
    expect(queue.entries).toHaveLength(1);
    expect(queue.entries[0]?.public_reply_origin).toBe("automation");
    const other=await getInstagramResults(randomUUID(),instagramResultsQuery("comentarios",{}));
    expect(other.comments?.total).toBe(0);
    expect(other.entries).toHaveLength(0);
  });
});
