"use client";

import { useEffect, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { emailActions, moduleKeys, modules, permissions, permissionKeys, presets, type CrmPolicy } from "@/lib/auth/crm-access";

type Member = { id: string; name: string; role: string; policy: CrmPolicy | null; groups: string[]; current: boolean };
type Directory = { members: Member[]; groups: { id: string; name: string }[]; owner: boolean; support: boolean };

const endpoint = "/api/settings/team-access";
const control = "mt-1 block w-full rounded-xl border bg-background p-2 text-sm";
async function request(body?: unknown): Promise<unknown> {
  const response = await fetch(endpoint, body ? {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  } : { cache: "no-store" });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message ?? "Não foi possível salvar.");
  return data;
}

export function TeamPermissions({initialMember}:{initialMember?:string}) {
  const [data, setData] = useState<Directory>();
  const [memberId, setMemberId] = useState("");
  const [policy, setPolicy] = useState<CrmPolicy | null>(null);
  const [groups, setGroups] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    let active=true;
    void request().then(result => {
      if(!active)return;
      const directory=result as Directory;
      setData(directory);
      const m=directory.members.find(m=>m.id===initialMember&&!m.current&&m.role!=="owner"&&(directory.owner||m.role!=="admin"));
      setMemberId(m?.id??"");setPolicy(m?.policy??null);setGroups(m?.groups??[]);
    }).catch(failure => {if(active)setError(failure.message)});
    return ()=>{active=false};
  }, [initialMember]);
  function choose(id: string) {
    const member = data?.members.find(m => m.id === id);
    setMemberId(id);
    setPolicy(member?.policy ?? null);
    setGroups(member?.groups ?? []);
    setNotice(""); setError("");
  }
  async function save(payload: object, message: string) {
    setBusy(true); setError(""); setNotice("");
    try {
      await request(payload);
      setData(await request() as Directory);
      setNotice(message);
      if ("name" in payload) setName("");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Não foi possível salvar.");
    } finally { setBusy(false); }
  }
  return <div className="max-w-4xl space-y-4">
    <PageHeader variant="featured" icon={ShieldCheck} title="Permissões da equipe"
      description="Defina quais conversas cada pessoa vê e o que pode fazer no CRM." />
    <form className="flex flex-wrap items-end gap-2 rounded-xl border bg-card p-4" onSubmit={event => {
      event.preventDefault(); void save({ op: "group", name }, "Grupo criado.");
    }}>
      <label className="min-w-40 flex-1 text-sm">Novo grupo de atendimento
        <Input className="mt-1" value={name} onChange={e => setName(e.target.value)} maxLength={80} placeholder="Ex.: Suporte" required />
      </label>
      <Button disabled={busy || !name.trim()}>Criar grupo</Button>
    </form>
    <section className="space-y-4 rounded-xl border bg-card p-4">
      <label className="block text-sm">Pessoa da equipe
        <select className={control} value={memberId} onChange={event => choose(event.target.value)} disabled={busy}>
          <option value="">Selecione um membro</option>
          {data?.members.filter(m => !m.current && m.role !== "owner" && (data.owner || m.role !== "admin")).map(m => (
            <option key={m.id} value={m.id}>{m.name}</option>
          ))}
        </select>
      </label>
      {memberId && <>
        <label className="block text-sm">Aplicar perfil
          <select className={control} value="" onChange={event => {
            if (event.target.value === "legacy") setPolicy(null);
            else {
              const preset = presets[event.target.value];
              if (preset) setPolicy(preset);
            }
          }}>
            <option value="">Escolha um perfil para começar</option>
            {Object.keys(presets).map(profile => <option key={profile}>{profile}</option>)}
            {data?.owner && <option value="legacy">Permissões padrão do papel</option>}
          </select>
        </label>
        <fieldset className="space-y-2 rounded-xl border p-3">
          <legend className="px-1 text-sm font-semibold">Grupos de atendimento</legend>
          {data?.groups.length ? data.groups.map(group => <label className="flex gap-2 text-sm" key={group.id}>
            <input type="checkbox" checked={groups.includes(group.id)} onChange={event =>
              setGroups(event.target.checked ? [...groups, group.id] : groups.filter(id => id !== group.id))} />
            {group.name}
          </label>) : <p className="text-sm text-text-2">Crie um grupo para compartilhar a fila da equipe.</p>}
        </fieldset>
        {policy ? (
          <>
            <label className="block text-sm">Visibilidade da Caixa de entrada
              <select className={control} value={policy.scope} onChange={event =>
                setPolicy({ ...policy, scope: event.target.value as CrmPolicy["scope"] })}>
                <option value="mine">Minhas conversas</option>
                <option value="team">Conversas da minha equipe</option>
                <option value="all">Todas as conversas</option>
              </select>
            </label>
            <label className="flex gap-2 text-sm"><input type="checkbox" checked={policy.triage} onChange={event =>
              setPolicy({ ...policy, triage: event.target.checked })} /> Acessar fila sem responsável</label>
            {(policy.scope !== "all" || !policy.triage) && <p className="text-xs text-text-2">Módulos com relatórios ou registros compartilhados de toda a empresa podem ficar indisponíveis para este perfil.</p>}
            <div className="grid gap-3 sm:grid-cols-2">
              {moduleKeys.filter(key=>key!=="marketing").map(key => <label className="text-sm" key={key}>{modules[key]}
                <select className={control} value={policy.modules[key] ?? "none"} onChange={event =>
                  setPolicy({ ...policy, modules: { ...policy.modules, [key]: event.target.value as "none" | "read" | "operate" },
                    actions: key === "emailMarketing" && event.target.value !== "operate"
                      ? policy.actions.filter(action => !(action in emailActions) || (event.target.value === "read" && action === "analyzeEmailCampaigns"))
                      : policy.actions })}>
                  <option value="none">Sem acesso</option><option value="read">Somente visualizar</option><option value="operate">Pode operar</option>
                </select>
              </label>)}
            </div>
            {policy.modules.emailMarketing && policy.modules.emailMarketing !== "none" && (
              <fieldset className="space-y-2 rounded-xl border p-3">
                <legend className="px-1 text-sm font-semibold">E-mail marketing</legend>
                <p className="text-xs text-text-2">
                  O acesso exige operar Contatos e visualizar todas as conversas e conexões.
                  Automações exigem edição e envio, além de acesso a Tarefas e Funis.
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  {permissionKeys.filter(key => key in emailActions).map(key => {
                    const disabled = policy.modules.emailMarketing !== "operate" && key !== "analyzeEmailCampaigns";
                    return <label key={key} className="flex items-start gap-2 text-sm">
                      <input type="checkbox" disabled={disabled} checked={!disabled && policy.actions.includes(key)}
                        onChange={event => setPolicy({ ...policy, actions: event.target.checked
                          ? [...policy.actions, key] : policy.actions.filter(action => action !== key) })} />
                      {permissions[key]}
                    </label>;
                  })}
                </div>
              </fieldset>
            )}
            <fieldset className="space-y-2 rounded-xl border p-3">
              <legend className="px-1 text-sm font-semibold">Ações sensíveis</legend>
              {permissionKeys.filter(key => !(key in emailActions)).filter(key => key === "platformSupport" ? data?.support : data?.owner || key !== "managePermissions").map(key => <label className="flex gap-2 text-sm" key={key}>
                <input type="checkbox" checked={policy.actions.includes(key)} onChange={event =>
                  setPolicy({ ...policy, actions: event.target.checked ? [...policy.actions, key] : policy.actions.filter(action => action !== key) })} />
                {permissions[key]}
              </label>)}
            </fieldset>
          </>
        ) : <p className="text-sm text-text-2">Esta pessoa usa as permissões padrão do papel. Escolha um perfil para personalizar.</p>}
        <Button type="button" disabled={busy} onClick={() => void save({ op: "member", memberId, policy, groups }, "Permissões atualizadas.")}>Salvar permissões</Button>
      </>}
    </section>
    {error && <p role="alert" className="text-sm text-danger-text">{error}</p>}
    {notice && <p role="status" className="text-sm text-text-2">{notice}</p>}
  </div>;
}
