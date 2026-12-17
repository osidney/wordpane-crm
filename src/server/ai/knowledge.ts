import { createHash } from "node:crypto";
import { getSql } from "@/lib/db";
import { encryptSecret, decryptSecret } from "@/lib/crypto";
import type { Agent } from "@/lib/agent-team";
import type { Source, Command } from "@/lib/knowledge-sources";
import { published } from "./team-store";
import type { Connector } from "@/lib/agent-connectors";
import { consult, openTicket, ConnectorError } from "./agent-connectors";
import { readPage } from "./source-page";
type Payload = Pick<Source, "name" | "body" | "url" | "pending" | "history"> & {
  fingerprint?: string;
  external?: Connector;
};
function pack(data: Payload) {
  return JSON.stringify(encryptSecret(JSON.stringify(data)));
}
function unpack(content: Parameters<typeof decryptSecret>[0]): Payload {
  return JSON.parse(decryptSecret(content));
}
function log(p: Payload, version: number, action: string) {
  p.history = [
    { action, version, at: new Date().toISOString() },
    ...p.history,
  ].slice(0, 25);
}
const hash = (text: string) => createHash("sha256").update(text).digest("hex");
export async function visibleSources(org: string, agent: Agent) {
  if (!agent.enabled || !agent.permissions.includes("knowledge")) return [];
  const live = (await published(org)).config.agents.find(
    (a) => a.id === agent.id,
  );
  if (!live?.enabled || !live.permissions.includes("knowledge")) return [];
  const department = live.policy?.department?.trim();
  const match = !!department && department === agent.policy?.department?.trim();
  const rows =
    await getSql()`select id,version,content from agent_knowledge where organization_id=${org} and active
 and (scope='company' or (scope='agent' and target=${agent.id}) or (scope='department' and ${match}::boolean and target=${department ?? ""})) order by id`;
  return rows.map((r) => {
    const { name, body } = unpack(r.content);
    return { id: r.id as string, version: r.version as number, name, body };
  });
}
export async function listSources(org: string): Promise<Source[]> {
  const rows =
    await getSql()`select id,revision,version,scope,target,active,frequency,next_check as "nextCheck",content from agent_knowledge where organization_id=${org} order by id`;
  return rows.map(({ content, ...row }) => {
    const { name, body, url, pending, history, external } = unpack(content);
    return {
      ...row,
      name,
      body,
      url,
      pending,
      history,
      connector: external?.kind,
    } as Source;
  });
}
export async function manageSource(org: string, d: Command) {
  const pg = getSql();
  if (d.op === "delete") {
    const rows =
      await pg`delete from agent_knowledge where organization_id=${org} and id=${d.id} and revision=${d.revision} returning id`;
    return !!rows.length;
  }
  if (d.op === "add" || d.op === "save") {
    const agents = (await published(org)).config.agents;
    if (
      d.scope !== "company" &&
      !agents.some(
        (a) =>
          (d.scope === "agent" ? a.id : a.policy?.department?.trim()) ===
          d.target,
      )
    )
      return false;
  }
  const cfg =
    "receipt" in d && d.receipt ? openTicket(org, d.receipt) : undefined;
  if (cfg === null || (cfg && "connector" in d && cfg.kind !== d.connector))
    return false;
  if (d.op === "add") {
    if (d.connector && !cfg) return false;
    const p: Payload = {
      name: d.name,
      body: d.body,
      url: d.url,
      external: cfg,
      history: [],
      pending: null,
    };
    log(p, 1, "Publicada");
    return pg.begin(async (tx) => {
      await tx`select id from organization where id=${org} for update`;
      const rows =
        await tx`select scope,target,content from agent_knowledge where organization_id=${org}`;
      if (
        rows.length >= 30 ||
        rows.some(
          (r) =>
            r.scope === d.scope &&
            r.target === d.target &&
            unpack(r.content).body === p.body,
        )
      )
        return false;
      await tx`insert into agent_knowledge(organization_id,scope,target,frequency,next_check,content) values(${org},${d.scope},${d.target},${d.frequency},case when ${d.frequency}::int>0 then now()+${d.frequency}::int*interval '24 hours' end,${pack(p)}::text::jsonb)`;
      return true;
    });
  }
  const [r] =
    await pg`select * from agent_knowledge where organization_id=${org} and id=${d.id} and revision=${d.revision}`;
  if (!r) return false;
  const p = unpack(r.content);
  let { scope, target, frequency, active, version } = r;
  if (d.op === "check") {
    if (!active || (!p.url && !p.external) || p.pending) return false;
    let result = "Sem alterações";
    try {
      const text = p.external
        ? await consult(p.external)
        : (await readPage(p.url)).trim();
      if (!text || text.includes("\0") || text.length > 30000) throw Error();
      const fingerprint = hash(text);
      if (text !== p.body && fingerprint !== p.fingerprint) {
        p.pending = text;
        result = "Aguardando revisão";
      }
      p.fingerprint = fingerprint;
    } catch (err) {
      result =
        err instanceof ConnectorError
          ? err.message + " Versão preservada."
          : "Falha na leitura. Versão preservada.";
    }
    log(p, version, result);
  } else if (d.op === "toggle") {
    active = !active;
    log(p, version, active ? "Acesso liberado" : "Acesso revogado");
  } else if (d.op === "reject") {
    if (!p.pending) return false;
    p.pending = null;
    log(p, version, "Alterações rejeitadas");
  } else if (d.op === "save") {
    if (d.connector && !cfg && d.connector !== p.external?.kind) return false;
    const detached = !!p.external && !d.connector;
    const changed =
      !!cfg ||
      detached ||
      p.body !== d.body ||
      p.name !== d.name ||
      p.url !== d.url ||
      scope !== d.scope ||
      target !== d.target;
    if (p.url !== d.url || cfg || detached) p.fingerprint = undefined;
    if (cfg || detached) p.external = cfg;
    if (changed) version++;
    Object.assign(p, { name: d.name, body: d.body, url: d.url, pending: null });
    scope = d.scope;
    target = d.target;
    frequency = d.frequency;
    log(p, version, changed ? "Edição publicada" : "Configuração salva");
  }
  const rows =
    await pg`update agent_knowledge set content=${pack(p)}::text::jsonb,revision=revision+1,version=${version},active=${active},scope=${scope},target=${target},frequency=${frequency},
 next_check=case when ${active}::boolean and ${frequency}::int>0 and ${!p.pending}::boolean then now()+${frequency}::int*interval '24 hours' end
 where organization_id=${org} and id=${d.id} and revision=${d.revision} returning id`;
  return !!rows.length;
}
export async function processKnowledge() {
  const [row] =
    await getSql()`update agent_knowledge a set next_check=now()+interval '15 minutes'
 from (select organization_id,id from agent_knowledge where active and frequency>0 and next_check<=now() order by next_check limit 1 for update skip locked) b
 where a.organization_id=b.organization_id and a.id=b.id returning a.organization_id,a.id,a.revision`;
  if (row)
    await manageSource(row.organization_id, {
      op: "check",
      id: row.id,
      revision: row.revision,
    });
}
export function startKnowledge() {
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  setInterval(() => {
    void processKnowledge().catch(() =>
      console.warn("Falha ao consultar atualizações da base."),
    );
  }, 60000).unref();
}
