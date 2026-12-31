import Link from "next/link";
import { useState, type FormEvent } from "react";
import {
  Cable, Check, CircleCheck, FileKey2, KeyRound, Landmark, LockKeyhole, Settings2, Unplug, Webhook,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { formFieldClass } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import type { InterConnectionView, InterEnvironment } from "@/lib/inter";
import { Alert, dateLabel, environmentLabel, problem, request } from "./shared";
import s from "./inter.module.css";

const endpoint = "/api/settings/inter";
const webhookLabels = {
  active: "Ativo",
  missing: "Não registrado",
  other: "Outro endereço em uso",
  unknown: "A verificar",
};

async function pem(data: FormData, field: string, limit: number) {
  const file = data.get(field);
  if (!(file instanceof File) || !file.size || file.size > limit)
    throw new Error("Confira o certificado e a chave do Inter. Use arquivos em formato PEM dentro dos limites indicados.");
  const text = (await file.text()).trim();
  const prefix = field === "certificate" ? /^-----BEGIN CERTIFICATE-----/ : /^-----BEGIN (RSA |EC )?PRIVATE KEY-----/;
  if (!prefix.test(text)) throw new Error("Use o certificado .crt e a chave .key da integração Inter em formato PEM.");
  return text;
}

export function InterSettings({ connection, onChange, onSaved }: {
  connection: InterConnectionView | null;
  onChange: () => void;
  onSaved: () => void;
}) {
  const [environment, setEnvironment] = useState<InterEnvironment>(connection?.environment ?? "sandbox");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [tested, setTested] = useState("");
  const [confirm, setConfirm] = useState<"disconnect" | "webhook" | null>(null);
  const [actionError, setActionError] = useState("");
  const production = environment === "production";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "save" ? "save" : "test";
    const data = new FormData(form);
    setError("");
    setTested("");
    if (action === "save" && production && !data.has("authorized")) {
      setError("Confirme que deseja usar a conta em produção.");
      return;
    }
    setBusy(action);
    try {
      const [certificate, privateKey] = await Promise.all([
        pem(data, "certificate", 32_000),
        pem(data, "privateKey", 24_000),
      ]);
      const response = await request<{ ok: true; certExpiresAt: string }>(endpoint, {
        action, environment, certificate, privateKey,
        account: data.get("account"), clientId: data.get("clientId"), clientSecret: data.get("clientSecret"),
      });
      if (action === "save") {
        form.reset();
        onSaved();
      } else setTested(response.certExpiresAt);
    } catch (err) {
      setError(problem(err));
    } finally {
      setBusy("");
    }
  }

  async function apply() {
    if (busy || !confirm) return;
    setBusy(confirm);
    setActionError("");
    try {
      await request(endpoint, { action: confirm });
      setConfirm(null);
      onChange();
    } catch (err) {
      setActionError(problem(err));
    } finally {
      setBusy("");
    }
  }

  return (
    <div className={s.setup}>
      <Card>
        <h2 className={s.section}><KeyRound size={18} aria-hidden />Credenciais da integração</h2>
        <form onSubmit={submit} method="post" autoComplete="off" className={s.pad}
          onChange={() => { setTested(""); setError(""); }}>
          <fieldset disabled={!!busy} className={s.stack}>
            <p className={s.muted}>No Inter Empresas, crie uma integração com permissões de leitura e emissão de cobranças. Preencha todos os dados ao conectar ou renovar o certificado.</p>
            <div className={s.fields}>
              <label>Ambiente
                <select className={formFieldClass} value={environment}
                  onChange={(e) => setEnvironment(e.target.value === "production" ? "production" : "sandbox")}>
                  <option value="sandbox">Sandbox · testes</option>
                  <option value="production">Produção · cobranças reais</option>
                </select>
              </label>
              <label>Conta corrente (opcional)
                <Input name="account" inputMode="numeric" pattern="[1-9][0-9]{0,19}" maxLength={20}
                  title="Inclua o dígito, sem zeros à esquerda." placeholder="Com dígito e sem zeros à esquerda" />
              </label>
              <label>Client ID
                <Input name="clientId" required maxLength={256} autoComplete="off" spellCheck={false}
                  placeholder="Identificador da aplicação" />
              </label>
              <label>Client Secret
                <Input name="clientSecret" type="password" required maxLength={512}
                  autoComplete="new-password" placeholder="Segredo da aplicação" />
              </label>
            </div>
            <h3 className={s.subtitle}><FileKey2 size={16} aria-hidden />Certificado do Inter</h3>
            <div className={s.fields}>
              <label>Certificado (.crt)
                <input name="certificate" className={s.upload} type="file" accept=".crt,.pem" required />
              </label>
              <label>Chave privada (.key)
                <input name="privateKey" className={s.upload} type="file" accept=".key,.pem" required />
              </label>
            </div>
            <p className={s.muted}>Arquivos PEM de até 32 KB e 24 KB, respectivamente. O certificado A1 da NFS-e é configurado em Notas fiscais.</p>
            <p className={s.notice}><LockKeyhole size={16} aria-hidden />As credenciais são armazenadas de forma criptografada. O teste de conexão não salva os dados nem emite cobranças.</p>
            {production && <label className={s.consent}>
              <input name="authorized" type="checkbox" />
              Confirmo que esta conta será usada para emitir cobranças reais.
            </label>}
          </fieldset>
          {tested && <p role="status" className={s.notice}>
            <CircleCheck size={16} aria-hidden />Conexão validada. Certificado válido até {dateLabel(tested)}. Salve para usar esta conta.
          </p>}
          <Alert message={error} />
          <div className={s.actions}>
            <Button type="submit" value="test" variant="outline" disabled={!!busy}>
              <Cable size={16} aria-hidden />{busy === "test" ? "Testando…" : "Testar conexão"}
            </Button>
            <Button type="submit" value="save" disabled={!!busy}>
              <Check size={16} aria-hidden />{busy === "save" ? "Salvando…" : "Salvar conexão"}
            </Button>
          </div>
        </form>
      </Card>
      <aside className={s.stack}>
        <Card>
          <h2 className={s.section}><Landmark size={18} aria-hidden />Conta vinculada</h2>
          <div className={s.pad}>
            {connection ? <>
              <dl className={s.facts}>
                <div><dt>Ambiente</dt><dd>{environmentLabel(connection.environment, false)}</dd></div>
                <div><dt>Conta</dt><dd>{connection.accountEnd ? "Final " + connection.accountEnd : "Padrão da aplicação"}</dd></div>
                <div><dt>Certificado até</dt><dd>{dateLabel(connection.certExpiresAt)}</dd></div>
              </dl>
              <div>
                <Button type="button" variant="outline" disabled={!!busy}
                  onClick={() => { setActionError(""); setConfirm("disconnect"); }}>
                  <Unplug size={16} aria-hidden />Desconectar conta
                </Button>
              </div>
            </> : <p className={s.muted}>Nenhuma conta conectada. Use o Sandbox para validar a configuração antes de ativar a produção.</p>}
          </div>
        </Card>
        <Card>
          <h2 className={s.section}><Webhook size={18} aria-hidden />Baixa automática</h2>
          <div className={s.pad}>
            {connection && <Badge variant={connection.webhook === "active" ? "success" : "warning"} className="w-fit">
              Webhook · {webhookLabels[connection.webhook]}
            </Badge>}
            <p className={s.muted}>O webhook avisa o CRM quando o banco atualiza uma cobrança. O CRM confere o pagamento com o Inter antes de registrar a baixa.</p>
            {connection?.webhook === "other" && <p className={s.warning}>Outra integração já recebe os avisos. O endereço existente será preservado.</p>}
            {connection && (connection.webhook === "missing" || connection.webhook === "unknown") && (
              <div>
                <Button type="button" variant="outline" disabled={!!busy}
                  onClick={() => { setActionError(""); setConfirm("webhook"); }}>Registrar webhook</Button>
              </div>
            )}
          </div>
        </Card>
        <Link href="/settings/modules/inter" className={s.settingsLink}>
          <Settings2 size={16} aria-hidden />Configurações do módulo
        </Link>
      </aside>
      {confirm && (
        <CrmDialog
          icon={confirm === "webhook" ? Webhook : Unplug}
          title={confirm === "webhook" ? "Registrar webhook no Inter?" : "Desconectar a conta ativa?"}
          confirmation={confirm === "webhook" ? "info" : "danger"}
          busy={!!busy}
          onClose={() => setConfirm(null)}
          footer={<>
            <Button type="button" variant="outline" onClick={() => setConfirm(null)} disabled={!!busy}>Cancelar</Button>
            <Button type="button" variant={confirm === "webhook" ? "default" : "destructive"}
              onClick={apply} disabled={!!busy}>
              {busy ? "Processando…" : confirm === "webhook" ? "Registrar webhook" : "Desconectar"}
            </Button>
          </>}
        >
          <p>{confirm === "webhook"
            ? "O CRM registrará o endereço de notificações desta empresa na conta ativa do Inter. Se já houver outro endereço, ele será mantido."
            : "As credenciais da conta ativa serão removidas do CRM. Para emitir novas cobranças, você precisará configurar a conexão novamente."}</p>
          <Alert message={actionError} />
        </CrmDialog>
      )}
    </div>
  );
}
