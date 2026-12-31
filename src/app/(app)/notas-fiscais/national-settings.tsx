"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { Check, FileKey2, ShieldCheck, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { validCnpj } from "@/lib/contact-lookup";
import { cityCode, fiscalCities } from "@/lib/fiscal-cities";
import type { Config } from "@/server/fiscal/provider";
import { manage } from "./actions";
import styles from "./fiscal.module.css";

export type Certificate = { cnpj: string; expiresAt: string; tested: boolean; days: number };

type Props = {
  config: Config | null;
  certificate?: Certificate | null;
  company?: { cnpj: string; name: string };
  local: boolean;
  preparing: boolean;
  inter?: string;
};

const simplify = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
const cities = Object.entries(fiscalCities).map(([code, label]) => ({ code, label, search: simplify(label) }));

function municipalityCode(value: string) {
  const city = value.trim();
  const match = city.match(/^(.+)\s*-\s*([a-z]{2})$/i);
  if (match) return cityCode(match[1]!, match[2]!);
  return /^\d{7}$/.test(city) && fiscalCities[city] ? city : "";
}

function Municipality({ initial }: { initial?: string }) {
  const [city, setCity] = useState(initial ? fiscalCities[initial] ?? initial : "");
  const code = municipalityCode(city);
  const q = simplify(city);
  const options = q.length < 2 || code ? [] : cities.filter((item) => item.search.includes(q) || item.code.startsWith(q)).slice(0, 25);
  return (
    <label>
      Município do prestador
      <input
        type="text" list="fiscal-municipios" required autoComplete="off"
        placeholder="Cidade - UF ou código IBGE" value={city} maxLength={90}
        onChange={(e) => {
          e.target.setCustomValidity(municipalityCode(e.target.value) ? "" : "Selecione uma cidade da lista ou informe o código IBGE de 7 dígitos.");
          setCity(e.target.value);
        }}
      />
      <datalist id="fiscal-municipios">
        {options.map((item) => <option key={item.code} value={item.label}>IBGE {item.code}</option>)}
      </datalist>
      <input type="hidden" name="municipality" value={code || ""} />
      <small>{code ? fiscalCities[code] + " · IBGE " + code : "Escolha a cidade na lista ou digite os 7 dígitos."}</small>
    </label>
  );
}

function Save({ preparing }: { preparing: boolean }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending}>
      <Check size={16} aria-hidden />
      {pending ? "Validando dados…" : preparing ? "Salvar e continuar" : "Salvar configuração"}
    </Button>
  );
}

export function NationalSettings({ config, certificate, company, local, preparing, inter }: Props) {
  const national = config?.national;
  const [regime, setRegime] = useState(national?.regime ?? "");
  const [cnpj, setCnpj] = useState(national?.cnpj ?? certificate?.cnpj ?? company?.cnpj ?? "");
  const [replace, setReplace] = useState(false);
  const [changed, setChanged] = useState(false);
  const [production, setProduction] = useState(config?.environment === "production");
  const [mode, setMode] = useState(config?.manualOnly ? "manual" : config?.automatic ? "automatic" : "review");
  const upload = !local && (replace || !certificate || certificate.days <= 0 || certificate.cnpj !== cnpj);
  const tested = !!certificate?.tested && !local && !upload && !changed;
  const live = production && tested;
  const simple = regime === "simples";

  return (
    <form action={manage} className={styles.duo}>
      <input type="hidden" name="action" value="config" />
      <input type="hidden" name="provider" value="nacional" />
      {preparing && <input type="hidden" name="prepare" value="nova" />}
      {inter && <input type="hidden" name="inter" value={inter} />}
      <div className={styles.stack} onChange={(e) => {
        if (e.target instanceof HTMLInputElement && ["service", "nextNumber"].includes(e.target.name)) return;
        setChanged(true);
        setProduction(false);
        if (mode === "automatic") setMode("review");
      }}>
        <section className={styles.panel}>
          <h3 className={styles.section}><span className={styles.step}>1</span> Empresa prestadora</h3>
          <div className={styles.body}>
            <small>Para serviços tributados no município da empresa, sem retenção de ISS. Serviços que exigem dados de obra ou evento precisam ser emitidos pelo portal. Confirme o enquadramento e os códigos com sua contabilidade.</small>
            <div className={styles.columns}>
              <label>
                CNPJ do prestador
                <input
                  required inputMode="numeric" name="cnpj" pattern="[0-9]{14}" placeholder="14 dígitos"
                  value={cnpj} onChange={(e) => {
                    const next = e.target.value.replace(/[./\s-]/g, "");
                    e.target.setCustomValidity(validCnpj(next) ? "" : "Confira o CNPJ do prestador.");
                    setCnpj(next);
                  }}
                />
                <small>{company?.cnpj === cnpj && company.name ? company.name : "O certificado deve corresponder ao CNPJ."}</small>
              </label>
              <Municipality initial={national?.municipality} />
            </div>
            <div className={styles.columns}>
              <label>
                Regime tributário
                <select required name="regime" value={regime} onChange={(e) => setRegime(e.target.value === "simples" ? "simples" : e.target.value === "mei" ? "mei" : "")}>
                  <option value="">Selecione o regime</option>
                  <option value="mei">MEI</option>
                  <option value="simples">Simples Nacional · tributação integral</option>
                </select>
              </label>
              <label>
                Inscrição municipal
                <input name="registration" maxLength={15} placeholder="Se exigida pelo município" defaultValue={national?.registration} />
              </label>
            </div>
          </div>
        </section>
        <section className={styles.panel}>
          <h3 className={styles.section}><span className={styles.step}>2</span> Certificado digital A1</h3>
          <div className={styles.body}>
            {local ? <small>O envio de certificados está desabilitado na demonstração.</small> : (
              <>
                {certificate && (
                  <div className={certificate.days <= 30 ? styles.warning : styles.success}>
                    <strong className={styles.row}><FileKey2 size={16} aria-hidden /> CNPJ {certificate.cnpj}</strong>
                    {certificate.days <= 0 ? "Certificado vencido. Substitua o arquivo." : "Válido até " + new Date(certificate.expiresAt).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) + (certificate.days <= 30 ? ". Programe a renovação." : "")}
                  </div>
                )}
                {certificate && certificate.days > 0 && certificate.cnpj === cnpj && (
                  <label>
                    <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
                    Substituir o certificado e repetir a homologação
                  </label>
                )}
                {upload && (
                  <>
                    <label>
                      Arquivo A1 (.pfx ou .p12) · até 256 KB
                      <input type="file" name="certificate" accept=".pfx,.p12" required onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.setCustomValidity(file && (!/\.(pfx|p12)$/i.test(file.name) || file.size > 256 * 1024 || !file.size)
                          ? "Escolha um arquivo .pfx ou .p12 de até 256 KB." : "");
                      }} />
                    </label>
                    <label>
                      Senha do certificado
                      <input type="password" autoComplete="new-password" name="password" maxLength={512} required />
                    </label>
                  </>
                )}
              </>
            )}
          </div>
        </section>
        <section className={styles.panel}>
          <h3 className={styles.section}><span className={styles.step}>3</span> Serviço e numeração</h3>
          <div className={styles.body}>
            <div className={styles.columns}>
              <label>
                Nome do serviço
                <input required name="service" minLength={2} maxLength={150} defaultValue={config?.service} />
              </label>
              <label>
                Código de tributação nacional
                <input required name="code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} placeholder="6 dígitos" defaultValue={config?.code} />
              </label>
            </div>
            {simple && (
              <div className={styles.columns}>
                <label>
                  Código municipal do serviço
                  <input inputMode="numeric" pattern="[0-9]{3}" maxLength={3} name="municipalCode" placeholder="Opcional · 3 dígitos" defaultValue={national?.municipalCode} />
                </label>
                <label>
                  Total aproximado de tributos (%)
                  <input required type="number" inputMode="decimal" min="0" max="99.99" step="0.01" name="totalRate" defaultValue={national?.totalRate} />
                </label>
              </div>
            )}
            <div className={styles.columns}>
              <label>
                Série da DPS
                <input name="series" required type="number" inputMode="numeric" min="1" max="49999" placeholder="1 a 49999" defaultValue={national?.series} />
              </label>
              <label>
                Próximo número da DPS
                <input type="number" inputMode="numeric" name="nextNumber" min="1" max="999999999999999" placeholder="Automático" />
              </label>
            </div>
            <small>Reserve uma série exclusiva para as declarações de prestação de serviços (DPS) do CRM. Se já utilizou essa série neste ambiente, informe o próximo número livre. Homologação e produção têm contagens independentes.</small>
          </div>
        </section>
      </div>
      <aside className={styles.panel + " " + styles.review}>
        <h3 className={styles.section}><span className={styles.step}>4</span> Revisão e ativação</h3>
        <div className={styles.body}>
          <label>
            Ambiente
            <select name="environment" value={live ? "production" : "sandbox"} onChange={(e) => {
              setProduction(e.target.value === "production");
              if (mode === "automatic") setMode("review");
            }}>
              <option value="sandbox">Homologação · sem valor fiscal</option>
              {tested && <option value="production">Produção · notas reais</option>}
            </select>
          </label>
          <div role="status" className={live || changed && certificate?.tested ? styles.warning : styles.success}>
            <strong className={styles.row}><ShieldCheck size={16} aria-hidden /> {local ? "Demonstração" : live ? "Emissão real" : tested ? "Homologação concluída" : "Homologação necessária"}</strong>
            {local ? "Use dados fictícios. A demonstração não libera a produção."
              : live ? "As notas autorizadas neste ambiente terão valor fiscal."
              : tested ? "Selecione Produção e confirme para habilitar a emissão real."
              : "Salve, crie uma nota de teste e solicite a emissão em homologação. Após a autorização, volte aqui para habilitar a produção."}
            {changed && certificate?.tested && " A alteração dos dados exige nova homologação."}
          </div>
          <label>
            Após o pagamento de contratos
            <select value={!live && mode === "automatic" ? "review" : mode} onChange={(e) => setMode(e.target.value)}>
              <option value="manual">Manual · não criar rascunhos</option>
              <option value="review">Supervisionado · revisar antes de emitir</option>
              {live && <option value="automatic">Automático · emitir após pagamento</option>}
            </select>
          </label>
          {mode === "manual" ? (
            <input type="hidden" name="manualOnly" value="on" />
          ) : live && mode === "automatic" ? (
            <>
              <input type="hidden" name="automatic" value="on" />
              <small>Somente contratos elegíveis sem revisão obrigatória poderão gerar notas automaticamente.</small>
            </>
          ) : <small>Os contratos elegíveis geram rascunhos para sua equipe revisar.</small>}
          {live && (
            <label className={styles.warning} key={mode}>
              <input type="checkbox" required name="confirm" />
              Confirmo os dados e autorizo a emissão {mode === "automatic" ? "automática " : ""}em produção.
            </label>
          )}
          {!live && !local && config?.environment === "production" && (
            <label className={styles.warning}>
              <input type="checkbox" required />
              Confirmo que as emissões reais ficarão pausadas até a reativação da produção.
            </label>
          )}
          <Save preparing={preparing} />
        </div>
      </aside>
    </form>
  );
}

export function RemoveCertificate({ certificate }: { certificate: Certificate }) {
  return (
    <details className={styles.technical}>
      <summary>Remover certificado A1</summary>
      <form action={manage} className={styles.stack}>
        <input type="hidden" name="action" value="removeCertificate" />
        <label className={styles.warning + " " + styles.consent}>
          <input type="checkbox" required name="confirm" />
          Confirmo a remoção do certificado do CNPJ {certificate.cnpj}. A emissão nacional ficará indisponível até a configuração de um novo certificado.
        </label>
        <div className={styles.actions}><Button variant="destructive"><Trash2 size={16} aria-hidden /> Remover certificado</Button></div>
      </form>
    </details>
  );
}
