import { createHash } from "node:crypto";
import { eq, and } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { newId } from "@/lib/db/ids";
import { scoped } from "@/lib/db/tenant";
import { decryptSecret } from "@/lib/crypto";
import { uazKey, uazIdentity, PRIMARY_UAZ } from "@/lib/uaz-account";
import {
  importPlan,
  internationalPhone,
  type PortalClient,
} from "@/lib/fence-import";
import { config } from "./service";
import { call, list, customer, str, FenceError } from "./api";

export async function channels(org: string) {
  const u = schema.uazapiCredentials,
    m = schema.metaCredentials;
  const available = await getDb()
    .select({ key: u.accountKey, name: u.instanceName })
    .from(u)
    .where(
      scoped(u.organizationId, org, eq(u.active, true), eq(u.connected, true))
    );
  const [meta] = await getDb()
    .select({ name: m.displayPhoneNumber })
    .from(m)
    .where(scoped(m.organizationId, org, eq(m.status, "connected")));
  if (meta && !available.some((x) => x.key === PRIMARY_UAZ))
    available.unshift({
      key: PRIMARY_UAZ,
      name: meta.name ?? "WhatsApp oficial",
    });
  return available;
}
export async function importPortal(
  org: string,
  account: string,
  status: string,
  confirm?: { token: string; ids: number[] }
) {
  const conf = await config(org);
  if (!conf?.enabled)
    throw new FenceError("Ative o módulo antes de importar.", 409);
  if (!(await channels(org)).some((c) => c.key === account))
    throw new FenceError("Selecione um canal conectado.", 409);
  const clients = new Map<number, PortalClient>();
  let page = 1,
    pages = 1;
  do {
    const res = list.parse(
      await call(
        { baseUrl: conf.baseUrl, key: decryptSecret(conf.apiKey) },
        "client/get_list",
        { page, per_page: 100 }
      )
    );
    for (const row of res.list) {
      const { id, name } = customer(row);
      if (!Number.isSafeInteger(id) || id < 1 || clients.has(id))
        throw new FenceError(
          "A lista do ClientFence mudou. Gere outra prévia.",
          409
        );
      clients.set(id, {
        id,
        name,
        phone: internationalPhone(str(row.phone), str(row.phone_cc)),
        status: str(row.status),
      });
    }
    pages = res.pages;
    page++;
  } while (page <= pages);
  return getDb().transaction(
    async (tx) => {
      const c = schema.contact,
        l = schema.clientfenceLink,
        cf = schema.clientfenceConnection;
      const [current] = await tx
        .select({ revision: cf.revision })
        .from(cf)
        .where(scoped(cf.organizationId, org, eq(cf.enabled, true)))
        .for("share");
      if (current?.revision !== conf.revision)
        throw new FenceError("A conexão mudou. Gere outra prévia.", 409);
      const local = await tx
        .select({
          id: c.id,
          phone: c.phone,
          waIdentity: c.waIdentity,
          archivedAt: c.archivedAt,
          baseUrl: l.baseUrl,
          clientId: l.clientId,
        })
        .from(c)
        .leftJoin(
          l,
          and(eq(c.id, l.contactId), eq(c.organizationId, l.organizationId))
        )
        .where(scoped(c.organizationId, org, eq(c.channel, "whatsapp")));
      const rows = importPlan(
        [...clients.values()].sort((a, b) => a.id - b.id),
        local.filter((x) => uazKey(x.waIdentity) === account),
        conf.baseUrl,
        status
      );
      const token = createHash("sha256")
        .update(JSON.stringify([org, conf.revision, account, status, rows]))
        .digest("hex");
      if (!confirm) return { token, rows };
      if (confirm.token !== token)
        throw new FenceError(
          "Os cadastros mudaram. Gere uma nova prévia.",
          409
        );
      const ids = new Set(confirm.ids),
        selected = rows.filter((r) => ids.has(r.id));
      if (
        selected.length !== ids.size ||
        selected.some((r) => r.action === "review")
      )
        throw new FenceError("Seleção inválida. Revise a prévia.");
      const bindings: {id:string; clientId:number}[] = [];
      let created = 0,
        linked = 0,
        existing = 0;
      for (const r of selected) {
        if (r.action === "existing") {
          existing++;
          bindings.push({id:r.contactId!,clientId:r.id});
          continue;
        }
        let id = r.contactId;
        if (r.action === "create") {
          id = newId("contact");
          const [inserted] = await tx
            .insert(c)
            .values({
              id,
              organizationId: org,
              name: r.name || r.phone,
              nameSource: r.name ? "manual" : "perfil",
              channel: "whatsapp",
              phone: r.phone,
              waIdentity: uazIdentity(account, r.phone),
            })
            .onConflictDoNothing()
            .returning({ id: c.id });
          if (!inserted)
            throw new FenceError("O contato mudou. Gere outra prévia.", 409);
          created++;
        }
        const [saved] = await tx
          .insert(l)
          .values({
            organizationId: org,
            contactId: id!,
            baseUrl: conf.baseUrl,
            clientId: r.id,
          })
          .onConflictDoNothing()
          .returning({ id: l.contactId });
        if (!saved)
          throw new FenceError("O vínculo mudou. Gere outra prévia.", 409);
        linked++;
        bindings.push({id:id!,clientId:r.id});
      }
      return { created, linked, existing, bindings, revision:conf.revision };
    },
    { isolationLevel: "serializable" }
  );
}
