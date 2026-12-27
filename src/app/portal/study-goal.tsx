"use client";
import { useEffect, useState } from "react";
import { CheckCircle2, ChevronDown, Target } from "lucide-react";
import type { PersonalGoal } from "@/lib/academy-plan";

const endpoint = "/portal/api/cursos/meta";
async function request(options: RequestInit): Promise<PersonalGoal> {
  const response = await fetch(endpoint, { cache: "no-store", ...options });
  if (!response.ok) throw new Error();
  return response.json();
}

export function StudyGoal() {
  const [goal, setGoal] = useState<PersonalGoal>();
  const [message, notice] = useState("");
  const [busy, wait] = useState(false);
  const [retry, refresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    request({ signal: controller.signal })
      .then(setGoal)
      .catch(() => {
        if (!controller.signal.aborted) notice("Não foi possível consultar sua meta.");
      });
    return () => controller.abort();
  }, [retry]);
  if (!goal) return message ? (
    <div className="ac-box ac-row" role="status">
      {message}
      <button onClick={() => { notice(""); refresh(retry + 1); }}>Tentar novamente</button>
    </div>
  ) : null;
  const target = goal.personal ?? goal.school;
  const remaining = Math.max(0, target - goal.completed);
  return (
    <section className="ac-box ac-goal">
      <div className="ac-row">
        <h2><Target /> Minha meta semanal</h2>
        <span className="ac-pill">
          {!remaining && <CheckCircle2 />}
          {goal.completed} de {target} {target === 1 ? "aula" : "aulas"}
        </span>
      </div>
      <progress aria-label="Aulas concluídas nesta semana" value={Math.min(goal.completed, target)} max={target} />
      <div className="ac-row">
        <p>
          {remaining ? remaining === 1 ? "Falta uma aula para atingir sua meta." :
            "Faltam " + remaining + " aulas para atingir sua meta." : "Você atingiu a meta desta semana!"}
        </p>
        <small>Segunda a domingo · Brasília</small>
      </div>
      <details>
        <summary>Meta e preferências de avisos <ChevronDown /></summary>
        <form className="ac-stack" onSubmit={async (event) => {
          event.preventDefault();
          if (busy) return;
          const values = new FormData(event.currentTarget);
          wait(true);
          notice("");
          try {
            setGoal(await request({
              method: "POST", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                personal: values.get("personal") ? Number(values.get("personal")) : null,
                muted: values.has("muted"),
                whatsapp: !values.has("muted") && values.has("whatsapp"),
              }),
            }));
            notice("Preferências salvas.");
          } catch {
            notice("Não foi possível salvar. Confira sua meta e tente novamente.");
          } finally {
            wait(false);
          }
        }}>
          <fieldset key={[goal.personal, goal.muted, goal.whatsapp].join("-")} className="ac-stack" disabled={busy}>
            <label>
              Minha meta em aulas
              <input type="number" name="personal" min={1} max={30} step={1}
                placeholder={String(goal.school)} defaultValue={goal.personal ?? ""} />
            </label>
            <small>Deixe em branco para seguir a meta da escola de {goal.school} {goal.school === 1 ? "aula" : "aulas"}. A equipe pode acompanhar sua meta e as novas conclusões da semana.</small>
            <label>
              <input type="checkbox" name="whatsapp" defaultChecked={goal.whatsapp} />
              Autorizo lembretes de cursos pelo WhatsApp do meu cadastro.
            </label>
            <label>
              <input type="checkbox" name="muted" defaultChecked={goal.muted} />
              Pausar lembretes e avisos de novas aulas em todos os canais.
            </label>
            <small>Ao pausar, a autorização de WhatsApp também será removida.</small>
            <button className="portal-button">{busy ? "Salvando…" : "Salvar preferências"}</button>
          </fieldset>
          {message && <span role="status">{message}</span>}
        </form>
      </details>
    </section>
  );
}
