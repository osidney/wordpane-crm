import { KeyRound, Mail, Monitor, ShieldCheck } from "lucide-react";
import {
  portalSecurity,
  type PortalMember,
} from "@/server/customer-portal/access";
import { PortalForm } from "@/components/customer-portal/forms";
import { savePassword, requestPasswordCode, revokeSession } from "./actions";

export async function SecurityPanel({ member }: { member: PortalMember }) {
  const sessions = await portalSecurity(member);
  const label = sessions[0]?.has_password ? "Redefinir senha" : "Criar senha";
  return (
    <div className="portal-stack">
      <section className="portal-section">
        <h2 className="flex items-center gap-2">
          <ShieldCheck size={20} />
          Acesso e proteção
        </h2>
        <div className="portal-data-row">
          <div>
            <strong className="flex items-center gap-2">
              <Mail size={18} />
              Código por e-mail
            </strong>
            <small>{member.email}</small>
          </div>
          <span className="portal-badge">Ativo</span>
        </div>
        <div className="portal-data-row">
          <div>
            <strong>Verificação em duas etapas</strong>
            <small>Configure ao criar ou redefinir a senha.</small>
          </div>
          <span className="portal-badge">
            {sessions[0]?.two_step ? "Ativa" : "Desativada"}
          </span>
        </div>
        <details className="py-3">
          <summary className="cursor-pointer font-semibold">
            <KeyRound className="mx-2 inline" size={18} />
            {label}
          </summary>
          <p className="mt-3">
            Confirme seu e-mail com um código específico para esta alteração. Ao
            salvar, as outras sessões serão encerradas.
          </p>
          <PortalForm
            action={requestPasswordCode}
            label="Solicitar código para a senha"
          />
          <PortalForm action={savePassword} label="Salvar senha">
            <label>
              Código de confirmação
              <input
                name="code"
                autoComplete="one-time-code"
                inputMode="numeric"
                pattern="[0-9]{6}"
                required
                maxLength={6}
                placeholder="000000"
              />
            </label>
            {sessions[0]?.two_step && (
              <label>
                Senha atual
                <input
                  required
                  type="password"
                  name="currentPassword"
                  autoComplete="current-password"
                  maxLength={128}
                />
              </label>
            )}
            <div className="portal-form-grid">
              <label>
                Nova senha
                <input
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={12}
                  maxLength={128}
                  name="password"
                  placeholder="Mínimo de 12 caracteres"
                />
              </label>
              <label>
                Confirmar senha
                <input
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={12}
                  maxLength={128}
                  name="confirm"
                />
              </label>
            </div>
            <label className="portal-check">
              <input
                type="checkbox"
                name="twoStep"
                key={String(sessions[0]?.two_step)}
                defaultChecked={!!sessions[0]?.two_step}
              />
              Exigir senha e código por e-mail em todos os acessos
            </label>
            <small>
              Com duas etapas, se esquecer a senha, você precisará de um novo
              convite do gestor. Desmarque para desativar ao salvar a senha.
            </small>
          </PortalForm>
        </details>
      </section>
      <section className="portal-section">
        <h2 className="flex items-center gap-2">
          <Monitor size={20} />
          Sessões ativas
        </h2>
        {sessions.map((s) => (
          <div key={s.session_id} className="portal-data-row">
            <div>
              <strong>{s.device}</strong>
              {s.started_at && (
                <small>
                  Início em{" "}
                  {new Date(s.started_at).toLocaleString("pt-BR", {
                    timeZone: "America/Sao_Paulo",
                  })}{" "}
                  · Brasília
                </small>
              )}
            </div>
            {s.current_session ? (
              <span className="portal-badge">Sessão atual</span>
            ) : (
              <details>
                <summary className="cursor-pointer font-semibold">
                  Encerrar sessão
                </summary>
                <PortalForm
                  action={revokeSession.bind(null, s.session_id)}
                  label="Encerrar sessão"
                >
                  <label className="portal-check">
                    <input type="checkbox" name="confirm" required />
                    Desconectar este dispositivo
                  </label>
                </PortalForm>
              </details>
            )}
          </div>
        ))}
      </section>
    </div>
  );
}
