"use client";
import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  Check,
  Eye,
  FlaskConical,
  Info,
  MailCheck,
  PanelTop,
  Pencil,
  Play,
  Send,
  Trophy,
  Type,
  UserRound,
  Users,
} from "lucide-react";
import { CrmDialog } from "@/components/ui/crm-dialog";
import { chooseWinner, distribution, metrics, version, type Spec } from "@/lib/email-marketing/campaign";
import { EmailPreview } from "./editor";
import { failure, number, pct, type StudioData, type Review } from "./client";
const letters = ["A", "B", "C"];
const modes = { subject: "Assunto", content: "Conteúdo", none: "Sem teste" };
const slot = [4, 12, 24, 48, 72];
type Props = {
  canWrite: boolean;
  onTestVersion?: (index: number) => Promise<void>;
  spec: Spec;
  data: StudioData;
  update: (change: Partial<Spec>) => void;
  review: Review | null;
  checking: boolean;
  busy: boolean;
  onEdit: (k: number) => void;
  onDetails: () => void;
  onSender?: () => void;
  onAudience: () => void;
  onTest: () => void;
  onReview: () => void;
  onSend: (date: string | null) => void;
  final: boolean;
  onSave: () => void;
};
export function Experiment(p: Props) {
  const { data, spec: s, update, review } = p;
  const [testBusy, setTestBusy] = useState(false),
    [feedback, setFeedback] = useState("");
  async function tryVersion(k: number) {
    if (testBusy || !p.onTestVersion) return;
    setFeedback("");
    setTestBusy(true);
    try {
      await p.onTestVersion(k);
      setFeedback("Teste aceito pelo servidor de e-mail. Confira sua caixa de entrada.");
    } catch (e) {
      setFeedback(failure(e));
    } finally {
      setTestBusy(false);
    }
  }
  const [preview, setPreview] = useState<number | null>(null),
    [simulate, setSimulate] = useState(false);
  const [schedule, setSchedule] = useState(false),
    [date, setDate] = useState(""),
    [confirm, setConfirm] = useState(false);
  const count = review?.count ?? 0,
    { each, total, remaining } = distribution(count, s);
  const content = s.mode === "content",
    test = s.mode !== "none";
  const group =
    data.lists.find((l) => l.id === s.listId)?.name || (p.canWrite ? "Selecionar público" : "A definir");
  const when = schedule && date ? new Date(date + ":00-03:00") : null;
  const invalidDate = schedule && (!when || !(when.getTime() > Date.now()));
  const problems = review?.errors ?? [];
  const rates =
    s.metric === "sales"
      ? [0.02, 0.04, 0.03]
      : s.metric === "clicks"
        ? [0.12, 0.18, 0.14]
        : [0.41, 0.52, 0.48];
  const scores = rates.map((r) => Math.round(each * r));
  const winner = chooseWinner(
    scores.map((n) => ({ accepted: each, opens: n, clicks: n, sales: n })),
    s.metric,
  );
  function selectMode(mode: Spec["mode"]) {
    const versions = structuredClone(s.versions);
    if (mode === "content" && s.mode !== mode) {
      if (!versions[1].length) versions[1] = structuredClone(versions[0]);
      if (!versions[2].length) versions[2] = structuredClone(versions[0]);
    }
    update({ mode, versions });
  }
  const row = (label: string, value: string, Icon: typeof Users, action?: () => void) => (
    <div className="reviewLine">
      <span className="tagIcon">
        <Icon size={17} />
      </span>
      <div className="fill">
        <p className="sub">{label}</p>
        <b>{value}</b>
      </div>
      {action && (
        <button className="iconBtn" aria-label={"Editar " + label} onClick={action}>
          <Pencil size={15} />
        </button>
      )}
    </div>
  );
  const save = p.canWrite && (
    <button className="act small" disabled={p.busy} onClick={p.onSave}>
      Salvar rascunho
    </button>
  );
  const errors = problems.length > 0 && (
    <div className="hint">
      <Info size={16} />
      <div>
        {problems.map((t) => (
          <p key={t}>{t}</p>
        ))}
      </div>
    </div>
  );
  return (
    <>
      {p.final ? (
        <div className="stack">
          <div className="between wrap">
            <h2>Revisar envio</h2>
            <div className="row wrap">
              {save}
              <button className="act small" onClick={p.onTest}>
                <ArrowLeft size={15} />
                {p.canWrite ? "Voltar ao teste" : "Voltar à prévia"}
              </button>
            </div>
          </div>
          <div className="cols">
            <section className="panel">
              <div className="panelHead">
                <span className="tagIcon">
                  <MailCheck size={18} />
                </span>
                <h2 className="fill">{s.name}</h2>
                <span className="badge gray">Rascunho</span>
              </div>
              <div className="reviewPad">
                {row(
                  "Remetente",
                  data.settings.sender + " · " + (data.settings.fromEmail || "SMTP não configurado"),
                  UserRound,
                  p.onSender,
                )}
                {row(
                  "Público",
                  group +
                    " · " +
                    number(count) +
                    (count === 1 ? " destinatário" : " destinatários") +
                    (review?.excluded ? " · " + number(review.excluded) + " fora do envio" : ""),
                  Users,
                  p.canWrite ? p.onAudience : undefined,
                )}
                {row(
                  "Assunto principal",
                  s.subjects[0] || "Sem assunto",
                  Type,
                  p.canWrite ? p.onDetails : undefined,
                )}
                {row(
                  "Conteúdo",
                  s.versions[0].length + " blocos · Rodapé de descadastro incluído",
                  PanelTop,
                  p.canWrite ? () => p.onEdit(0) : undefined,
                )}
                {row(
                  "Teste A/B/C",
                  test
                    ? modes[s.mode] +
                        " · " +
                        number(total) +
                        " em teste · " +
                        number(remaining) +
                        " após a escolha · " +
                        s.hours +
                        " h"
                    : "Sem teste",
                  FlaskConical,
                  p.canWrite ? p.onTest : undefined,
                )}
                <div className="between wrap">
                  {(test ? letters : ["A"]).map((letter, k) => (
                    <button key={letter} className="act small" onClick={() => setPreview(k)}>
                      <Eye size={15} /> {test ? "Prévia " + letter : "Ver prévia"}
                    </button>
                  ))}
                  {data.includeSales && (
                    <span className="sub">Atribuição de vendas por clique em até 7 dias</span>
                  )}
                </div>
              </div>
            </section>
            <section className="panel">
              <div className="panelHead">
                <span className="tagIcon">
                  <CalendarDays size={17} />
                </span>
                <h2>Programação</h2>
              </div>
              <div className="pad stack">
                <div className="switches">
                  <button aria-pressed={!schedule} onClick={() => setSchedule(false)}>
                    Agora
                  </button>
                  <button aria-pressed={schedule} onClick={() => setSchedule(true)}>
                    Agendar
                  </button>
                </div>
                {schedule && (
                  <label className="field">
                    Data e hora de Brasília
                    <input type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} />
                    {invalidDate && <span className="sub">Escolha uma data futura.</span>}
                  </label>
                )}
                <p className="sub">
                  Limite de {number(data.settings.dailyLimit)} e-mails por dia. Intervalo de{" "}
                  {data.settings.intervalDays} dias por endereço. A permissão será conferida novamente antes
                  do envio.
                </p>
                {errors || (
                  <div className="hint">
                    <Check size={17} />A lista será fixada ao confirmar. Os destinatários repetidos ou sem
                    autorização ficam de fora.
                  </div>
                )}
                <button
                  className="act green"
                  disabled={!review || p.busy || p.checking || !!problems.length || !!invalidDate}
                  onClick={() => setConfirm(true)}
                >
                  <Send size={16} />
                  {schedule ? "Agendar campanha" : "Enviar campanha"}
                </button>
              </div>
            </section>
          </div>
        </div>
      ) : (
        <div className="stack">
          <div className="between wrap">
            <div className="row wrap">
              <h2>Teste de campanha</h2>
              <span className="badge gray">{s.name}</span>
            </div>
            <div className="row wrap">
              {save}
              <button className="act" onClick={() => p.onEdit(0)}>
                <ArrowLeft size={16} />
                Voltar ao editor
              </button>
              {p.onTestVersion ? (
                <button className="act green" onClick={p.onReview}>
                  Revisar envio
                  <ArrowRight size={16} />
                </button>
              ) : (
                <span className="sub">Seu perfil permite preparar o e-mail. O envio requer permissão.</span>
              )}
            </div>
          </div>
          <div className="cols testGrid">
            <div className="stack">
              <section className="panel">
                <div className="panelHead">
                  <span className="tagIcon">
                    <FlaskConical size={17} />
                  </span>
                  <h2 className="fill">Versões do e-mail</h2>
                  <div className="switches">
                    {(Object.keys(modes) as Spec["mode"][]).map((k) => (
                      <button key={k} onClick={() => selectMode(k)} aria-pressed={k === s.mode}>
                        {modes[k]}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="pad stack">
                  <div className="sub">
                    {content
                      ? "Use o mesmo assunto e altere o conteúdo de cada e-mail."
                      : test
                        ? "Compare três assuntos mantendo o conteúdo e o remetente iguais."
                        : "Defina o assunto e a prévia que aparece ao lado dele."}
                  </div>
                  {(s.mode === "subject" ? [0, 1, 2] : [0]).map((k) => (
                    <div className="versionField" key={k}>
                      <span className={"letter variant" + k}>{letters[k]}</span>
                      <input
                        aria-label={"Assunto " + letters[k]}
                        value={s.subjects[k]}
                        maxLength={100}
                        placeholder={"Assunto da versão " + letters[k]}
                        onChange={(e) => {
                          const subjects = structuredClone(s.subjects);
                          subjects[k] = e.target.value;
                          update({ subjects });
                        }}
                      />
                      <button
                        className="iconBtn outline"
                        aria-label={"Prévia da versão " + letters[k]}
                        onClick={() => setPreview(k)}
                      >
                        <Eye size={16} />
                      </button>
                    </div>
                  ))}
                  {content && (
                    <div className="versions">
                      {s.versions.map((v, k) => (
                        <button key={k} onClick={() => p.onEdit(k)}>
                          <span className={"letter variant" + k}>{letters[k]}</span>
                          {v.length} blocos
                          <Pencil size={15} />
                        </button>
                      ))}
                    </div>
                  )}
                  <label className="field">
                    Texto de prévia
                    <input
                      maxLength={124}
                      value={s.preheader}
                      onChange={(e) => update({ preheader: e.target.value })}
                    />
                  </label>
                  {errors}
                </div>
              </section>
              {test && (
                <section className="panel">
                  <div className="panelHead">
                    <span className="tagIcon">
                      <Trophy size={18} />
                    </span>
                    <h2>Escolha da vencedora</h2>
                  </div>
                  <div className="pad stack">
                    <div className="dual">
                      <label className="field">
                        Critério
                        <select
                          value={s.metric}
                          onChange={(e) => update({ metric: e.target.value as Spec["metric"] })}
                        >
                          {Object.entries(metrics).map(([k, v]) =>
                            k === "sales" && !data.includeSales && s.metric !== k ? null : (
                              <option value={k} key={k} disabled={k === "sales" && !data.includeSales}>
                                {v}
                              </option>
                            ),
                          )}
                        </select>
                      </label>
                      <label className="field">
                        Tempo de teste
                        <select
                          value={s.hours}
                          onChange={(e) => update({ hours: Number(e.target.value) as Spec["hours"] })}
                        >
                          {slot.map((h) => (
                            <option value={h} key={h}>
                              {h} horas
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <div className="between wrap">
                      <span className="sub">Distribuição aleatória em três grupos iguais.</span>
                      <button className="act small soft" disabled={!each} onClick={() => setSimulate(true)}>
                        <Play size={14} />
                        Simular teste
                      </button>
                    </div>
                  </div>
                </section>
              )}
            </div>
            <aside className="panel">
              <div className="panelHead">
                <span className="tagIcon">
                  <Users size={17} />
                </span>
                <h2 className="fill">Distribuição do público</h2>
                <button className="iconBtn" aria-label="Editar público" onClick={p.onAudience}>
                  <Pencil size={16} />
                </button>
              </div>
              <div className="pad stack">
                <div>
                  <button className="textAction" onClick={p.onAudience}>
                    {group}
                  </button>
                  <div className="bigNum">
                    {p.checking && !review ? "…" : number(count)} <span>destinatários</span>
                  </div>
                </div>
                {test && (
                  <>
                    <div className="between">
                      <h4>Amostra do teste</h4>
                      <span className="badge">{s.split}%</span>
                    </div>
                    <input
                      aria-label="Percentual da amostra"
                      type="range"
                      step="3"
                      min="3"
                      max="90"
                      value={s.split}
                      onChange={(e) => update({ split: +e.target.value })}
                    />
                    <div className="testbar">
                      {letters.map((l, k) => (
                        <b key={l} className={"variant" + k} style={{ flex: each }} />
                      ))}
                      <b style={{ flex: remaining }} />
                    </div>
                    <div className="abLines">
                      {letters.map((l, k) => (
                        <div className="between" key={l}>
                          <span className="row">
                            <b className={"marker variant" + k} />
                            Versão {l}
                          </span>
                          <b>
                            {number(each)} <span className="sub">· {pct(each, count)}</span>
                          </b>
                        </div>
                      ))}
                    </div>
                    <hr />
                    <div className="between">
                      <b className="row">
                        <b className="marker" />
                        Versão vencedora
                      </b>
                      <b>
                        {number(remaining)} <span className="sub">· {pct(remaining, count)}</span>
                      </b>
                    </div>
                    <div className="hint">
                      <Info size={16} />
                      <span>
                        Uma versão por endereço. Em caso de empate ou menos de 100 e-mails aceitos por versão,
                        a equipe decide quem vence.
                      </span>
                    </div>
                  </>
                )}
              </div>
            </aside>
          </div>
        </div>
      )}
      {preview !== null && (
        <CrmDialog
          title={"Versão " + letters[preview]}
          icon={Eye}
          busy={testBusy}
          onClose={() => {
            setFeedback("");
            setPreview(null);
          }}
        >
          <div className="stack">
            <b>{version(s, preview).subject}</b>
            <p className="sub">{s.preheader}</p>
            <EmailPreview blocks={version(s, preview).blocks} sender={data.settings.sender} />
            {p.onTestVersion && (
              <button className="act" disabled={testBusy} onClick={() => void tryVersion(preview)}>
                <Send size={15} />
                Enviar esta versão para meu e-mail
              </button>
            )}
            {feedback && (
              <div role="status" className="hint">
                {feedback}
              </div>
            )}
          </div>
        </CrmDialog>
      )}
      {simulate && (
        <CrmDialog title="Simulação do teste A/B/C" icon={FlaskConical} onClose={() => setSimulate(false)}>
          <div className="stack">
            <div>
              <span className="badge amber">Dados fictícios</span>
            </div>
            <h3>{metrics[s.metric]} por versão</h3>
            {scores.map((n, k) => (
              <div className="row" key={k}>
                <span className={"letter variant" + k}>{letters[k]}</span>
                <div className="fill">
                  <div className="between">
                    <b>
                      {n} de {each}
                    </b>
                    {pct(n, each)}
                  </div>
                  <div className="simBar">
                    <b className={"variant" + k} style={{ width: pct(n, each).replace(",", ".") }} />
                  </div>
                </div>
              </div>
            ))}
            <div className="hint">
              {winner === null
                ? "Neste exemplo, a escolha cabe à equipe."
                : "Neste exemplo, a versão " +
                  letters[winner] +
                  " segue para os " +
                  number(remaining) +
                  " restantes."}{" "}
              Nenhum e-mail foi enviado.
            </div>
          </div>
        </CrmDialog>
      )}
      {confirm && (
        <CrmDialog
          title={schedule ? "Confirmar agendamento?" : "Confirmar envio?"}
          icon={Send}
          onClose={() => setConfirm(false)}
          busy={p.busy}
          footer={
            <>
              <button className="act" onClick={() => setConfirm(false)}>
                Voltar
              </button>
              <button
                className="act green"
                disabled={p.busy || p.checking || !review || !!problems.length}
                onClick={() => {
                  setConfirm(false);
                  p.onSend(when?.toISOString() ?? null);
                }}
              >
                {schedule ? "Confirmar agendamento" : "Confirmar envio"}
              </button>
            </>
          }
        >
          A campanha <b>{s.name}</b> será enviada por {data.settings.fromEmail} para até{" "}
          <b>{number(count)} destinatários</b>{" "}
          {when ? "em " + date.replace("T", " às ") + " (Brasília)" : "a partir de agora"}.{" "}
          {test && "A amostra recebe primeiro."}
        </CrmDialog>
      )}
    </>
  );
}
