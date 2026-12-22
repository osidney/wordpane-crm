import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import {
  portalOrganization,
  portalSession,
} from "@/server/customer-portal/access";
import { marketingEnabled } from "@/server/marketing/access";
import { getSql } from "@/lib/db";
import { publication } from "@/server/marketing/social-api";
const sim = () => process.env.WORDPANE_LOCAL_SIMULATOR === "1";
export async function hasSocial(org: string, contact: string) {
  return !!(
    await getSql()`select 1 from marketing_social_post p join settings_module s on s.organization_id=p.organization_id and s.module='marketing' where p.organization_id=${org} and p.client_contact_id=${contact} and p.simulation=${sim()} limit 1`
  )[0];
}
async function decide(data: FormData) {
  "use server";
  const org = await portalOrganization(),
    member = org && (await portalSession(org));
  const parsed = z
    .object({
      id: z.uuid(),
      revision: z.uuid(),
      answer: z.enum(["client_changes", "client_approved"]),
      note: z.string().trim().max(1000),
    })
    .safeParse(Object.fromEntries(data));
  if (
    !org ||
    !member ||
    member.role !== "manager" ||
    !parsed.success ||
    !(await marketingEnabled(org))
  )
    redirect("/portal");
  const { id, revision, answer, note } = parsed.data;
  const path = "/portal?guia=publicacoes";
  if (answer === "client_changes" && !note) redirect(path + "&retorno=nota");
  const result =
    await getSql()`update marketing_social_post set state=${answer},client_note=${note},client_at=now(),client_member_id=${member.id} where organization_id=${org} and simulation=${sim()} and client_contact_id=${member.contactId} and id=${id} and client_revision=${revision} and state='client_review' returning id`;
  revalidatePath("/portal");
  redirect(path + (result.length ? "&retorno=ok" : "&retorno=alterado"));
}
export async function PortalSocial({
  org,
  contact,
  feedback,
}: {
  org: string;
  contact: string;
  feedback?: string;
}) {
  const rows =
    await getSql()`select id,client_revision,document,client_note,state,client_destinations from marketing_social_post where organization_id=${org} and client_contact_id=${contact} and simulation=${sim()} order by (state='client_review') desc,created_at desc`;
  const labels: Record<string, string> = {
    client_review: "Aguardando sua revisão",
    client_changes: "Ajustes solicitados",
    client_approved: "Aprovada",
    published: "Publicada",
    scheduled: "Agendada",
    partial: "Publicação parcial",
    cancelled: "Cancelada",
    failed: "Falha na publicação",
  };
  return (
    <section className="grid gap-4">
      {feedback && (
        <p role="status">
          {feedback === "ok"
            ? "Decisão registrada."
            : feedback === "nota"
              ? "Descreva os ajustes desejados antes de solicitar alterações."
              : "Esta publicação mudou. Confira a versão atual."}
        </p>
      )}
      {rows.map((row) => {
        if (row.state === "client_changes")
          return (
            <article key={row.id} className="rounded-2xl border bg-white p-5">
              <strong>Ajustes solicitados</strong>
              <p>{row.client_note}</p>
              <small>A equipe enviará uma nova versão para sua revisão.</small>
            </article>
          );
        const doc = publication.parse(row.document);
        return (
          <article
            key={row.id}
            className="min-w-0 rounded-2xl border bg-white p-5 shadow-sm"
          >
            <header className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <strong className="text-lg">{doc.title || "Publicação"}</strong>
              <span className="rounded-full bg-[var(--portal-wash)] px-3 py-1 text-sm font-semibold text-[var(--portal-accent-text)]">
                {labels[row.state] || "Em acompanhamento"}
              </span>
            </header>
            <div className="grid gap-5 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
              <div className="grid content-start gap-2">
                {[doc.media, ...(doc.extras ?? [])]
                  .filter(Boolean)
                  .map((src, i) =>
                    doc.type === "video" ? (
                      <video
                        key={i}
                        controls
                        preload="none"
                        className="w-full rounded-xl"
                        src={src}
                      />
                    ) : (
                      <a
                        key={i}
                        href={src}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          alt={"Arte " + (i + 1)}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          className="max-h-80 w-full rounded-xl bg-neutral-50 object-contain"
                          src={src}
                        />
                      </a>
                    ),
                  )}
                {!doc.media && <p>Publicação em texto</p>}
              </div>
              <div className="grid min-w-0 content-start gap-4 [overflow-wrap:anywhere]">
                <p>
                  {doc.schedule
                    ? "Data proposta · " +
                      new Date(doc.schedule).toLocaleString("pt-BR", {
                        timeZone: "America/Sao_Paulo",
                      }) +
                      " (Brasília)"
                    : "Data a definir"}
                </p>
                {row.client_destinations.map(
                  (d: { id: string; label: string }) => (
                    <div key={d.id}>
                      <strong>{d.label}</strong>
                      <p className="mt-2 whitespace-pre-wrap">
                        {doc.captions?.[d.id] || doc.caption}
                      </p>
                    </div>
                  ),
                )}
                {row.client_note && <p>Seu comentário · {row.client_note}</p>}
                {row.state === "client_review" && (
                  <div className="grid gap-3 border-t pt-3">
                    <small>
                      A aprovação libera a equipe para publicar. Nenhuma
                      postagem é feita neste momento.
                    </small>
                    <form action={decide}>
                      <input type="hidden" name="id" value={row.id} />
                      <input
                        type="hidden"
                        name="revision"
                        value={row.client_revision}
                      />
                      <input
                        type="hidden"
                        name="answer"
                        value="client_approved"
                      />
                      <input type="hidden" name="note" value="" />
                      <button type="submit" className="portal-button">
                        Aprovar conteúdo
                      </button>
                    </form>
                    <form action={decide} className="grid gap-3">
                      <input
                        type="hidden"
                        name="answer"
                        value="client_changes"
                      />
                      <input type="hidden" name="id" value={row.id} />
                      <input
                        type="hidden"
                        name="revision"
                        value={row.client_revision}
                      />
                      <label>
                        Comentário para a equipe
                        <textarea
                          required
                          name="note"
                          className="mt-2 block w-full rounded-xl border p-3"
                          rows={3}
                          maxLength={1000}
                          placeholder="Descreva os ajustes, se necessário."
                        />
                      </label>
                      <button
                        type="submit"
                        className="justify-self-start rounded-full border px-4 py-2 font-semibold"
                      >
                        Solicitar ajustes
                      </button>
                    </form>
                  </div>
                )}
              </div>
            </div>
          </article>
        );
      })}
    </section>
  );
}
