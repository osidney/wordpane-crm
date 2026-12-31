import { getSql } from "@/lib/db";
import { encryptSecret, decryptSecret } from "@/lib/crypto";
import { cityCode } from "@/lib/fiscal-cities";
import { readProfile } from "@/server/asaas/profile";
import { type Config, config, FiscalError } from "./provider";
import { type Signer, openA1, testIdentity } from "./a1";
import { audit, lockModule } from "./national-settings";
import { lockInterPayment } from "./inter";
import {
  issueSefin,
  querySefin,
  cancelSefin,
  validateDps,
  dpsId,
  type SefinDps,
  type SefinResult,
} from "./sefin";
import { nationalDocument } from "./national-document";

type Action = "issue" | "cancel" | "verify" | "status";
type Sealed = { cipher: string; iv: string; tag: string };
type FileRow = {
  id: string;
  state: string;
  environment: Config["environment"];
  remote_id: string | null;
  document_cipher: string | null;
  document_iv: string;
  document_tag: string;
};
type Note = FileRow & {
  payment_ref: string;
  config: Config;
  contact_id: string;
  amount: number;
  title: string;
  competence: string;
  replaces_id: string | null;
  replacement_reason: string | null;
  issuer_test: string | null;
  dps_id: string | null;
  request_cipher: string;
  request_iv: string;
  request_tag: string;
  revision: string;
};
type DocumentData = { xml: string; eventXml?: string };

// Keep an immutable snapshot for reconciliation even when the contact is later edited.
function seal<T>(org: string, id: string, kind: string, data: T) {
  return encryptSecret(JSON.stringify({ org, id, kind, data }));
}
function read<T>(org: string, id: string, kind: string, sealed: Sealed): T {
  try {
    const v = JSON.parse(decryptSecret(sealed));
    if (v.org !== org || v.id !== id || v.kind !== kind || !v.data)
      throw new Error();
    return v.data as T;
  } catch {
    throw new FiscalError("Não foi possível conferir o documento desta nota.");
  }
}
function documentData(org: string, row: FileRow) {
  if (!row.document_cipher) return null;
  return read<DocumentData>(org, row.id, "document", {
    cipher: row.document_cipher,
    iv: row.document_iv,
    tag: row.document_tag,
  });
}

export async function nationalFile(
  org: string,
  id: string,
  contactId: string | null,
  format: "xml" | "pdf",
) {
  const [row] = await getSql()<
    FileRow[]
  >`select id,state,environment,remote_id,document_cipher,document_iv,document_tag
    from fiscal_invoice where organization_id=${org} and id=${id} and provider='nacional'
    and state in ('issued','replaced','cancelled','cancelling') and
    (${contactId}::text is null or (contact_id=${contactId} and environment='production'))`;
  if (!row?.remote_id) return null;
  try {
    const data = documentData(org, row);
    if (!data?.xml) throw new Error();
    return await nationalDocument(
      data.xml,
      format,
      row.environment,
      row.state,
      row.remote_id,
    );
  } catch {
    return new Response("Arquivo fiscal indisponível.", {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }
}

async function customer(
  org: string,
  contactId: string,
): Promise<SefinDps["customer"]> {
  const p = await readProfile(org, contactId);
  if (!p)
    throw new FiscalError(
      "Complete o cadastro de cobrança do contato antes de continuar.",
    );
  const municipality = cityCode(p.city, p.state);
  if (!municipality)
    throw new FiscalError(
      "Confira o município e a UF do contato no cadastro de cobrança.",
    );
  const {
    cpfCnpj,
    name,
    address,
    addressNumber,
    complement,
    postalCode,
    province,
  } = p;
  return {
    cpfCnpj,
    name,
    address,
    addressNumber,
    complement,
    postalCode,
    province,
    municipality,
  };
}

async function claim(
  org: string,
  id: string,
  revision: string,
  action: Action,
  actor: string,
  profile?: SefinDps["customer"],
) {
  return getSql().begin(async (tx) => {
    await lockModule(tx, org);
    const [row] = await tx<
      Note[]
    >`select *,competence::text as competence,updated_at::text revision from fiscal_invoice
      where organization_id=${org} and id=${id} and provider='nacional' and updated_at::text=${revision} and (state<>'cancelling' or operation_started_at < now()-interval '1 minute') for update`;
    if (
      !row ||
      (profile && row.state !== "review") ||
      (action === "cancel" && row.state !== "issued") ||
      (action === "status" &&
        !["issued", "cancelling", "unknown"].includes(row.state))
    )
      throw new FiscalError("A situação da nota mudou. Atualize a página.");
    const c = config.parse(row.config);
    const issuer = c.national;
    if (
      !issuer ||
      c.provider !== "nacional" ||
      c.environment !== row.environment
    )
      throw new FiscalError("Confira os dados fiscais da nota.");
    const [pref] =
      await tx`select config from fiscal_preferences where organization_id=${org} for update`;
    const active = config.parse(pref?.config);
    if (
      (action !== "status" || actor!=="system") &&
      (active.provider !== "nacional" ||
        active.environment !== c.environment ||
        active.national?.cnpj !== issuer.cnpj ||
        (profile && testIdentity(active, "") !== testIdentity(c, "")) ||
        (actor === "system" && !active.automatic))
    )
      throw new FiscalError(
        "Confira o ambiente, o serviço e o emitente. Atualize os dados do rascunho.",
      );
    if (actor === "system" && action === "issue") {
      const [eligible] = await tx`select 1 from fiscal_invoice f
        join commerce_bill b on b.organization_id=f.organization_id and b.environment=f.environment and b.payment_id=f.payment_ref
        join fiscal_preferences p on p.organization_id=f.organization_id
        where f.organization_id=${org} and f.id=${id} and f.contract_id is not null and b.first_paid_at>=p.automatic_since
          and b.status in ('RECEIVED','CONFIRMED','RECEIVED_IN_CASH') and b.amount=f.amount for share of b`;
      if (!eligible)
        throw new FiscalError(
          "Revise cobranças anteriores à ativação da emissão automática.",
        );
    }
    const local = process.env.WORDPANE_LOCAL_SIMULATOR === "1";
    if (local && (action !== "verify" || c.environment !== "sandbox"))
      throw new FiscalError(
        "O simulador local permite apenas a revisão dos dados.",
      );
    const [signer] = await tx<
      Signer[]
    >`select * from fiscal_signer where organization_id=${org} for update`;
    const access = local ? null : openA1(org, signer, c);
    if (
      !local &&
      c.environment === "production" &&
      action !== "status" &&
      (!signer || signer.tested !== testIdentity(active, signer.fingerprint))
    )
      throw new FiscalError(
        "Conclua a homologação do emissor antes de operar em produção.",
      );
    let input: SefinDps;
    if (profile) {
      let substituteKey: string | undefined;
      let paymentRef = row.payment_ref;
      if (row.replaces_id) {
        const [old] =
          await tx<Pick<Note, "payment_ref" | "remote_id">[]>`select payment_ref,remote_id from fiscal_invoice where organization_id=${org} and id=${row.replaces_id}
          and contact_id=${row.contact_id} and provider='nacional' and environment=${c.environment} and state='issued' for update`;
        if (!old?.remote_id)
          throw new FiscalError(
            "A nota original não está disponível para substituição.",
          );
        substituteKey = old.remote_id;
        paymentRef = old.payment_ref;
      }
      if (paymentRef.startsWith("inter:"))
        await lockInterPayment(tx, org, paymentRef, c.environment, row.contact_id, row.amount, profile.cpfCnpj);
      // The validation preview never advances the counter. Claim and reservation commit together.
      const [seq] =
        await tx`select next_number::text as n from fiscal_dps_counter where organization_id=${org}
        and environment=${c.environment} and cnpj=${issuer.cnpj} and series=${issuer.series} for update`;
      if (!seq || seq.n.length > 15)
        throw new FiscalError("Configure uma série com numeração disponível.");
      input = validateDps({
        issuer,
        number: seq.n,
        competence: row.competence,
        code: c.code,
        description: row.title,
        amount: row.amount,
        customer: profile,
        substituteKey,
        substituteReason: row.replacement_reason ?? undefined,
      });
      if (action === "issue" && signer) {
        await tx`update fiscal_dps_counter set next_number=next_number+1 where organization_id=${org}
          and environment=${c.environment} and cnpj=${issuer.cnpj} and series=${issuer.series}`;
        const request = seal(org, id, "request", input);
        row.issuer_test = testIdentity(c, signer.fingerprint);
        row.dps_id = dpsId(input);
        await tx`update fiscal_invoice set dps_id=${row.dps_id},request_cipher=${request.cipher},request_iv=${request.iv},
          request_tag=${request.tag},issuer_test=${row.issuer_test} where organization_id=${org} and id=${id}`;
      }
    } else {
      input = read<SefinDps>(org, id, "request", {
        cipher: row.request_cipher,
        iv: row.request_iv,
        tag: row.request_tag,
      });
      if (dpsId(input) !== row.dps_id || input.issuer.cnpj !== issuer.cnpj)
        throw new FiscalError("Confira a identificação do prestador e da DPS.");
      if (action === "cancel") {
        const [replacement] =
          await tx`select 1 from fiscal_invoice where organization_id=${org} and replaces_id=${id}
          and state not in ('discarded','cancelled')`;
        if (!row.remote_id || replacement)
          throw new FiscalError(
            "Verifique a chave e se existe uma substituição em curso.",
          );
      }
    }
    if (action === "issue" || action === "cancel") {
      row.state = action === "issue" ? "sending" : "cancelling";
      const [claim] =
        await tx`update fiscal_invoice set state=${row.state},reason=null,operation_started_at=now(),updated_at=clock_timestamp()
        where organization_id=${org} and id=${id} returning updated_at::text revision`;
      row.revision = claim!.revision;
    }
    if (action !== "status")
      await audit(tx, org, actor, action, c.environment, id, row.state);
    return { access, row, input };
  });
}

async function reconcile(
  org: string,
  row: Note,
  action: Action,
  actor: string,
  data: SefinResult,
) {
  const { id, environment } = row;
  let state: string = data.state;
  let reason = data.reason;
  if (action === "status") {
    if (state === "unknown" || state === "error") state = row.state;
    if (row.state === "cancelling" && data.state === "issued") {
      state = "cancelling";
      reason = "O emissor ainda não confirmou o cancelamento.";
    }
  }
  const existing = documentData(org, row);
  const xml = existing?.xml ?? data.xml;
  if (
    ["issued", "cancelled"].includes(state) &&
    (!xml || !(row.remote_id ?? data.remote))
  )
    throw new FiscalError("Documento sem confirmação do emissor.");
  const document =
    xml && (!existing || data.eventXml)
      ? seal(org, id, "document", {
          xml,
          eventXml: data.eventXml ?? existing?.eventXml,
        })
      : null;
  await getSql().begin(async (tx) => {
    const [saved] =
      await tx`update fiscal_invoice set state=${state},reason=${reason},updated_at=clock_timestamp(),
      remote_id=coalesce(remote_id,${data.remote}),number=coalesce(number,${data.number}),
      document_cipher=coalesce(${document?.cipher ?? null},document_cipher),document_iv=coalesce(${document?.iv ?? null},document_iv),
      document_tag=coalesce(${document?.tag ?? null},document_tag)
      where organization_id=${org} and id=${id} and state=${row.state} and updated_at::text=${row.revision} returning id`;
    if (!saved) return;
    if (actor !== "system" || row.state !== state)
      await audit(tx, org, actor, action, environment, id, state);
    if (
      data.state === "issued" &&
      data.xml &&
      ["sending", "unknown"].includes(row.state)
    ) {
      if (row.replaces_id) {
        await tx`update fiscal_invoice set state='replaced',updated_at=clock_timestamp()
          where organization_id=${org} and id=${row.replaces_id} and state in ('issued','cancelled')`;
        await audit(
          tx,
          org,
          actor,
          "replace",
          environment,
          row.replaces_id,
          "replaced",
        );
      }
      if (environment === "sandbox" && row.issuer_test) {
        const [s] =
          await tx`select fingerprint from fiscal_signer where organization_id=${org} for update`;
        if (s && testIdentity(row.config, s.fingerprint) === row.issuer_test)
          await tx`update fiscal_signer set tested=${row.issuer_test} where organization_id=${org}`;
      }
    }
  });
}
export async function operateNational(
  org: string,
  note: { id: string; revision: string; contact_id: string },
  action: Action,
  actor: string,
  reason?: string,
) {
  if (
    action === "cancel" &&
    (!reason ||
      reason.trim().replace(/\s+/g, " ").length < 15 ||
      reason.length > 255)
  )
    throw new FiscalError(
      "Informe o motivo do cancelamento em 15 a 255 caracteres.",
    );
  const profile =
    action === "verify" || action === "issue"
      ? await customer(org, note.contact_id)
      : undefined;
  const { access, row, input } = await claim(
    org,
    note.id,
    note.revision,
    action,
    actor,
    profile,
  );
  if (!access || action === "verify") return;
  let data: SefinResult;
  try {
    data =
      action === "issue"
        ? await issueSefin(access, input)
        : action === "cancel"
          ? await cancelSefin(
              access,
              row.remote_id!,
              input.issuer.cnpj,
              reason!,
            )
          : await querySefin(access, row.remote_id ?? row.dps_id!, input);
  } catch (error) {
    // FiscalError is a local preflight failure. Any other interruption can mean
    // the authority already received the document. Never replay that POST.
    const local = error instanceof FiscalError;
    data = {
      state:
        action === "cancel"
          ? local
            ? "issued"
            : "cancelling"
          : local
            ? "error"
            : "unknown",
      reason: local
        ? error.message
        : "Sem confirmação da SEFIN. Consulte a situação da nota.",
      remote: null,
      number: null,
      xml: null,
    };
  }
  await reconcile(org, row, action, actor, data);
  if (data.reason) throw new FiscalError(data.reason);
}
