import { randomUUID } from "node:crypto";
import { eq, isNull } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { scoped } from "@/lib/db/tenant";
import { canUseModule, needsConversationFilter } from "@/lib/auth/crm-access";
import { canConfigure } from "@/lib/auth/roles";
import type { SessionContext } from "@/lib/auth/session";
import type { SalvyPage, SalvyOrder } from "@/lib/salvy";
import {
  createNumber,
  getNumbers,
  getAreaCodes,
  keyMode,
  SalvyError,
} from "./provider";

const connection = schema.salvyConnection;
const isLocal = () => process.env.WORDPANE_LOCAL_SIMULATOR === "1";
const conflict = () =>
  new SalvyError(
    "A conexão mudou ou existe um pedido pendente. Atualize a lista antes de continuar.",
  );

export function canUseSalvy(session: SessionContext | null) {
  return (
    !!session &&
    canConfigure(session.role) &&
    !needsConversationFilter(session) &&
    canUseModule(session, "settings", true)
  );
}
function onlyDemo() {
  if (!isLocal())
    throw new SalvyError("A demonstração só funciona no simulador local.");
}
function where(org: string, revision?: string) {
  return scoped(
    connection.organizationId,
    org,
    revision ? eq(connection.revision, revision) : undefined,
  );
}
async function load(org: string, revision?: string) {
  const [row] = await getDb()
    .select()
    .from(connection)
    .where(where(org, revision))
    .limit(1);
  return row;
}

export async function connect(org: string, key: string | null) {
  if (key === null) onlyDemo();
  else await getNumbers(key, 1);
  const linked = await getDb()
    .insert(connection)
    .values({
      organizationId: org,
      secret: key ? encryptSecret(key) : null,
    })
    .onConflictDoNothing()
    .returning({ revision: connection.revision });
  if (!linked.length) throw conflict();
}

export async function salvyPage(org: string, page: number): Promise<SalvyPage> {
  const row = await load(org);
  const result: SalvyPage = { local: isLocal() };
  if (!row) return result;
  const key = row.secret && decryptSecret(row.secret);
  const meta = schema.metaCredentials;
  const [wa] = await getDb()
    .select({ number: meta.displayPhoneNumber, status: meta.status })
    .from(meta)
    .where(scoped(meta.organizationId, org))
    .limit(1);
  result.connection = {
    revision: row.revision,
    pending: row.pending,
    last4: key?.slice(-4) ?? "",
    mode: !key ? "demo" : key.startsWith("salvy_test_") ? "test" : "prod",
    meta: wa
      ? { phone: wa.number ?? "", active: wa.status === "connected" }
      : null,
  };
  if (!key) {
    onlyDemo();
    result.codes = row.demoName ? [] : [41];
    result.directory = {
      page: 1,
      pages: 1,
      lines: row.demoName
        ? [
            {
              id: "demo",
              number: "+5541963475701",
              name: row.demoName,
              status: "available",
            },
          ]
        : [],
    };
    return result;
  }
  const [lines, codes] = await Promise.allSettled([
    getNumbers(key, page),
    getAreaCodes(key),
  ]);
  if (lines.status === "fulfilled") result.directory = lines.value;
  else
    result.warning =
      lines.reason instanceof SalvyError
        ? lines.reason.message
        : "Erro ao consultar a Salvy.";
  if (codes.status === "fulfilled") result.codes = codes.value;
  else
    result.warning ||=
      "Os DDDs estão indisponíveis. Atualize para tentar novamente.";
  return result;
}

// Uma revisão só autoriza um pedido. A reserva é persistida ANTES do POST:
// uma queda após a aceitação pelo provedor exige conferência, nunca repetição automática.
export async function provision(
  org: string,
  revision: string,
  input: Pick<SalvyOrder, "areaCode" | "name">,
) {
  const row = await load(org, revision);
  if (!row || row.pending) throw conflict();
  const key = row.secret && decryptSecret(row.secret);
  if (!key) {
    onlyDemo();
    if (row.demoName || input.areaCode !== 41)
      throw new SalvyError("A demonstração oferece um número no DDD 41.");
    const changed = await getDb()
      .update(connection)
      .set({ revision: randomUUID(), demoName: input.name })
      .where(where(org, revision))
      .returning({ revision: connection.revision });
    if (!changed.length) throw conflict();
    return;
  }
  if (keyMode(key) === "test" && input.areaCode !== 41)
    throw new SalvyError("Use o DDD 41 no ambiente de teste.");
  if (!(await getAreaCodes(key)).includes(input.areaCode))
    throw new SalvyError(
      "Este DDD não está mais disponível. Atualize os números.",
    );
  const claim = randomUUID();
  const claimed = await getDb()
    .update(connection)
    .set({
      revision: claim,
      pending: {
        name: input.name,
        areaCode: input.areaCode,
        started: Date.now(),
      },
    })
    .where(
      scoped(
        connection.organizationId,
        org,
        eq(connection.revision, revision),
        isNull(connection.pending),
      ),
    )
    .returning({ revision: connection.revision });
  if (!claimed.length) throw conflict();
  try {
    const created = await createNumber(key, input.areaCode, input.name);
    await clearClaim(org, claim);
    return created;
  } catch (e) {
    if (e instanceof SalvyError && !e.uncertain) await clearClaim(org, claim);
    throw e;
  }
}

async function clearClaim(org: string, revision: string) {
  const updated = await getDb()
    .update(connection)
    .set({ pending: null, revision: randomUUID() })
    .where(where(org, revision))
    .returning({ revision: connection.revision });
  if (!updated.length) throw conflict();
}

export async function finish(
  org: string,
  revision: string,
  disconnect: boolean,
) {
  const row = await load(org, revision);
  if (!row) throw conflict();
  if (row.pending && Date.now() - row.pending.started < 30000)
    throw new SalvyError(
      "Aguarde 30 segundos enquanto a Salvy processa o pedido.",
    );
  if (!disconnect && row.pending) return clearClaim(org, revision);
  if (row.pending || !disconnect) throw conflict();
  const removed = await getDb()
    .delete(connection)
    .where(where(org, revision))
    .returning({ revision: connection.revision });
  if (!removed.length) throw conflict();
}
