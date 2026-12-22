import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { leerSesion } from "@/lib/auth/leer-sesion";
import { getEnv } from "@/lib/env";
import { connection, signConsent, supportedOrigin } from "@/server/auth/native-grants";
import AccessLayout from "../login/access-layout";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" } as const;

export default async function ConnectPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const request = connection.safeParse(await searchParams);
  const origin = new URL(getEnv().APP_BASE_URL).origin;
  if (!request.success || !supportedOrigin(origin)) {
    return <AccessLayout><p role="alert">Conexão inválida. Abra o aplicativo e confira o endereço seguro do CRM.</p></AccessLayout>;
  }
  const source = await leerSesion(await headers());
  if (!source) {
    const next = "/app-connect?" + new URLSearchParams(request.data).toString();
    redirect("/login?next=" + encodeURIComponent(next));
  }
  const expires = Date.now() + 5 * 60_000;
  const signature = signConsent(source.session.id, request.data, expires);

  return <AccessLayout>
    <section className="mx-auto grid w-full max-w-sm gap-4 rounded-2xl border bg-card p-5 shadow-sm">
      <span className="grid size-10 place-items-center rounded-xl bg-brand-tint text-brand-text">
        <Smartphone size={21} aria-hidden />
      </span>
      <h1 className="text-xl font-bold">Conectar o aplicativo?</h1>
      <div className="break-all rounded-xl bg-subtle p-3 text-sm">
        <p className="font-semibold">{source.user.email}</p>
        <p className="text-text-2">{origin}</p>
      </div>
      <p className="text-sm">O aplicativo terá acesso ao CRM com as mesmas permissões da sua conta. Você poderá encerrar essa sessão separadamente.</p>
      <p className="text-sm font-semibold">Autorize somente se iniciou a conexão no seu próprio aplicativo. Nunca autorize links enviados por outras pessoas.</p>
      <form action="/api/app/authorize" method="post" className="flex flex-wrap justify-end gap-2">
        <input type="hidden" name="state" value={request.data.state} />
        <input type="hidden" name="challenge" value={request.data.challenge} />
        <input type="hidden" name="expires" value={expires} />
        <input type="hidden" name="signature" value={signature} />
        <Button type="submit" variant="outline" name="choice" value="deny">Cancelar</Button>
        <Button type="submit" name="choice" value="allow">Autorizar acesso</Button>
      </form>
    </section>
  </AccessLayout>;
}
