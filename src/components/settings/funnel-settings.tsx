"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ChartNoAxesCombined, Kanban, Plus, Star, Target, Workflow } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import type { FunnelView } from "@/server/funnels/settings";
import { RenameFunnel } from "@/components/pipeline/rename-funnel";
import { FunnelAiSettings } from "./funnel-ai-settings";
import { CustomizationHeading } from "./customization-heading";
import styles from "./customization.module.css";

type Stage = { id: string; name: string; funnel_id: string };

export function FunnelSettings({ funnels, stages }: { funnels: FunnelView[]; stages: Stage[] }) {
  const router = useRouter();
  const [selected, select] = useState("principal");
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean; section: "new" | "rules" | "default" }>();
  const [busy, setBusy] = useState(false);
  const funnel = funnels.find(item => item.id === selected) ?? funnels[0];

  async function submit(event: FormEvent<HTMLFormElement>, creating: boolean) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const data = creating ? { name: fields.get("name") } : {
      ...Object.fromEntries(fields),
      id: funnel?.id,
      google: fields.has("google"),
      meta: fields.has("meta"),
    };
    setBusy(true);
    setFeedback(undefined);
    try {
      const response = await fetch("/api/settings/funnels", {
        method: creating ? "POST" : "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message || "Não foi possível salvar.");
      if (creating) {
        form.reset();
        select(result.id);
      } else {
        for (const key of ["googleKey", "metaToken"]) {
          const input = form.elements.namedItem(key);
          if (input instanceof HTMLInputElement) input.value = "";
        }
      }
      setFeedback({ text: creating ? "Funil de vendas criado." : "Configuração salva.", section: creating ? "new" : "rules" });
      router.refresh();
    } catch (error) {
      setFeedback({ text: error instanceof Error ? error.message : "Não foi possível salvar.", error: true, section: creating ? "new" : "rules" });
    } finally {
      setBusy(false);
    }
  }

  async function makeDefault() {
    if (!funnel) return;
    setBusy(true);
    setFeedback(undefined);
    try {
      const response = await fetch("/api/settings/funnels", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: funnel.id }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error?.message || "Não foi possível definir o funil de vendas principal.");
      setFeedback({ text: "Funil de vendas principal atualizado.", section: "default" });
      router.refresh();
    } catch (error) {
      setFeedback({ text: error instanceof Error ? error.message : "Não foi possível definir o funil de vendas principal.", error: true, section: "default" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.page}>
      <PageHeader variant="featured" icon={Workflow} title="Funis de vendas e conversões"
        description="Configure as etapas que registram conversões e conecte as plataformas de anúncios por funil de vendas." />
      <div className={styles.controls}>
        <section className={styles.panel}>
          <CustomizationHeading icon={Kanban} title="Funil de vendas em edição" />
          <div className={styles.body}>
            <label className={styles.field}>
              Configurar funil de vendas
              <select value={funnel?.id ?? ""} disabled={busy || !funnel}
                onChange={event => { select(event.target.value); setFeedback(undefined); }}>
                {!funnel && <option value="">Nenhum funil de vendas cadastrado</option>}
                {funnels.map(item => <option key={item.id} value={item.id}>{item.name}{item.is_default ? " · Padrão" : ""}</option>)}
              </select>
            </label>
            {funnel && <div className="flex flex-wrap items-center gap-2">
              <RenameFunnel key={funnel.id} funnel={funnel} onSaved={() => router.refresh()} />
              {funnel.is_default ? (
                <span className="inline-flex items-center gap-1.5 rounded-md bg-brand-tint px-2 py-1 text-sm font-medium text-brand-text">
                  <Star size={15} aria-hidden /> Funil de vendas padrão para novos contatos
                </span>
              ) : (
                <Button type="button" variant="outline" size="sm" disabled={busy} onClick={()=>void makeDefault()}>
                  <Star size={15} aria-hidden /> Definir como funil de vendas principal
                </Button>
              )}
            </div>}
            <p className={styles.hint}>Novos contatos sem etapa indicada entram na primeira etapa aberta do funil de vendas principal.</p>
            {feedback?.section === "default" && <Feedback text={feedback.text} error={feedback.error} />}
          </div>
        </section>
        <section className={styles.panel}>
          <CustomizationHeading icon={Plus} title="Novo funil de vendas" />
          <div className={styles.body}>
            <form className={styles.inlineForm} onSubmit={event => void submit(event,true)}>
              <label className={styles.field}>Nome do novo funil de vendas<input name="name" required maxLength={60} /></label>
              <Button type="submit" disabled={busy}><Plus size={16} aria-hidden /> Criar funil de vendas</Button>
            </form>
            {feedback?.section === "new" && <Feedback text={feedback.text} error={feedback.error} />}
          </div>
        </section>
      </div>
      {funnel && <FunnelAiSettings key={funnel.id} id={funnel.id} name={funnel.name}
        initial={{ mode:funnel.ai_mode,rules:funnel.ai_rules,acceptedStage:funnel.ai_accepted_stage }} stages={stages.filter(stage=>stage.funnel_id===funnel.id)}/>}
      {funnel && (
        <form key={funnel.id} className={styles.stack} onSubmit={event => void submit(event,false)}>
          <section className={styles.panel}>
            <CustomizationHeading icon={Target} title="Regras de conversão"
              description="Defina quando o funil de vendas registra uma qualificação e uma compra." />
            <div className={styles.body}>
              <div className={styles.fields}>
                <label className={styles.field}>Etapa de qualificação
                  <select name="qualified" defaultValue={funnel.qualified_stage ?? ""}>
                    <option value="">Sem conversão de qualificação</option>
                    {stages.filter(stage => stage.funnel_id === funnel.id).map(stage => (
                      <option key={stage.id} value={stage.id}>{stage.name}</option>
                    ))}
                  </select>
                </label>
                <label className={styles.field}>Registrar compra quando
                  <select name="trigger" defaultValue={funnel.purchase_trigger}>
                    <option value="won">A oferta for ganha</option>
                    <option value="paid">O primeiro pagamento for confirmado pelo Asaas</option>
                  </select>
                </label>
              </div>
            </div>
          </section>
          <div className={styles.controls}>
            <section className={styles.panel}>
              <CustomizationHeading icon={ChartNoAxesCombined} title="Google Ads" />
              <div className={styles.body}>
                <label className={styles.toggle}><input type="checkbox" name="google" defaultChecked={funnel.google_enabled} /> Ativar Google Ads</label>
                <NumberField name="customer" label="ID da conta Google Ads (somente números)" value={funnel.customer_id} />
                <div className={styles.fields}>
                  <NumberField name="qualification" label="ID da ação de qualificação" value={funnel.qualification_action} />
                  <NumberField name="purchase" label="ID da ação de compra" value={funnel.purchase_action} />
                </div>
                <label className={styles.field}>
                  Chave JSON da conta de serviço
                  <input type="password" name="googleKey" autoComplete="new-password"
                    aria-describedby="funnel-google-hint" placeholder={funnel.has_google ? "Chave já configurada" : undefined} />
                </label>
                <p className={styles.hint} id="funnel-google-hint">
                  Ative a Data Manager API no projeto Google Cloud e conceda à conta de serviço acesso à conta de anúncios.
                </p>
              </div>
            </section>
            <section className={styles.panel}>
              <CustomizationHeading icon={Target} title="Meta Ads" />
              <div className={styles.body}>
                <label className={styles.toggle}><input type="checkbox" name="meta" defaultChecked={funnel.meta_enabled} /> Ativar Meta Ads</label>
                <NumberField name="dataset" label="ID do conjunto de dados" value={funnel.dataset_id} />
                <NumberField name="waba" label="ID da conta WhatsApp Business para anúncios de conversa" value={funnel.waba_id} />
                <label className={styles.field}>
                  Token da API de Conversões
                  <input type="password" name="metaToken" autoComplete="new-password"
                    placeholder={funnel.has_meta ? "Token já configurado" : undefined} />
                </label>
              </div>
            </section>
          </div>
          <footer className={styles.footer}>
            {feedback?.section === "rules" && <Feedback text={feedback.text} error={feedback.error} />}
            <Button type="submit" disabled={busy}>{busy ? "Salvando…" : "Salvar regras de conversão"}</Button>
          </footer>
        </form>
      )}
    </div>
  );
}

function NumberField({ name, label, value }: { name: string; label: string; value: string | null }) {
  return <label className={styles.field}>{label}<input name={name} defaultValue={value ?? ""} inputMode="numeric" /></label>;
}

function Feedback({ text, error }: { text: string; error?: boolean }) {
  return <p role={error ? "alert" : "status"} className={error ? "text-sm text-destructive" : "text-sm text-brand-text"}>{text}</p>;
}
