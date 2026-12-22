import { askCrm } from "@/components/ui/ask-crm";
import { useState } from "react";
import type { Course, Grant } from "@/lib/academy";
import { Button } from "@/components/ui/button";
import { KeyRound, Workflow, Pencil, Trash2 } from "lucide-react";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { Panel, stack, row, muted, field, date, type Props } from "./shared";

function local(time: string | null) {
  if (!time) return "";
  const d = new Date(time);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}
const iso = (v: string) => (v ? new Date(v).toISOString() : null);
export function Access({
  data,
  current,
  canSend,
  busy,
  mutate,
}: Props & { current?: Course; canSend: boolean; busy: boolean }) {
  const { courses, grants, members, services } = data;
  const empty = {
    id: "",
    memberId: null,
    serviceId: null,
    courseId: current?.id || courses[0]?.id || "",
    startsAt: null,
    endsAt: null,
  };
  const [g, set] = useState<Grant>(empty);
  const [service, byService] = useState(!!services.length);
  const [review, show] = useState(false);
  const [email, mail] = useState(false);
  const [whatsapp, chat] = useState(false);
  const course = courses.find((c) => c.id === g.courseId);
  const title = (x: Grant) =>
    x.memberId
      ? members.find((m) => m.id === x.memberId)?.email || "Aluno indisponível"
      : services.find((s) => s.id === x.serviceId)?.name ||
        "Serviço indisponível";
  function edit(x: Grant) {
    set(x);
    byService(x === empty ? !!services.length : !!x.serviceId);
    mail(false);
    chat(false);
  }
  const invite = !service && !g.startsAt && course?.published && !g.id;
  if (!courses.length)
    return (
      <Panel title="Matrículas e acessos" icon={KeyRound}>
        Salve o primeiro curso no editor para liberar acessos.
      </Panel>
    );
  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
      <Panel
        title={g.id ? "Editar acesso" : "Liberar treinamento"}
        icon={KeyRound}
      >
        <form
          id="academy-access"
          className={stack}
          onSubmit={(e) => {
            e.preventDefault();
            show(true);
          }}
        >
          <label>
            Curso
            <select
              required
              className={field}
              value={g.courseId}
              onChange={(e) => set({ ...g, courseId: e.target.value })}
            >
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                  {c.published ? "" : " · Rascunho"}
                </option>
              ))}
            </select>
          </label>
          {!course?.published && (
            <p className={muted}>
              O acesso só ficará disponível após a publicação do curso.
            </p>
          )}
          <label>
            Critério de acesso
            <select
              className={field}
              value={service ? "service" : "person"}
              onChange={(e) => {
                byService(e.target.value === "service");
                set({ ...g, memberId: null, serviceId: null });
              }}
            >
              <option value="service">Serviço contratado</option>
              <option value="person">Aluno individual</option>
            </select>
          </label>
          <label>
            {service ? "Plano ou serviço" : "Aluno do portal"}
            <select
              className={field}
              required
              value={g.serviceId || g.memberId || ""}
              onChange={(e) =>
                set({
                  ...g,
                  ...(service
                    ? { serviceId: e.target.value }
                    : { memberId: e.target.value }),
                })
              }
            >
              <option value="">Selecione uma opção</option>
              {service
                ? services.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))
                : members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} · {m.email}
                    </option>
                  ))}
            </select>
          </label>
          {service ? (
            <p className={muted}>
              {services.length
                ? "A regra vale para clientes com o serviço ativo, dentro do período definido."
                : "Cadastre um serviço ou escolha um aluno individual."}
            </p>
          ) : (
            !members.length && (
              <p className={muted}>
                Convide um aluno para o portal antes de liberar o acesso.
              </p>
            )
          )}
          <div className="grid gap-3 2xl:grid-cols-2">
            <label>
              Início (opcional)
              <input
                type="datetime-local"
                className={field}
                value={local(g.startsAt)}
                onChange={(e) => set({ ...g, startsAt: iso(e.target.value) })}
              />
            </label>
            <label>
              Fim (opcional)
              <input
                type="datetime-local"
                min={local(g.startsAt)}
                className={field}
                value={local(g.endsAt)}
                onChange={(e) => set({ ...g, endsAt: iso(e.target.value) })}
              />
            </label>
          </div>
          <p className={muted}>
            Sem datas, a regra começa agora e não expira. Horários locais.
          </p>
          {invite && (
            <div className="space-y-2 rounded-xl bg-brand-tint p-4">
              <strong>Convite de boas-vindas</strong>
              <p>Enviar o link do portal ao aluno.</p>
              <div className="flex flex-wrap gap-4">
                <label>
                  <input
                    type="checkbox"
                    checked={email}
                    onChange={(e) => mail(e.target.checked)}
                  />{" "}
                  E-mail
                </label>
                {canSend && (
                  <label>
                    <input
                      type="checkbox"
                      checked={whatsapp}
                      onChange={(e) => chat(e.target.checked)}
                    />{" "}
                    WhatsApp (conversa individual ativa há menos de 24 h)
                  </label>
                )}
              </div>
            </div>
          )}
          <div className={row}>
            {g.id && (
              <Button
                variant="outline"
                type="button"
                onClick={() => edit(empty)}
              >
                Cancelar
              </Button>
            )}
            <Button className="ml-auto">Revisar liberação</Button>
          </div>
        </form>
      </Panel>
      <Panel title="Regras de acesso" icon={Workflow}>
        {!grants.length && <p className={muted}>Nenhum acesso registrado.</p>}
        <div className="divide-y">
          {grants.map((x) => (
            <article className={row + " py-3"} key={x.id}>
              <div className="min-w-0">
                <strong>{title(x)}</strong>
                <p>{courses.find((c) => c.id === x.courseId)?.title}</p>
                <p className={muted}>
                  {x.startsAt ? date(x.startsAt) : "Imediato"} ·{" "}
                  {x.endsAt ? "Até " + date(x.endsAt) : "Sem vencimento"}
                </p>
              </div>
              <div>
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={"Editar acesso de " + title(x)}
                  onClick={() => {
                    edit(x);
                    document.getElementById("academy-access")?.scrollIntoView();
                  }}
                >
                  <Pencil size={16} />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={"Revogar acesso de " + title(x)}
                  onClick={async () => {
                    if (
                      (await askCrm({
                        title: "Revogar acesso?",
                        message:
                          "O acesso por esta regra será encerrado. Outras liberações válidas serão mantidas.",
                        confirmLabel: "Revogar acesso",
                        tone: "danger",
                        subject: title(x),
                      })) &&
                      (await mutate({ action: "revoke", id: x.id })) &&
                      x.id === g.id
                    )
                      edit(empty);
                  }}
                >
                  <Trash2 size={16} />
                </Button>
              </div>
            </article>
          ))}
        </div>
      </Panel>
      {review && (
        <ConfirmActionDialog
          title={
            service || g.id ? "Confirmar liberação?" : "Confirmar matrícula?"
          }
          icon={KeyRound}
          confirmVariant="default"
          cancelLabel="Cancelar"
          confirmLabel={
            service || g.id ? "Confirmar liberação" : "Confirmar matrícula"
          }
          subject={course?.title}
          busy={busy}
          onClose={() => show(false)}
          onConfirm={async () => {
            const result = await mutate({
              action: "grant",
              grant: g,
              ...(invite ? { welcome: { email, whatsapp } } : {}),
            });
            show(false);
            if (result) edit(empty);
          }}
        >
          <p>
            {service ? "Serviço" : "Aluno"} · {title(g)}
          </p>
          <p>
            {g.startsAt ? date(g.startsAt) : "Imediato"} ·{" "}
            {g.endsAt ? "Até " + date(g.endsAt) : "Sem vencimento"}
          </p>
          <p>
            {invite && (email || whatsapp)
              ? "Enviar convite por " +
                [email && "e-mail", whatsapp && "WhatsApp"]
                  .filter(Boolean)
                  .join(" e ")
              : "Nenhum convite será enviado."}
          </p>
        </ConfirmActionDialog>
      )}
    </div>
  );
}
