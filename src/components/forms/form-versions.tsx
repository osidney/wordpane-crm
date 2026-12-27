import { useEffect, useState } from "react";
import { ArrowRight, CheckCircle2, History, RefreshCw } from "lucide-react";
import type { TeamDirectory } from "@/lib/work-queue";
import type { Design } from "@/lib/form-studio";
import type { Stage } from "./directory";
import { formChanges } from "./changes";

type Publication = { version: number; publishedAt: string | null };
type Props = {
  id: string;
  draft: Design;
  team: TeamDirectory;
  stages: Stage[];
  compareDraft: boolean;
  onResults: () => void;
};
type Pair = { left: number; right: number };

async function read<T>(id: string, signal: AbortSignal, version?: number): Promise<T> {
  const params = new URLSearchParams({ id, history: "1" });
  if (version) params.set("version", String(version));
  const response = await fetch("/api/settings/forms/studio?" + params, { signal, cache: "no-store" });
  if (!response.ok) throw Error("Versão indisponível");
  return response.json();
}

export function FormVersions({ id, draft, team, stages, compareDraft, onResults }: Props) {
  const [list, setList] = useState<Publication[]>();
  const [choice, choose] = useState<Pair>();
  const [loaded, setLoaded] = useState<{left: Design; right?: Design}>();
  const [error, fail] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (!id) return;
    const ctl = new AbortController();
    read<{versions: Publication[]}>(id,ctl.signal).then(({versions}) => {
      if (ctl.signal.aborted) return;
      setList(versions);
      const [latest, previous] = versions;
      if (latest) choose(previous && !compareDraft
        ? {left:previous.version, right:latest.version}
        : {left:latest.version, right:0});
    }).catch(() => { if (!ctl.signal.aborted) fail(true); });
    return () => ctl.abort();
  }, [id,compareDraft,attempt]);
  useEffect(() => {
    if (!choice) return;
    const ctl = new AbortController();
    const load = (n: number) => read<{design: Design}>(id,ctl.signal,n);
    Promise.all([load(choice.left),choice.right ? load(choice.right) : undefined]).then(([a,b]) => {
      if (!ctl.signal.aborted) setLoaded({left:a.design, right:b?.design});
    }).catch(() => { if (!ctl.signal.aborted) fail(true); });
    return () => ctl.abort();
  }, [choice,id]);

  const changes = loaded ? formChanges(loaded.left,loaded.right || draft,team,stages) : [];
  const select = (side: keyof Pair, value: number) => {
    if (!choice || value === choice[side]) return;
    setLoaded(undefined);
    if (side === "left" && choice.right === value) choose({left:value, right:0});
    else choose({...choice, [side]:value});
  };
  const options = list?.map(v => <option key={v.version} value={v.version}>
    V{v.version} · {v.publishedAt ? new Date(v.publishedAt).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"}) : "Publicação anterior ao histórico"}
  </option>);
  return (
    <section className="wf-card">
      <h3><History aria-hidden /> Histórico de publicações</h3>
      <div className="wf-pad wf-stack">
        {!id || list?.length === 0 ? (
          <p>O histórico começa na primeira publicação. Salvar um rascunho mantém a versão pública.</p>
        ) : error ? (
          <div className="wf-row" role="alert">
            Não foi possível carregar o histórico.
            <button type="button" onClick={() => { fail(false); setList(undefined); choose(undefined); setLoaded(undefined); retry(n=>n+1); }}>
              <RefreshCw aria-hidden /> Tentar novamente
            </button>
          </div>
        ) : list && choice ? (
          <>
            <div className="wf-row">
              <p className="grow">Cada publicação com mudanças cria uma versão. A comparação inclui as edições atuais do rascunho.</p>
              <button type="button" onClick={onResults}>Ver resultados <ArrowRight aria-hidden /></button>
            </div>
            <div className="wf-version-select">
              <label>Versão de referência
                <select value={choice.left} onChange={e => select("left", Number(e.target.value))}>{options}</select>
              </label>
              <label>Comparar com
                <select value={choice.right} onChange={e => select("right", Number(e.target.value))}>
                  <option value="0">Rascunho atual</option>
                  {options?.filter(v=>v.props.value!==choice.left)}
                </select>
              </label>
            </div>
            {!loaded ? <p role="status">Carregando versões…</p> : !changes.length ? (
              <div className="wf-row wf-note"><CheckCircle2 aria-hidden />O conteúdo e as configurações são iguais.</div>
            ) : (
              <div className="wf-comparison">
                <strong role="status">{changes.length === 1 ? "1 alteração" : changes.length + " alterações"}</strong>
                {changes.map((change,i) => <div className="wf-comparison-row" key={i}>
                  <strong>{change.title}</strong>
                  <div><small>V{choice.left}</small>{change.before}</div>
                  <div><small>{choice.right ? "V" + choice.right : "Rascunho atual"}</small>{change.after}</div>
                </div>)}
              </div>
            )}
          </>
        ) : <p role="status">Carregando histórico…</p>}
      </div>
    </section>
  );
}
