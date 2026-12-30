"use client";
import { askCrm } from "@/components/ui/ask-crm";
import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { playAlert } from "./alert-tone";
import { Save, Plus, Undo2, Bell, X } from "lucide-react";
import {
  alertLabels,
  companyLabels,
  fieldTypes,
  preferences,
  type Preference,
  type Directory,
  type Alerts,
} from "@/lib/settings-center";
import { MaskedInput } from "@/components/ui/masked-input";
import { InboxSoundsCard } from "./inbox-sounds-card";
import { ImportContactsDialog } from "@/components/contacts/import-contacts-dialog";
import s from "./center.module.css";
export function ImportData() {
  const [open, set] = useState(false);
  return (
    <>
      <button className={s.primary} onClick={() => set(true)}>
        Importar contatos
      </button>
      {open && (
        <ImportContactsDialog
          onClose={() => set(false)}
          onImported={() => set(false)}
        />
      )}
    </>
  );
}
export function usePreference(initial: Preference, revision: number) {
  const router = useRouter();
  const [base, saved] = useState(initial),
    [draft, set] = useState(initial),
    [rev, bump] = useState(revision),
    [busy, wait] = useState(false),
    [msg, notice] = useState("");
  const dirty = JSON.stringify(base) !== JSON.stringify(draft);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = true;
    };
    let bypass: HTMLAnchorElement | null = null;
    const leave = async (e: MouseEvent) => {
      const a = (e.target as Element)?.closest("a");
      if (
        a &&
        a.href !== location.href &&
        !e.ctrlKey &&
        !e.metaKey &&
        a.target !== "_blank" && a !== bypass
      ) {
        e.preventDefault();
        e.stopPropagation();
        if (await askCrm({title:"Descartar alterações?",message:"Se sair desta página, você perderá as alterações não salvas.",tone:"warning",confirmLabel:"Descartar e sair",cancelLabel:"Continuar editando"}) && a.isConnected) {
          bypass = a;
          window.removeEventListener("beforeunload", warn);
          try { a.click(); } finally { bypass = null; }
        }
      }
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", leave, true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("click", leave, true);
    };
  }, [dirty]);
  async function save() {
    if (busy) return;
    const parsed = preferences.safeParse(draft);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      notice(
        "Revise os dados de " +
          issue?.path.slice(1).join(" · ") +
          ". " +
          (issue?.code === "custom"
            ? issue.message
            : "Confira o formato e os campos obrigatórios."),
      );
      return;
    }
    wait(true);
    try {
      if (
        draft.section === "alerts" &&
        Object.values(draft.value.events).some((x) => x.desktop) &&
        (!("Notification" in window) ||
          (await Notification.requestPermission()) !== "granted")
      ) {
        notice(
          "Permita as notificações no navegador ou desmarque a opção Desktop.",
        );
        return;
      }
      const res = await fetch("/api/settings/center", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ preference: parsed.data, revision: rev }),
      });
      const result = await res.json();
      if (!res.ok) {
        notice(result.error?.message ?? "Não foi possível salvar.");
        return;
      }
      saved(parsed.data);
      set(parsed.data);
      bump(result.revision);
      notice("Alterações salvas.");
      if (draft.section === "alerts")
        window.dispatchEvent(
          new CustomEvent("crm-alerts", { detail: draft.value }),
        );
      router.refresh();
    } catch {
      notice("Falha ao salvar. Confira sua conexão e tente novamente.");
    } finally {
      wait(false);
    }
  }
  return {
    draft,
    change: (p: Preference) => {
      notice("");
      set(p);
    },
    busy,
    bar: (
      <footer className={s.bar}>
        <div className={s.foot}>
          <span role="status" className={s.grow}>
            {msg || (dirty ? "Alterações não salvas" : "")}
          </span>
          {dirty && (
            <button
              className={s.btn}
              disabled={busy}
              onClick={() => {
                set(base);
                notice("");
              }}
            >
              <Undo2 size={15} />
              Descartar
            </button>
          )}
          <button
            className={s.primary}
            disabled={busy || !dirty}
            onClick={save}
          >
            <Save size={15} />
            {busy ? "Salvando…" : "Salvar alterações"}
          </button>
        </div>
      </footer>
    ),
  };
}
type Person = { id: string; name: string };
export function PreferenceEditor({
  initial,
  revision,
  people = [],
}: {
  initial: Preference;
  revision: number;
  people?: Person[];
}) {
  const { draft, change, busy, bar } = usePreference(initial, revision);
  const [group, choose] = useState(0);
  const companyGroups = ["Cadastro", "Contato e endereço", "Preferências"];
  if (draft.section === "budget" || draft.section === "login" || draft.section === "portal-login") return null;
  return (
    <>
      <fieldset disabled={busy} className={s.stack}>
        {draft.section === "company" ? (
          <section className={s.box}>
            <div className={s.tabs}>
              {companyGroups.map((name, i) => (
                <button
                  key={name}
                  aria-pressed={group === i}
                  onClick={() => choose(i)}
                >
                  {name}
                </button>
              ))}
            </div>
            <br />
            {group === 2 ? (
              <div className={s.stack}>
                <p>O proprietário pode definir a moeda usada no funil de vendas.</p>
                <Link className={s.btn} href="/settings/branding">
                  Moeda da empresa
                </Link>
              </div>
            ) : (
              <h2>
                {group === 0
                  ? "Identificação da empresa"
                  : "Contato e endereço"}
              </h2>
            )}
            <div className={s.grid}>
              {(Object.keys(companyLabels) as (keyof typeof companyLabels)[])
                .filter(
                  (k) =>
                    group ===
                    (["segment", "legal", "trade", "document"].includes(k)
                      ? 0
                      : 1),
                )
                .map((k) => (
                  <label key={k}>
                    {companyLabels[k]}
                    <MaskedInput
                      mask={
                        k === "phone" || k === "whatsapp"
                          ? "phone"
                          : k === "document"
                            ? "document"
                            : undefined
                      }
                      value={draft.value[k]}
                      maxLength={160}
                      onChange={(e) =>
                        change({
                          ...draft,
                          value: { ...draft.value, [k]: e.target.value },
                        })
                      }
                    />
                  </label>
                ))}
            </div>
          </section>
        ) : draft.section === "alerts" ? (
          <AlertEditor
            value={draft.value}
            update={(value) => change({ ...draft, value })}
          />
        ) : (
          <DirectoryEditor
            section={draft.section}
            people={people}
            rows={draft.value}
            update={(value) => change({ ...draft, value })}
          />
        )}
      </fieldset>
      {bar}
      {draft.section === "alerts" && <InboxSoundsCard />}
    </>
  );
}
function AlertEditor({
  value: a,
  update,
}: {
  value: Alerts;
  update: (v: Alerts) => void;
}) {
  const [sample, show] = useState(false);
  useEffect(() => {
    if (sample && a.duration !== "0") {
      const id = setTimeout(() => show(false), Number(a.duration) * 1000);
      return () => clearTimeout(id);
    }
  }, [sample, a.duration]);
  return (
    <>
      <section className={s.box}>
        <div className={s.head}>
          <h2>Avisos por evento</h2>
          <button
            type="button"
            className={s.btn}
            onClick={() => {
              show(true);
              playAlert(a);
            }}
          >
            <Bell size={16} />
            Simular aviso
          </button>
        </div>
        {sample && (
          <aside
            role="status"
            className={s.box}
            style={{
              position: "fixed",
              bottom: "2rem",
              [a.left ? "left" : "right"]: "1rem",
              width: "min(350px,90vw)",
              boxShadow: a.stacked
                ? "0 8px 0 -3px var(--accent-soft),0 15px 0 -6px var(--border),0 8px 30px #0002"
                : "0 8px 30px #0002",
              zIndex: 99,
            }}
          >
            <div className={s.head}>
              <Bell size={18} />
              <b className={s.grow}>Novo lead no funil</b>
              <button aria-label="Fechar simulação" onClick={() => show(false)}>
                <X size={18} />
              </button>
            </div>
            <p>Exemplo · Principal · Novo</p>
          </aside>
        )}
        <p>
          Preferências pessoais para novos avisos. As pendências continuam
          disponíveis em Meu dia.
        </p>
        {(Object.keys(alertLabels) as (keyof Alerts["events"])[]).map((k) => (
          <div key={k} className={s.row}>
            <b className={s.grow}>{alertLabels[k]}</b>
            {(["visible", "sound", "desktop"] as const).map((f, i) => (
              <label key={f}>
                <input
                  type="checkbox"
                  checked={a.events[k][f]}
                  onChange={(e) =>
                    update({
                      ...a,
                      events: {
                        ...a.events,
                        [k]: { ...a.events[k], [f]: e.target.checked },
                      },
                    })
                  }
                />
                {["Na tela", "Som", "Desktop"][i]}
              </label>
            ))}
          </div>
        ))}
      </section>
      <section className={s.box}>
        <h2>Exibição e silêncio</h2>
        <div className={s.grid}>
          <label>
            Som dos avisos
            <select
              value={a.tone}
              onChange={(e) =>
                update({ ...a, tone: e.target.value as Alerts["tone"] })
              }
            >
              {["Suave", "Clássico", "Sem som"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label>
            Volume · {a.volume}%
            <input
              type="range"
              min="0"
              max="100"
              value={a.volume}
              onChange={(e) => update({ ...a, volume: e.target.valueAsNumber })}
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={a.stacked}
              onChange={(e) => update({ ...a, stacked: e.target.checked })}
            />
            Empilhar avisos
          </label>
          <label>
            Posição
            <select
              value={a.left ? "e" : "d"}
              onChange={(e) => update({ ...a, left: e.target.value === "e" })}
            >
              <option value="d">Inferior direita</option>
              <option value="e">Inferior esquerda</option>
            </select>
          </label>
          <label>
            Duração
            <select
              value={a.duration}
              onChange={(e) =>
                update({ ...a, duration: e.target.value as Alerts["duration"] })
              }
            >
              {["0", "5", "10", "30"].map((x) => (
                <option key={x} value={x}>
                  {x === "0" ? "Até dispensar" : x + " segundos"}
                </option>
              ))}
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={a.quiet}
              onChange={(e) => update({ ...a, quiet: e.target.checked })}
            />
            Silenciar avisos por horário
          </label>
          {a.quiet && (
            <div className={s.grid}>
              {(["from", "to"] as const).map((k) => (
                <label key={k}>
                  {k === "from" ? "De" : "Até"}
                  <input
                    type="time"
                    value={a[k]}
                    onChange={(e) => update({ ...a, [k]: e.target.value })}
                  />
                </label>
              ))}
            </div>
          )}
        </div>
      </section>
    </>
  );
}
function DirectoryEditor({
  section,
  people,
  rows,
  update,
}: {
  section: string;
  people: Person[];
  rows: Directory;
  update: (v: Directory) => void;
}) {
  const [query, search] = useState("");
  const patch = (id: string, v: Partial<Directory[number]>) =>
    update(rows.map((x) => (x.id === id ? { ...x, ...v } : x)));
  return (
    <section className={s.box}>
      <div className={s.head}>
        <label className={s.grow}>
          <input
            type="search"
            placeholder="Buscar por nome"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <button
          className={s.primary}
          onClick={() => {
            search("");
            update([
              {
                id: crypto.randomUUID(),
                name: "",
                type: "Texto",
                active: true,
                entity: "Contatos",
                members: [],
                options: "",
              },
              ...rows,
            ]);
          }}
        >
          <Plus size={16} />
          Adicionar
        </button>
      </div>
      {!rows.length && <p>Nenhum item personalizado.</p>}
      {rows
        .filter((x) => x.name.toLowerCase().includes(query.toLowerCase()))
        .map((x) => (
          <div className={s.row} key={x.id}>
            <div className={s.grow}>
              <div className={s.grid}>
                <label>
                  Nome
                  <input
                    value={x.name}
                    maxLength={160}
                    onChange={(e) => patch(x.id, { name: e.target.value })}
                  />
                </label>
                {section === "fields" && (
                  <>
                    <label>
                      Cadastro
                      <select
                        value={x.entity}
                        onChange={(e) =>
                          patch(x.id, {
                            entity: e.target.value as typeof x.entity,
                          })
                        }
                      >
                        {["Contatos", "Empresas", "Negociações"].map((n) => (
                          <option key={n}>{n}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Tipo
                      <select
                        value={x.type}
                        onChange={(e) =>
                          patch(x.id, { type: e.target.value as typeof x.type })
                        }
                      >
                        {fieldTypes.map((n) => (
                          <option key={n}>{n}</option>
                        ))}
                      </select>
                    </label>
                    {x.type === "Seleção" && (
                      <label>
                        Opções separadas por vírgula
                        <input
                          value={x.options}
                          onChange={(e) =>
                            patch(x.id, { options: e.target.value })
                          }
                        />
                      </label>
                    )}
                  </>
                )}
                {section === "sources" && (
                  <label>
                    Canal
                    <input
                      value={x.channel ?? ""}
                      placeholder="Ex. Formulário, indicação, Instagram"
                      onChange={(e) => patch(x.id, { channel: e.target.value })}
                    />
                  </label>
                )}
                {section === "departments" && (
                  <label>
                    Responsável
                    <select
                      value={x.manager ?? ""}
                      onChange={(e) => patch(x.id, { manager: e.target.value })}
                    >
                      <option value="">Sem responsável</option>
                      {people.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {section === "departments" && (
                  <details>
                    <summary>Integrantes ({x.members.length})</summary>
                    {people.map((p) => (
                      <label key={p.id}>
                        <input
                          type="checkbox"
                          checked={x.members.includes(p.id)}
                          onChange={(e) =>
                            patch(x.id, {
                              members: e.target.checked
                                ? [...x.members, p.id]
                                : x.members.filter((id) => id !== p.id),
                            })
                          }
                        />
                        {p.name}
                      </label>
                    ))}
                  </details>
                )}
              </div>
            </div>
            <label>
              <input
                type="checkbox"
                checked={x.active}
                onChange={(e) => patch(x.id, { active: e.target.checked })}
              />
              Ativo
            </label>
            {!x.name && (
              <button
                className={s.btn}
                onClick={() => update(rows.filter((y) => y !== x))}
              >
                Remover
              </button>
            )}
          </div>
        ))}
    </section>
  );
}
