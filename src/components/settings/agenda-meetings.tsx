import { CalendarDays, ChevronRight, Link2, ShieldCheck, Video } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formFieldClass } from "@/components/ui/form-field";
import { CONNECTOR_META, type ConnectorId, type GoogleVisibility } from "@/lib/agenda-connectors";
import { AgendaPanel } from "./agenda-panel";
import type { AgendaSettings } from "./agenda-settings-model";
import styles from "./agenda-client.module.css";

function GoogleCalendarIcon() {
  return (
    <svg viewBox="0 0 32 32" width="31" height="31" aria-hidden>
      <rect x="5" y="5" width="21" height="21" fill="white" />
      <path fill="#4285f4" d="M1 24V4a3 3 0 0 1 3-3h20v7H8v16Z" />
      <path fill="#1967d2" d="M1 24h7v7H4a3 3 0 0 1-3-3Z" />
      <path fill="#34a853" d="M8 24h16v7H8z" />
      <path fill="#188038" d="M24 1h4q3 0 3 3v4h-7z" />
      <path fill="#fbbc04" d="M24 8h7v16h-7z" />
      <path fill="#ea4335" d="M24 24h7l-7 7z" />
      <text x="16" y="20" fontFamily="Arial" fontSize="11" fontWeight="bold" textAnchor="middle" fill="#1a73e8">31</text>
    </svg>
  );
}

export type ConnectionStatus = {
  connector: Exclude<ConnectorId, "enlace-fijo">;
  state: "connected" | "error" | "disconnected" | "unavailable";
  primary?: boolean;
};

export function RoomSummary({ settings, status, onOpen }: {
  settings: AgendaSettings; status: ConnectionStatus | null; onOpen: () => void;
}) {
  const { connector, meetingLink } = settings;
  const google = connector === "google";
  const title = google ? "Google Agenda" : connector === "zoom" ? "Zoom" : "Sala de reunião";
  const description = connector === "enlace-fijo"
    ? meetingLink?.trim() ? "Link fixo" : "Sem link de reunião"
    : !status || status.connector !== connector ? "Consultando conexão…"
      : status.state === "connected"
        ? <>{google && status.primary && "Agenda principal · "}<b className="text-brand-text">{google ? "Conectada" : "Conectado"}</b></>
        : status.state === "unavailable" ? "Não foi possível consultar a conexão"
          : status.state === "error" ? "Reconectar conta" : "Conectar conta";
  return (
    <button type="button" className={styles.summary} onClick={onOpen}>
      {google ? <GoogleCalendarIcon /> : <span className={styles.tile}>{connector === "zoom" ? <Video size={17} /> : <Link2 size={17} />}</span>}
      <span><strong>{title}</strong><small>{description}</small></span>
      <ChevronRight size={17} aria-hidden />
    </button>
  );
}

const providers = ["google", "zoom", "enlace-fijo"] as const;

export function AgendaMeetings({ settings, patch }: {
  settings: AgendaSettings;
  patch: (update: Partial<AgendaSettings>) => void;
}) {
  return <>
    <AgendaPanel title="Sala de reunião" icon={Video}>
      <fieldset className={styles.choices}>
        <legend className="sr-only">Como gerar o link da reunião</legend>
        {providers.map(id => {
          const meta = CONNECTOR_META[id];
          return <label className={styles.choice} key={id}>
            <span className={styles.tile}>{id === "enlace-fijo" ? <Link2 size={16} /> : <Video size={16} />}</span>
            <span><strong>{id === "google" ? "Google Meet" : meta.label}</strong>
              <small>{id === "enlace-fijo" ? "Usar a mesma sala ou agendar sem link." : meta.description}</small>
            </span>
            <input type="radio" name="agenda-provider" value={id} checked={id === settings.connector}
              onChange={() => patch({ connector: id })} />
          </label>;
        })}
        {settings.connector === "enlace-fijo" && <div className="space-y-1.5">
          <Label htmlFor="meeting-link">Link da reunião (opcional)</Label>
          <Input id="meeting-link" type="url" value={settings.meetingLink ?? ""} placeholder="https://…"
            onChange={e => patch({ meetingLink: e.target.value || null })} />
          <p className="text-xs text-text-2">Deixe em branco para agendar sem enviar um link.</p>
        </div>}
      </fieldset>
    </AgendaPanel>
    {settings.connector === "google" && (
      <AgendaPanel icon={CalendarDays} title="Eventos do Google Agenda">
        <div className="space-y-2 p-4">
          <Label htmlFor="google-visibility">Visibilidade na Agenda e no Meu Dia</Label>
          <select id="google-visibility" className={formFieldClass} value={settings.googleVisibility}
            onChange={e => patch({ googleVisibility: e.target.value as GoogleVisibility })}>
            <option value="busy">Somente horários e disponibilidade</option>
            <option value="public">Incluir títulos de eventos públicos</option>
            <option value="hidden">Ocultar eventos do Google</option>
          </select>
          <p className="text-xs leading-relaxed text-text-2">Apenas eventos públicos podem exibir o título. Perfis restritos veem somente a disponibilidade. Descrições, convidados e links ficam no Google.</p>
          <div className={styles.note}><ShieldCheck size={16} aria-hidden />
            Os horários ocupados ficam bloqueados mesmo com os eventos ocultos.</div>
        </div>
      </AgendaPanel>
    )}
  </>;
}
