import { integrationModules, integrationLabels } from "@/lib/integration-permissions";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getSessionOrNull } from "@/lib/auth/session";
import { leerSesion } from "@/lib/auth/leer-sesion";
import { rolPuede } from "@/server/api-v1/acceso";
import { destinoVisible, validarAutorizacion } from "@/server/oauth/autorizar";
import { OAUTH_SCOPES, PERMISOS_OAUTH } from "@/server/oauth/nucleo";
import { negocioOAuth } from "@/server/oauth/puerta";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

/** Los parámetros que viajan de la página al POST, tal cual llegaron. */
const CAMPOS = ["response_type", "client_id", "redirect_uri", "state", "code_challenge", "code_challenge_method", "scope", "resource"];

function Aviso({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <Card className="crm-card overflow-hidden rounded-2xl">
      <CardHeader className="crm-brand-band">
        <CardTitle>{titulo}</CardTitle>
        <CardDescription className="crm-band-muted">{texto}</CardDescription>
      </CardHeader>
    </Card>
  );
}

/**
 * 069 — Pantalla de consentimiento del OAuth del MCP.
 *
 * Vive en la propia instancia, donde la persona ya inicia sesión: el
 * token que salga de aquí queda atado a ella y a este negocio. Dice qué app
 * pide acceso, a qué negocio, adónde volverá y con qué permisos; configurar
 * el agente solo lo puede conceder un dueño o administrador.
 */
export default async function AutorizarPage({ searchParams }: Props) {
  const negocio = await negocioOAuth();
  if (!negocio) notFound();

  const sp = await searchParams;
  const valor = (n: string) => {
    const v = sp[n];
    return typeof v === "string" ? v : null;
  };
  const v = await validarAutorizacion(negocio, { get: valor });
  if (!v.ok) {
    if ("redirigir" in v) redirect(v.redirigir);
    return <Aviso titulo="Não foi possível conectar o aplicativo" texto={v.mostrar} />;
  }
  const { peticion } = v;

  const session = await getSessionOrNull();
  if (!session || session.organizationId !== negocio.id) {
    // ¿Hay sesión pero de alguien sin acceso a este negocio? Mandarlo al login
    // sería un ciclo: se le explica.
    const cruda = await leerSesion(await headers()).catch(() => null);
    if (cruda) {
      return (
        <Aviso
          titulo="Sua conta não tem acesso a esta empresa"
          texto={`Você entrou como ${cruda.user.email}, que não faz parte de “${negocio.name}”. Peça um convite ou entre com outra conta.`}
        />
      );
    }
    const aqui = `/oauth/authorize?${new URLSearchParams(
      CAMPOS.flatMap((c) => (valor(c) !== null ? [[c, valor(c)!]] : []))
    ).toString()}`;
    redirect(`/login?next=${encodeURIComponent(aqui)}`);
  }

  const usuario = await leerSesion(await headers())
    .then((s) => s?.user ?? null)
    .catch(() => null);
  const permisos = OAUTH_SCOPES.filter((s) => peticion.scopes.includes(s));
  const vuelveA = destinoVisible(peticion.redirectUri);

  return (
    <Card className="crm-card overflow-hidden rounded-2xl" data-testid="consentimiento-oauth">
      <CardHeader className="crm-brand-band">
        <CardTitle>Conectar “{peticion.client.name}”</CardTitle>
        <CardDescription className="crm-band-muted">
          Este aplicativo solicita acesso a <span className="font-semibold text-white">{negocio.name}</span> em seu nome{usuario ? ` (${usuario.email})` : ""}. Ao autorizar, você voltará para{" "}
          <span className="break-all font-mono text-white">{vuelveA}</span>.
        </CardDescription>
      </CardHeader>
      <CardContent className="pt-4 sm:pt-5">
        <form method="post" action="/api/oauth/authorize" className="space-y-4">
          {CAMPOS.map((c) => {
            const x = valor(c);
            return x === null ? null : <input key={c} type="hidden" name={c} value={x} />;
          })}
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Permissões solicitadas:</legend>
            {permisos.map((s) => {
              const puede = rolPuede(session.role, s);
              return (
                <label key={s} className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    name="permiso"
                    value={s}
                    className="mt-1"
                    defaultChecked={puede && s === "read"}
                    disabled={!puede || s === "read"}
                  />
                  {/* Un checkbox deshabilitado no viaja: leer va siempre. */}
                  {s === "read" && <input type="hidden" name="permiso" value="read" />}
                  <span>
                    <span className="font-semibold">{PERMISOS_OAUTH[s].titulo}</span>
                    <span className="block text-xs text-text-3">
                      {puede ? PERMISOS_OAUTH[s].detalle : "Somente o proprietário ou um administrador da empresa pode autorizar este acesso."}
                    </span>
                  </span>
                </label>
              );
            })}
          </fieldset>
          {permisos.includes("configure") && <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="legacyConfiguration" value="1" disabled={!rolPuede(session.role,"configure")} />
            Usar acesso administrativo solicitado para configurar o agente e o CRM
          </label>}
          <fieldset className="grid gap-2">
            <legend className="mb-2 text-sm font-semibold">Módulos disponíveis para o aplicativo</legend>
            <input type="hidden" name="moduleSelection" value="1" />
            {integrationModules.map(module => <label key={module} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-subtle px-3 py-2 text-sm">
              {integrationLabels[module]}
              <select name={"module_" + module} className="rounded border bg-background px-2 py-1">
                <option value="">Sem acesso</option>
                <option value="read">Somente leitura</option>
                {permisos.includes("operate") && <option value="operate">Ler e operar</option>}
              </select>
            </label>)}
            <p className="text-xs text-text-2">O acesso administrativo substitui a seleção de módulos. Para operar, marque também a permissão de operação solicitada.</p>
          </fieldset>
          <p className="text-xs text-text-3">
            O aplicativo usará suas permissões nesta empresa. O envio de mensagens aos seus clientes fica bloqueado. Você pode revogar o acesso em Configurações → API.
          </p>
          <div className="flex gap-2">
            <Button type="submit" name="decision" value="permitir" className="flex-1">
              Permitir
            </Button>
            <Button type="submit" name="decision" value="cancelar" variant="outline">
              Cancelar
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
