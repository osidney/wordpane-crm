import type { TransactionSql } from "postgres";
import { getSql } from "@/lib/db";
import { config, type Config, FiscalError } from "./provider";
import {
  limitA1,
  openA1,
  readA1,
  sealA1,
  testIdentity,
  type Signer,
} from "./a1";

export async function lockModule(tx: TransactionSql, org: string) {
  const [active] =
    await tx`select 1 from settings_module where organization_id=${org} and module='fiscal' for update`;
  if (!active) throw new FiscalError("Ative o módulo de notas fiscais.");
}
export async function audit(
  tx: TransactionSql,
  org: string,
  actor: string,
  action: string,
  environment: string | null,
  id: string | null = null,
  state: string | null = null,
) {
  await tx`insert into fiscal_audit(organization_id,invoice_id,actor,action,environment,state)
    values(${org},${id},${actor},${action},${environment},${state})`;
}
export async function saveNational(
  org: string,
  value: Config,
  form: FormData,
  actor: string,
) {
  const c = config.parse(value);
  const issuer = c.national;
  if (c.provider !== "nacional" || !issuer)
    throw new FiscalError("Revise os dados do emitente.");
  const local = process.env.WORDPANE_LOCAL_SIMULATOR === "1";
  const live = c.environment === "production";
  const file = form.get("certificate");
  const password = form.get("password");
  const next = String(form.get("nextNumber") ?? "").trim();
  if (next && !/^[1-9]\d{0,14}$/.test(next))
    throw new FiscalError("Informe um próximo número de DPS válido.");
  if (
    local &&
    (live || password || (file && typeof file !== "string" && file.size))
  )
    throw new FiscalError(
      "Use apenas dados de homologação sem certificado no simulador.",
    );
  if (live && !form.has("confirm"))
    throw new FiscalError("Confirme a ativação de produção.");
  let certificate: ReturnType<typeof readA1> | undefined;
  if (file && typeof file !== "string" && file.size) {
    if (live)
      throw new FiscalError("Cadastre o novo A1 primeiro em homologação.");
    if (
      file.size > limitA1 ||
      !/\.(p12|pfx)$/i.test(file.name) ||
      typeof password !== "string"
    )
      throw new FiscalError(
        "Selecione um A1 .p12 ou .pfx de até 256 KB e informe a senha.",
      );
    certificate = readA1(
      Buffer.from(await file.arrayBuffer()),
      password,
      issuer.cnpj,
    );
  } else if (password)
    throw new FiscalError(
      "Para trocar a senha, selecione o arquivo do certificado.",
    );
  await getSql().begin(async (tx) => {
    await lockModule(tx, org);
    if (certificate) {
      const sealed = sealA1(org, certificate);
      await tx`insert into fiscal_signer(organization_id,cnpj,fingerprint,expires_at,credential_cipher,credential_iv,credential_tag)
        values(${org},${certificate.cnpj},${certificate.fingerprint},${certificate.expiresAt},${sealed.cipher},${sealed.iv},${sealed.tag})
        on conflict(organization_id) do update set cnpj=excluded.cnpj,fingerprint=excluded.fingerprint,
        expires_at=excluded.expires_at,credential_cipher=excluded.credential_cipher,credential_iv=excluded.credential_iv,
        credential_tag=excluded.credential_tag,tested=null`;
      await audit(tx, org, actor, "certificate", c.environment);
    }
    if (!local) {
      const [signer] = await tx<
        Signer[]
      >`select * from fiscal_signer where organization_id=${org} for update`;
      openA1(org, signer, c);
      if (
        live &&
        (!signer || signer.tested !== testIdentity(c, signer.fingerprint))
      )
        throw new FiscalError(
          "Autorize uma nota em homologação com este A1 e estes dados fiscais antes de ativar produção.",
        );
    }
    const [counter] =
      await tx`insert into fiscal_dps_counter(organization_id,environment,cnpj,series,next_number)
      values(${org},${c.environment},${issuer.cnpj},${issuer.series},${next || "1"})
      on conflict(organization_id,environment,cnpj,series) do update set next_number=greatest(fiscal_dps_counter.next_number,excluded.next_number)
      returning next_number::text n`;
    if (next && next !== counter?.n)
      throw new FiscalError(
        "A numeração desta série já avançou. Deixe o próximo número em branco para continuar.",
      );
    await tx`insert into fiscal_preferences(organization_id,config,automatic_since)
      values(${org},${JSON.stringify(c)}::text::jsonb,case when ${c.automatic} then now() end)
      on conflict(organization_id) do update set config=excluded.config, automatic_since=case
      when excluded.config=fiscal_preferences.config then fiscal_preferences.automatic_since else excluded.automatic_since end`;
    await audit(tx, org, actor, "config", c.environment);
  });
}

export async function removeCertificate(org: string, actor: string) {
  await getSql().begin(async (tx) => {
    await lockModule(tx, org);
    await tx`delete from fiscal_signer where organization_id=${org}`;
    await tx`update fiscal_preferences set config=config || '{"environment":"sandbox","automatic":false}'::jsonb,
      automatic_since=null where organization_id=${org} and config->>'provider'='nacional'`;
    await audit(tx, org, actor, "removeCertificate", null);
  });
}
