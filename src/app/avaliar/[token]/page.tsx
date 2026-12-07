import { Star } from "lucide-react";
import { notFound,redirect } from "next/navigation";
import { feedbackLabels,feedbackScore } from "@/lib/support-feedback";
import { getBranding } from "@/server/branding";
import { publicFeedback,savePublicFeedback } from "@/server/feedback/service";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";
export const metadata = { title:"Avaliação de atendimento", robots:{index:false,follow:false}, referrer:"no-referrer" as const };

async function rate(token:string, form:FormData) {
  "use server";
  const input = form.get("score");
  const score = input === null ? undefined : feedbackScore.safeParse(input).data;
  const comment = form.get("comment");
  if ((input !== null && score === undefined) || typeof comment !== "string" || comment.length > 1000) notFound();
  if (!await savePublicFeedback(token,score,comment.trim() || null)) notFound();
  redirect("/avaliar/" + token + "?obrigado=1");
}

export default async function FeedbackPage({params,searchParams}:{
  params:Promise<{token:string}>;searchParams:Promise<{obrigado?:string}>;
}) {
  const {token} = await params;
  const {obrigado} = await searchParams;
  const feedback = await publicFeedback(token);
  if (!feedback) notFound();
  const brand = await getBranding(feedback.organizationId);
  return <main className="mx-auto max-w-xl space-y-4 px-4 py-8 sm:py-14">
    <header className="crm-brand-band rounded-2xl border p-6 sm:p-8">
      <Star size={24} aria-hidden/>
      <p className="crm-band-muted mt-3 text-sm">{brand.name}</p>
      <h1 className="mt-1 text-2xl font-bold tracking-tight">Avalie seu atendimento</h1>
    </header>
    <section className="space-y-4 rounded-2xl border bg-card p-5 sm:p-7">
      {feedback.score !== null && <div role="status">
        <h2 className="text-lg font-semibold">Obrigado pela avaliação!</h2>
        <p className="mt-1 text-sm text-text-2">Sua nota foi {feedback.score} de 5.</p>
      </div>}
      {feedback.comment === null && (feedback.score === null || obrigado !== "1") && <form action={rate.bind(null,token)} className="space-y-4">
        {feedback.score === null && <fieldset className="grid gap-2">
          <legend className="mb-3 text-base font-semibold">Como você avalia o atendimento que recebeu?</legend>
          {feedbackLabels.map((label,index)=><label key={label} className="flex min-h-11 items-center gap-3 rounded-xl border px-3 py-2 text-sm has-[:checked]:border-brand has-[:checked]:bg-brand-tint">
            <input type="radio" name="score" value={index+1} required />{label}
          </label>)}
        </fieldset>}
        <label className="block space-y-2 text-sm"><span>Comentário opcional</span>
          <textarea name="comment" maxLength={1000} rows={3} className="w-full rounded-xl border bg-background p-3" />
        </label>
        <Button type="submit">{feedback.score === null ? "Enviar avaliação" : "Enviar comentário"}</Button>
      </form>}
    </section>
  </main>;
}
