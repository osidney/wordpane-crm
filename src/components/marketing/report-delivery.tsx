"use client";
import { askCrm } from "@/components/ui/ask-crm";
import { useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import { reportDestinations } from "@/server/marketing/report-destinations";
import { zonedWallClockToUtc } from "@/lib/time/slots";
export function Delivery({ link }: { link: string }) {
  const [dest, set] =
      useState<Awaited<ReturnType<typeof reportDestinations>>>(),
    [wa, toggle] = useState(false),
    [msg, tell] = useState(""),
    [search, find] = useState(""),
    [busy, wait] = useState(false),
    [sent, done] = useState(false);
  const expires = useRef(Date.now() + 6 * 86400000),
    key = useRef("");
  async function load(query: string) {
    wait(true);
    tell("");
    try {
      const r = await reportDestinations(query);
      set(r);
      if (!r) tell("Acesso indisponível.");
      else if (!r.email.length) toggle(true);
    } catch {
      tell("Não foi possível listar os destinos.");
    } finally {
      wait(false);
    }
  }
  const input = "block w-full min-w-0 rounded-lg border bg-card p-2";
  return (
    <div className="space-y-3">
      {!dest ? (
        <Button disabled={busy} variant="outline" onClick={() => load("")}>
          Agendar envio do link
        </Button>
      ) : !dest.whatsapp && !dest.email.length ? (
        <p>Conecte uma caixa de e-mail ou habilite a Agenda e o WhatsApp.</p>
      ) : sent ? null : (
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy || dest.simulation) return;
            const f = new FormData(e.currentTarget),
              id = String(f.get("target")),
              recipient = wa
                ? dest.chats.find((c) => c.id === id)?.name
                : String(f.get("email")),
              when = String(f.get("when")),
              date = when.slice(0, 10),
              time = when.slice(11, 16),
              due = zonedWallClockToUtc(date, time, dest.timezone);
            if (
              !recipient ||
              !due ||
              due.getTime() <= Date.now() + 60000 ||
              due.getTime() > expires.current
            )
              return tell(
                "Escolha um destinatário e um horário entre um minuto e seis dias a partir de agora.",
              );
            if (
              !(await askCrm({title:"Agendar relatório?", message:"Agendar o link privado para " +
                  recipient +
                  " via " +
                  (wa ? "WhatsApp" : "e-mail") +
                  " em " +
                  date.split("-").reverse().join("/") +
                  " às " +
                  time +
                  "? Quem receber o link poderá ver o relatório.", confirmLabel:"Agendar envio", tone:"success"}))
            )
              return;
            const body =
              "Seu relatório de marketing está disponível por tempo limitado. Acesse o PDF pelo link privado " +
              link;
            wait(true);
            tell("");
            key.current ||= crypto.randomUUID();
            try {
              const res = await fetch(
                wa ? "/api/agenda/chat" : "/api/mailbox",
                {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify(
                    wa
                      ? {
                          action: "message",
                          id: key.current,
                          target: { conversationId: id },
                          date,
                          time,
                          body,
                        }
                      : {
                          action: "compose",
                          message: {
                            id: key.current,
                            mailbox: id,
                            subject: "Relatório de marketing",
                            body,
                            to: [recipient],
                            cc: [],
                            bcc: [],
                            mode: "send",
                            due: due.toISOString(),
                          },
                        },
                  ),
                },
              );
              if (!res.ok) throw Error();
              done(true);
              tell(
                "Envio agendado. Confira em " +
                  (wa ? "Agenda." : "Caixa de e-mail."),
              );
            } catch {
              tell(
                "Não foi possível confirmar. Confira os agendamentos antes de repetir.",
              );
            } finally {
              wait(false);
            }
          }}
        >
          <label>
            Canal
            <select
              className={input}
              value={wa ? "wa" : "email"}
              onChange={(e) => {
                toggle(e.target.value === "wa");
                tell("");
              }}
            >
              {dest.email.length > 0 && <option value="email">E-mail</option>}
              {dest.whatsapp && <option value="wa">WhatsApp</option>}
            </select>
          </label>
          {wa ? (
            <>
              <label>
                Nome ou telefone
                <input
                  className={input}
                  value={search}
                  maxLength={100}
                  onChange={(e) => {
                    find(e.target.value);
                    set({ ...dest, chats: [] });
                  }}
                />
              </label>
              <Button
                type="button"
                variant="outline"
                disabled={busy || search.trim().length < 3}
                onClick={() => load(search)}
              >
                Buscar conversas
              </Button>
            </>
          ) : (
            <label>
              E-mail do destinatário
              <input type="email" required className={input} name="email" />
            </label>
          )}
          <label>
            {wa ? "Conversa individual" : "Remetente"}
            <select
              key={wa ? search : "email"}
              required
              name="target"
              defaultValue=""
              className={input}
            >
              <option value="">Selecione</option>
              {(wa ? dest.chats : dest.email).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Data e hora · {dest.timezone}
            <input
              className={input}
              name="when"
              type="datetime-local"
              required
            />
          </label>
          <small>
            Agende até seis dias à frente. Revogar o link invalida o acesso, mas
            não cancela a mensagem.{" "}
            {dest.simulation ? "Envio bloqueado no simulador." : ""}
          </small>
          <Button type="submit" disabled={busy || dest.simulation}>
            Revisar agendamento
          </Button>
        </form>
      )}
      <p role="status">{msg}</p>
    </div>
  );
}
