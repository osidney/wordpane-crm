import Link from "next/link";
import { ArrowRight, Settings2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { hasPermission } from "@/lib/auth/crm-access";
import type { SessionContext } from "@/lib/auth/session";
import { marketingAccess, marketingPermissions } from "@/server/email-marketing/access";
import { deactivateModule } from "./actions";

export function EmailMarketingSettings({ session }: { session: SessionContext }) {
  const canOpen = marketingAccess(session);
  const canConfigure = canOpen && marketingPermissions(session).configure;

  return (
    <section className="space-y-5 rounded-2xl border bg-card p-5">
      <div className="space-y-2">
        <h2 className="text-lg font-bold">Remetente e domínio</h2>
        <p className="text-sm text-text-2">
          Use o SMTP do CRM ou configure um servidor exclusivo para campanhas. Salve o remetente e o
          seletor DKIM para verificar os registros SPF, DKIM e DMARC do domínio.
        </p>
        {canConfigure && (
          <p className="text-sm text-text-2">
            Defina os limites de envio e marque “Habilitar envio de campanhas” quando estiver pronto.
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {canConfigure && (
          <Link href="/email-marketing?aba=configuracoes" className={buttonVariants()}>
            <Settings2 size={16} aria-hidden /> Configurar SMTP e DNS
          </Link>
        )}
        {canOpen && (
          <Link href="/email-marketing" className={buttonVariants({ variant: "outline" })}>
            Abrir módulo <ArrowRight size={16} aria-hidden />
          </Link>
        )}
        {!canConfigure && (
          <p className="w-full text-sm text-text-2">
            {canOpen
              ? "Para configurar o envio, seu perfil precisa da opção “Pode operar” em E-mail marketing."
              : "Para abrir o módulo, seu perfil precisa de acesso a E-mail marketing e da opção “Pode operar” em Contatos."}{" "}
            {hasPermission(session, "managePermissions") ? (
              <Link href="/settings/team/permissions" className="font-medium underline">
                Revisar permissões da equipe
              </Link>
            ) : (
              "Peça ao responsável pela equipe que revise suas permissões em Configurações → Equipe e acesso → Permissões."
            )}
          </p>
        )}
      </div>
      <div className="space-y-3 border-t pt-4">
        <h2 className="font-semibold">Desativar e-mail marketing</h2>
        <p className="text-sm text-text-2">
          A desativação pausa os envios e as automações. Os dados e o histórico ficam salvos.
          Ao reativar o módulo, habilite o envio e retome cada campanha ou automação que quiser continuar.
        </p>
        <form action={deactivateModule.bind(null, "email_marketing")}>
          <Button variant="outline">Desativar módulo</Button>
        </form>
      </div>
    </section>
  );
}
