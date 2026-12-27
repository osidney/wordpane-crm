"use client";

import { agentPlaybookSections, type AgentPlaybook } from "@/lib/agent-playbook";

import { TestAsClient } from "./test-as-client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { BookOpen, Bot, ListChecks, Plus, SlidersHorizontal, Sparkles, Trash2 } from "lucide-react";
import { BrainStatusCard } from "@/components/agent/brain-status-card";
import { externalDown, type BrainStatusDto } from "@/lib/brain-status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/ui/page-header";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  HERRAMIENTAS,
  ROLES,
  type ClaveHerramienta,
} from "@/lib/agent-roles";

import type { ResponseCadence } from "@/lib/agent-response-cadence";

type Profile = {
  enabled: boolean;
  name: string;
  tone: string | null;
  instructions: string | null;
  playbook?: AgentPlaybook;
  escalationRules: string | null;
  greeting: string | null;
  responseCadence: ResponseCadence;
  /** 076 — Horas sin que el equipo escriba para que la IA vuelva sola; null = nunca. */
  reactivateAfterHours: number | null;
  /** 034 */
  role: string;
  tools: ClaveHerramienta[];
};

type KbEntry = {
  id: string;
  kind: "qa" | "block";
  question: string | null;
  answer: string | null;
  content: string | null;
};

export function AgentClient({managed=false,back}:{managed?:boolean;back?:React.ReactNode}={}) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [aiConfigured, setAiConfigured] = useState(true);
  const [aiMensaje, setAiMensaje] = useState<string | null>(null);
  const [entries, setEntries] = useState<KbEntry[]>([]);
  const [kbSize, setKbSize] = useState<{ chars: number; warnAt: number; warning: boolean } | null>(null);
  const [presetOpen, setPresetOpen] = useState(false);
  const [presetBusy, setPresetBusy] = useState(false);
  const [presetError, setPresetError] = useState(false);
  const [saved, setSaved] = useState(false);
  // 036 — Por qué no se pudo encender (409 `sin_cerebro`): el mensaje del
  // servidor, tal cual, junto al interruptor.
  const [switchError, setSwitchError] = useState<string | null>(null);
  const [agendaEnabled, setAgendaEnabled] = useState(false);
  // «Quién responde»: se refresca solo, porque la última llamada del cerebro
  // externo y su /health cambian sin que nadie toque esta pantalla.
  const [brain, setBrain] = useState<BrainStatusDto | null>(null);

  const loadBrain = useCallback(async () => {
    const b = await fetch("/api/agent/brain-status")
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    setBrain(b);
  }, []);

  const refetch = useCallback(async () => {
    const [p, kb, size] = await Promise.all([
      fetch("/api/agent/profile").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/kb").then((r) => (r.ok ? r.json() : null)),
      fetch("/api/kb/size").then((r) => (r.ok ? r.json() : null)),
      loadBrain(),
    ]).catch(() => [null, null, null]);
    if (p) {
      setProfile(p.profile);
      setAiConfigured(p.aiConfigured);
      setAiMensaje(p.aiMensaje ?? null);
      setAgendaEnabled(p.agendaEnabled === true);
    }
    if (kb) setEntries(kb.entries);
    if (size) setKbSize(size);
  }, [loadBrain]);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  useEffect(() => {
    const id = setInterval(() => void loadBrain(), 30_000);
    return () => clearInterval(id);
  }, [loadBrain]);

  if (!profile) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
        Carregando…
      </div>
    );
  }

  async function cargarPreset() {
    if (presetBusy) return;
    setPresetBusy(true);
    setPresetError(false);
    const response = await fetch("/api/agent/profile/preset", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ role: "calificador" }),
    }).catch(() => null);
    setPresetBusy(false);
    if (!response?.ok) {
      setPresetError(true);
      return;
    }
    setPresetOpen(false);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
    void refetch();
  }

  async function saveProfile(patch: Partial<Profile>): Promise<boolean> {
    const res = await fetch("/api/agent/profile", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(patch),
    }).catch(() => null);
    if (!res?.ok) {
      const data = (await res?.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      if (patch.enabled !== undefined) {
        setSwitchError(
          data?.error?.message ??
            (patch.enabled ? "Não foi possível ativar o agente." : "Não foi possível desativar o agente.")
        );
      }
      return false;
    }
    if (patch.enabled !== undefined) setSwitchError(null);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
    void refetch();
    return true;
  }

  // 036 — El interruptor solo se enciende con un agente conectado (el
  // servidor lo exige igual: 409 `sin_cerebro`). Apagarlo se puede siempre:
  // un perfil que quedó encendido sin cerebro no debe quedarse atrapado.
  const brainConnected = brain?.dispatch.active === true;
  const switchDisabled = !managed && !profile.enabled && brain !== null && !brainConnected;

  // 036 — Sin llave de IA el agente conectado no tiene con qué pensar (piensa
  // por el CRM, `/api/bot/llm`). Sin agente conectado no hace falta pedirla:
  // la bandeja manual no la usa. Con el agente caído ya lo dice la tarjeta.
  const aiCallout =
    !aiConfigured && brainConnected && brain && !externalDown(brain);

  const role = ROLES[profile.role as keyof typeof ROLES] ?? ROLES.calificador;
  const tools = HERRAMIENTAS.filter(h => !h.agenda || agendaEnabled);
  return (
    <main className="h-full overflow-y-auto bg-subtle">
    <div className="mx-auto grid wp-module-body gap-3">
      {back}
      <PageHeader
        title="Agente de IA"
        description={profile.name || role.etiqueta}
        icon={Bot}
        variant="featured"
        actions={
          <div className="flex flex-wrap items-center gap-2.5 rounded-full border bg-subtle px-3 py-1.5">
            {saved && <span role="status" className="text-xs text-success-text">Salvo</span>}
            <span className="text-sm text-text-2">{profile.enabled ? "Ativado" : "Desativado"}</span>
            <Switch
              checked={profile.enabled}
              disabled={switchDisabled}
              label="Agente ativado"
              onCheckedChange={(enabled) => void saveProfile({ enabled })}
            />
          </div>
        }
      />
      <p className="text-sm leading-6 text-text-2">
        Este interruptor controla a IA geral do CRM, incluindo o Elo. A central multicanal tem ativação própria em Agentes e segue as regras publicadas de cada canal. Ligar a IA geral não publica o rascunho.
      </p>
      {(switchError || switchDisabled) && (
        <div className="space-y-1.5 rounded-xl border bg-card px-3 py-2.5 text-sm">
          {(switchError || switchDisabled) && (
            <p role={switchError ? "alert" : undefined} className={switchError ? "text-danger-text" : "text-text-2"}>
              {switchError ?? "Conecte o agente para ativá-lo."}
            </p>
          )}
        </div>
      )}

      <nav aria-label="Configurações do agente" className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        {[
          {href:"#ferramentas",label:"Função do agente",value:role.etiqueta,icon:Bot},
          {href:"#ferramentas",label:"Ferramentas ativas",value:tools.filter(h=>profile.tools.includes(h.clave)).length+" de "+tools.length,icon:ListChecks},
          {href:"#comportamento",label:"Comportamento",value:profile.tone || "Configurar tom de voz",icon:SlidersHorizontal},
          {href:"#conhecimento",label:"Base de conhecimento",value:entries.length+" "+(entries.length===1?"registro":"registros"),icon:BookOpen}
        ].map(({href,label,value,icon:Icon})=>(
          <a key={label} href={href} className="min-w-0 rounded-xl border bg-card p-3 transition-colors hover:border-brand-soft hover:bg-background">
            <span className="flex items-center gap-2 text-xs font-semibold sm:text-sm">
              <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-brand-tint text-brand-text"><Icon size={15} aria-hidden /></span>
              {label}
            </span>
            <strong className="mt-2 block break-words text-sm font-semibold tracking-tight sm:text-base" title={String(value)}>{value}</strong>
          </a>
        ))}
      </nav>
      {brain && (
        <div>
          <BrainStatusCard status={brain} />
        </div>
      )}

      {aiCallout && (
        <div className="flex items-start gap-3 rounded-xl border border-warning-soft bg-warning-tint p-3.5">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-card text-warning-text"><Sparkles size={17} aria-hidden /></span>
          <div className="min-w-0">
            <p className="font-semibold">
              {aiMensaje ? "O agente não consegue consultar o modelo de IA" : "Configure o provedor de IA do agente"}
            </p>
            <p className="mt-0.5 text-sm text-text-2">
              {aiMensaje ?? "Escolha o provedor e o modelo e informe a chave de API. O CRM aplica as alterações sem reiniciar."}
            </p>
            <Link href="/settings/ai" className="mt-2 inline-block text-sm font-medium text-brand-text underline underline-offset-2">
              Abrir configurações de IA
            </Link>
          </div>
        </div>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <RolSection
          profile={profile}
          agendaEnabled={agendaEnabled}
          onTools={(tools) => void saveProfile({ tools })}
          onPreset={() => { setPresetError(false); setPresetOpen(true); }}
        />
        <ProfileSection profile={profile} onSave={saveProfile} />
        <KbSection entries={entries} kbSize={kbSize} onChanged={() => void refetch()} />
      </div>
      {presetOpen && (
        <ConfirmActionDialog
          title={`Carregar a função “${ROLES.calificador.etiqueta}”?`}
          icon={Sparkles}
          confirmLabel="Carregar função"
          pendingLabel="Carregando…"
          cancelLabel="Manter configuração"
          busy={presetBusy}
          error={presetError ? "Não foi possível carregar a função. Tente novamente." : null}
          onClose={() => setPresetOpen(false)}
          onConfirm={cargarPreset}
        >
          <p>A função substitui estas configurações atuais do agente:</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li>Tom de voz e mensagem de saudação</li>
            <li>Instruções e regras de encaminhamento</li>
          </ul>
          <p className="mt-2">As ferramentas incluídas nessa função serão ativadas.</p>
        </ConfirmActionDialog>
      )}
    </div></main>
  );
}

/**
 * 034 — El rol y sus herramientas. Las respeta el agente conectado (Nea); el
 * CRM se las entrega en su perfil (`/api/bot/profile`).
 */
function RolSection({
  profile,
  agendaEnabled,
  onTools,
  onPreset,
}: {
  profile: Profile;
  agendaEnabled: boolean;
  onTools: (tools: ClaveHerramienta[]) => void;
  onPreset: () => void;
}) {
  const rol = ROLES[profile.role as keyof typeof ROLES] ?? ROLES.calificador;
  const visibles = HERRAMIENTAS.filter((h) => !h.agenda || agendaEnabled);
  const encendida = (clave: ClaveHerramienta) => profile.tools.includes(clave);
  function cambiar(clave: ClaveHerramienta, on: boolean) {
    const siguiente = on
      ? [...profile.tools, clave]
      : profile.tools.filter((t) => t !== clave);
    onTools(siguiente);
  }

  return (
    <Card id="ferramentas" className="scroll-mt-4 rounded-2xl border-border shadow-none lg:col-span-2">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <CardTitle>
              Função: {rol.etiqueta}
            </CardTitle>
            <CardDescription>{rol.descripcion}</CardDescription>
          </div>
          <Button variant="outline" size="sm" onClick={onPreset}>
            Carregar função {rol.etiqueta}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visibles.map((h) => (
            <li key={h.clave} className="flex items-start justify-between gap-3 rounded-xl border bg-subtle p-3">
              <div>
                <p className="text-sm font-medium">{h.etiqueta}</p>
                <p className="text-xs text-muted-foreground">{h.descripcion}</p>
              </div>
              {h.fija ? (
                <span className="shrink-0 rounded-full bg-brand-tint px-2 py-1 text-xs font-semibold text-brand-text">Sempre ativo</span>
              ) : <Switch
                checked={encendida(h.clave)}
                label={h.etiqueta}
                onCheckedChange={(on) => cambiar(h.clave, on)}
              />}
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">
          O agente aplica as alterações em alguns minutos.
        </p>
      </CardContent>
    </Card>
  );
}

function ProfileSection({
  profile,
  onSave,
}: {
  profile: Profile;
  onSave: (patch: Partial<Profile>) => Promise<boolean>;
}) {
  const [form, setForm] = useState(profile);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  useEffect(() => setForm(profile), [profile]);

  async function saveBehavior() {
    setSaving(true);
    setSaveFailed(false);
    try {
      const { name, tone, instructions, playbook, escalationRules, greeting, responseCadence, reactivateAfterHours } = form;
      setSaveFailed(!await onSave({ name, tone, instructions, playbook, escalationRules, greeting, responseCadence, reactivateAfterHours }));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card id="comportamento" className="min-w-0 scroll-mt-4 rounded-2xl border-border shadow-none">
      <CardHeader>
        <CardTitle>Comportamento</CardTitle>
        <CardDescription>
          Como o agente se apresenta e responde aos clientes.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="agent-name">Nome do agente</Label>
          <Input
            id="agent-name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="agent-tone">Tom de voz</Label>
          <Input
            id="agent-tone"
            placeholder="Ex.: cordial e direto, tratando o cliente por você"
            value={form.tone ?? ""}
            onChange={(e) => setForm({ ...form, tone: e.target.value })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="agent-instructions">Instruções</Label>
          <Textarea
            id="agent-instructions"
            rows={5}
            placeholder="O que o agente deve fazer e quais ações deve evitar…"
            value={form.instructions ?? ""}
            onChange={(e) => setForm({ ...form, instructions: e.target.value })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="agent-escalation">Regras de encaminhamento</Label>
          <Textarea
            id="agent-escalation"
            rows={3}
            placeholder="Quando encaminhar a conversa para uma pessoa…"
            value={form.escalationRules ?? ""}
            onChange={(e) => setForm({ ...form, escalationRules: e.target.value })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="agent-greeting">Saudação</Label>
          <Input
            id="agent-greeting"
            placeholder="Saudação para novas conversas"
            value={form.greeting ?? ""}
            onChange={(e) => setForm({ ...form, greeting: e.target.value })}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="agent-response-cadence">Ritmo das respostas automáticas</Label>
          <select
            id="agent-response-cadence"
            className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
            value={form.responseCadence}
            onChange={(event) => setForm({
              ...form,
              responseCadence: event.target.value === "immediate" ? "immediate" : "natural",
            })}
          >
            <option value="natural">Natural</option>
            <option value="immediate">Sem pausa adicional</option>
          </select>
          <p className="text-[12px] text-text-3">
            O modo natural ajusta uma pausa de até 2,5 segundos ao tamanho do texto e ao tempo que o cliente já esperou.
          </p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="agent-reactivate">Quando a IA volta a responder</Label>
          <p className="text-[12px] text-text-3">
            Quando sua equipe responde ou o agente encaminha a conversa para uma pessoa, a IA pausa nesse chat. Ela volta a responder se o cliente escrever depois do período de inatividade definido abaixo.
          </p>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span>Devolver a conversa à IA se a equipe ficar sem responder por</span>
            <Input
              id="agent-reactivate"
              type="number"
              inputMode="numeric"
              min={1}
              max={720}
              className="h-8 w-20"
              placeholder="—"
              value={form.reactivateAfterHours ?? ""}
              onChange={(e) => {
                const v = e.target.value.trim();
                const n = Number(v);
                setForm({
                  ...form,
                  reactivateAfterHours: v === "" || !Number.isFinite(n) ? null : Math.trunc(n),
                });
              }}
            />
            <span>horas</span>
          </div>
          <p className="text-[12px] text-text-3">
            Deixe em branco para manter a conversa com a equipe até que alguém reative a IA.
          </p>
        </div>
        <div className="space-y-3 rounded-2xl border bg-subtle p-4">
          <h3 className="font-semibold">Orientações por tipo de atendimento</h3>
          <p className="text-sm text-text-2">Personalize cada situação. Essas orientações complementam as instruções gerais do agente.</p>
          {agentPlaybookSections.map(({key,title,description,example}) => <details key={key} className="rounded-xl border bg-card p-3">
            <summary className="cursor-pointer text-sm font-medium">{title}{form.playbook?.[key]?.trim() && <span className="ml-2 text-xs text-text-2">· Configurado</span>}</summary>
            <div className="mt-3 grid gap-2">
              <Label htmlFor={"agent-playbook-"+key}>{description}</Label>
              <Textarea id={"agent-playbook-"+key} rows={4} maxLength={2200} placeholder={example}
                value={form.playbook?.[key] ?? ""} onChange={event=>setForm({...form,playbook:{...form.playbook,[key]:event.target.value}})} />
              {!form.playbook?.[key]?.trim() && <Button variant="outline" size="sm" className="justify-self-start"
                onClick={()=>setForm({...form,playbook:{...form.playbook,[key]:example}})}>Usar exemplo</Button>}
            </div>
          </details>)}
          <label className="flex items-start gap-3 rounded-xl border bg-card p-3 text-sm">
            <input type="checkbox" className="mt-1" checked={form.playbook?.catalog ?? false}
              onChange={event=>setForm({...form,playbook:{...form.playbook,catalog:event.target.checked}})} />
            <span><span className="block font-medium">Usar o catálogo de Propostas</span>
              <span className="text-xs text-text-2">Permite à Elo consultar produtos e preços ativos quando o módulo de Propostas estiver habilitado.</span></span>
          </label>
        </div>
        {saveFailed && (
          <p role="alert" className="text-sm text-danger-text">Não foi possível salvar o comportamento. Revise os campos e tente novamente.</p>
        )}
        <Button disabled={saving} onClick={() => void saveBehavior()}>
          {saving ? "Salvando…" : "Salvar comportamento"}
        </Button>
        <TestAsClient/>
      </CardContent>
    </Card>
  );
}

function KbSection({
  entries,
  kbSize,
  onChanged,
}: {
  entries: KbEntry[];
  kbSize: { chars: number; warnAt: number; warning: boolean } | null;
  onChanged: () => void;
}) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [block, setBlock] = useState("");

  async function addQa() {
    if (!question.trim() || !answer.trim()) return;
    await fetch("/api/kb", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "qa", question, answer }),
    }).catch(() => null);
    setQuestion("");
    setAnswer("");
    onChanged();
  }

  async function addBlock() {
    if (!block.trim()) return;
    await fetch("/api/kb", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ kind: "block", content: block }),
    }).catch(() => null);
    setBlock("");
    onChanged();
  }

  async function remove(id: string) {
    await fetch(`/api/kb/${id}`, { method: "DELETE" }).catch(() => null);
    onChanged();
  }

  return (
    <Card id="conhecimento" className="min-w-0 scroll-mt-4 rounded-2xl border-border shadow-none">
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle>Base de conhecimento</CardTitle>
            <CardDescription>
              Cadastre as informações que o agente pode usar ao responder.
            </CardDescription>
          </div>
          {kbSize && (
            <Badge variant={kbSize.warning ? "warning" : "secondary"}>
              {kbSize.chars.toLocaleString("pt-BR")} caracteres
            </Badge>
          )}
        </div>
        {kbSize?.warning && (
          <p className="text-xs text-warning-text">
            O conteúdo está próximo do limite de contexto do modelo. Revise as entradas para reduzir o tamanho.
          </p>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2 rounded-md border p-3">
          <p className="text-sm font-medium">Nova pergunta e resposta</p>
          <Input
            placeholder="Pergunta (ex.: vocês fazem entregas?)"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
          />
          <Textarea
            placeholder="Resposta"
            rows={2}
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
          />
          <Button
            size="sm"
            onClick={() => void addQa()}
            disabled={!question.trim() || !answer.trim()}
          >
            <Plus className="h-4 w-4" /> Adicionar pergunta e resposta
          </Button>
        </div>

        <div className="space-y-2 rounded-md border p-3">
          <p className="text-sm font-medium">Novo bloco de texto</p>
          <Textarea
            placeholder="Horários, endereços, políticas…"
            rows={3}
            value={block}
            onChange={(e) => setBlock(e.target.value)}
          />
          <Button size="sm" onClick={() => void addBlock()} disabled={!block.trim()}>
            <Plus className="h-4 w-4" /> Adicionar bloco
          </Button>
        </div>

        <ul className="space-y-2">
          {entries.map((e) => (
            <li key={e.id} className="flex items-start gap-2 rounded-md border p-3">
              <div className="min-w-0 flex-1 text-sm">
                {e.kind === "qa" ? (
                  <>
                    <p className="font-medium">{e.question}</p>
                    <p className="mt-0.5 text-muted-foreground">{e.answer}</p>
                  </>
                ) : (
                  <p className="whitespace-pre-wrap text-muted-foreground">{e.content}</p>
                )}
              </div>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Excluir entrada"
                onClick={() => void remove(e.id)}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </li>
          ))}
          {entries.length === 0 && (
            <p className="py-2 text-center text-xs text-muted-foreground">
              Adicione o que o agente precisa saber para atender.
            </p>
          )}
        </ul>
      </CardContent>
    </Card>
  );
}
