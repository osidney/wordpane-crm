import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";

const base = "http://127.0.0.1:3220";
const token = randomUUID().replaceAll("-", "").slice(0, 12);
const label = "QApermissao" + token;
const contact = "ct_" + token, chat = "cv_" + token, message = "msg_" + token, booking = "bk_" + token;
const task = randomUUID();
const addr = [`atendimento-${token}@example.test`, `comercial-${token}@example.test`];
const password = randomUUID();
const psql = query => execFileSync("docker", [
  "compose", "--env-file", ".env.local-test", "-f", "docker-compose.local.yml",
  "exec", "-T", "postgres", "psql", "-qX", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-d", "wordpane",
], { input: query, encoding: "utf8" });

async function login(email, pwd) {
  const res = await fetch(base + "/api/auth/sign-in/email", {
    method: "POST", headers: { origin: base, "content-type": "application/json" },
    body: JSON.stringify({ email, password: pwd }),
  });
  assert.equal(res.status, 200, "login de teste");
  const cookie = res.headers.getSetCookie().map(value => value.split(";")[0]).join("; ");
  return async (path, method = "GET", body) => fetch(base + path, {
    method, headers: { origin: base, cookie, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
}

async function check(res, status, label) {
  assert.equal(res.status, status, label + " => " + (res.status !== status ? (await res.text()).slice(0, 350) : status));
  return res;
}

const owner = await login(process.env.LOCAL_ADMIN_EMAIL, process.env.LOCAL_ADMIN_PASSWORD);
let group;
try {
  for (const [i, email] of addr.entries())
    await check(await owner("/api/settings/team", "POST", { email, name: "Operador QA " + i, password }), 201, "conta de teste");
  const team = await (await check(await owner("/api/settings/team"), 200, "listagem da equipe")).json();
  const [a, b] = addr.map(email => team.members.find(m => m.email === email).id);
  assert.match(a, /^[\w-]+$/);
  assert.match(b, /^[\w-]+$/);
  const aReq = await login(addr[0], password);
  const bReq = await login(addr[1], password);
  const groupRes = await check(await owner("/api/settings/team-access", "POST", { op: "group", name: label }), 201, "criação de grupo");
  group = (await groupRes.json()).group.id;
  assert.match(group, /^[\w-]+$/);
  const policy = (scope, triage, inbox = "operate", actions = []) => ({
    scope, triage, modules: { inbox, contacts: "read", tasks: "operate", calendar: "read", pipeline: "read" }, actions,
  });
  const grant = async (memberId, profile) => check(await owner("/api/settings/team-access", "POST", {
    op: "member", memberId, policy: profile, groups: [group],
  }), 200, "salvar perfil");
  await grant(a, policy("mine", false));
  await grant(b, policy("mine", true));

  psql(`
  insert into contact(id,organization_id,name,wa_identity) select '${contact}',organization_id,'${label}','qa:${token}' from member where id='${a}';
  insert into conversation(id,organization_id,contact_id,assignee_id,ai_enabled,last_inbound_at,last_message_at)
    select '${chat}',organization_id,'${contact}','${b}',false,now(),now() from member where id='${a}';
  insert into message(id,organization_id,conversation_id,direction,text) select '${message}',organization_id,'${chat}','in','${label}' from member where id='${a}';
  insert into booking(id,organization_id,contact_id,conversation_id,scheduled_at,duration_minutes,title,customer_reminders)
    select '${booking}',organization_id,'${contact}','${chat}',now()+interval '3 hours',30,'${label}',false from member where id='${a}';
  insert into crm_task(id,organization_id,creator_id,assignee_id,title,links,due_at,reminder_minutes,request_id,request_hash)
    select '${task}',organization_id,'${a}','${a}','${label}',jsonb_build_array(jsonb_build_object('kind','message','id','${message}')),now()+interval '5 minutes',15,gen_random_uuid(),'qa'
      from member where id='${a}';`);

  const search = "/api/conversations/search-messages?q=" + label;
  const messagePath = "/api/conversations/" + chat + "/messages";
  const contactPath = "/contacts?contato=" + contact;
  const taskPath = "/api/tasks/" + task;
  const contains = async (req, path, visible) => {
    const res = await check(await req(path), 200, path);
    assert.equal((await res.text()).includes(label), visible, path);
  };
  const listed = async (req, present) => {
    const { conversations } = await (await check(await req("/api/conversations"), 200, "lista de conversas")).json();
    assert.equal(conversations.some(c => c.id === chat), present, "visibilidade na lista");
  };
  const assign = (previous, assignee) => owner("/api/inbox/assignment", "PUT", { id: chat, previous, assignee });
  await listed(aReq, false);
  await listed(bReq, true);
  await check(await aReq(messagePath), 404, "link direto sem acesso");
  await contains(aReq, search, false);
  await contains(bReq, search, true);
  await contains(aReq, contactPath, false);
  await contains(aReq, "/api/tasks/links?kind=message&q=" + label, false);
  await check(await aReq(taskPath), 404, "tarefa vinculada sem acesso");
  await contains(aReq, "/api/pipeline/action-reminders", false);
  await contains(aReq, "/api/bookings", false);
  await contains(aReq, "/meu-dia", false);
  await check(await assign(b, a), 200, "transferência de responsável");
  await check(await aReq(messagePath), 200, "novo responsável");
  await check(await bReq(messagePath), 404, "antigo responsável");
  await check(await aReq(taskPath), 200, "tarefa vinculada com acesso");
  await contains(aReq, "/api/pipeline/action-reminders", true);
  await contains(aReq, "/api/bookings", true);
  await check(await assign(a, null), 200, "remover atribuição");
  await listed(aReq, false);
  await listed(bReq, true);
  await grant(a, policy("team", false));
  await grant(b, policy("team", true));
  await check(await assign(null, b), 200, "atribuir à equipe");
  await check(await aReq(messagePath), 200, "grupo tem acesso");
  const visibility = "/api/conversations/" + chat + "/access";
  await check(await owner(visibility, "PUT", { confidential: true, members: [] }), 200, "confidencial sem compartilhamento");
  await check(await aReq(messagePath), 404, "grupo não tem acesso confidencial");
  await check(await owner(visibility, "PUT", { confidential: true, members: [a] }), 200, "compartilhamento");
  await check(await aReq(messagePath), 200, "compartilhamento concede visibilidade");
  await grant(a, policy("team", false, "read"));
  await check(await aReq(messagePath), 200, "leitura de conversa");
  await check(await aReq("/api/conversations/" + chat + "/notes", "POST", { texto: label }), 403, "escrita em modo leitura");
  await check(await aReq("/api/contacts/export"), 403, "exportação sem ação");
  await grant(a, policy("team", false, "read", ["exportContacts"]));
  await contains(aReq, "/api/contacts/export", true);
  await grant(a, policy("team", false, "none"));
  await check(await aReq(messagePath), 403, "módulo negado pela API");
  await check(await aReq("/inbox"), 404, "módulo negado em URL direta");
  await check(await aReq("/api/settings/team-access"), 403, "permissões somente para administradores autorizados");
  await check(await owner(messagePath), 200, "proprietário mantém acesso");
  console.log("Fluxos de equipe, triagem, transferência, confidencialidade, leitura, busca, contato, tarefa, agenda, Meu dia e exportação concluídos.");
} finally {
  psql(`delete from crm_task where id='${task}';
    delete from contact where id='${contact}';
    ${group ? `delete from crm_team_group where id='${group}';` : ""}
    delete from "user" where email in ('${addr[0]}','${addr[1]}');`);
}
