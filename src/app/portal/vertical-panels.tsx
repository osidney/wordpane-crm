import { getSettings } from "@/server/agenda/settings";
import { aestheticsPortalView } from "@/server/aesthetics/service";
import { petshopPortalView } from "@/server/petshop/service";
import { categories as petCategories, petStatuses } from "@/server/petshop/model";

const dateOnly = (value: string) => value.split("-").reverse().join("/");
const appointmentStates: Record<string,string> = {
  agendada:"Agendado", realizada:"Concluído", no_show:"Faltou", cancelada:"Cancelado",
};
const packageStates: Record<string,string> = {
  active:"Ativo", expired:"Vencido", scheduled:"A iniciar", exhausted:"Utilizado", cancelled:"Cancelado",
};

export function AestheticsPanel({ data }: { data: NonNullable<Awaited<ReturnType<typeof aestheticsPortalView>>> }) {
  const dateTime = new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeStyle:"short",timeZone:data.timezone});
  return <div className="portal-stack">
    <section className="portal-section"><h2>Meus pacotes</h2>
      {data.packages.length ? data.packages.map(p => <div className="portal-data-row" key={p.id}>
        <div><strong>{p.name}</strong><small>{p.procedure} · {p.used} de {p.total} sessões utilizadas{p.expiresOn ? " · Válido até "+dateOnly(p.expiresOn) : ""}</small></div>
        <span className="portal-badge">{packageStates[p.status]} · {p.balance} disponíveis</span>
      </div>) : <p className="portal-empty">Nenhum pacote registrado.</p>}
    </section>
    <section className="portal-section"><h2>Meus atendimentos</h2>
      {data.appointments.length ? data.appointments.map(a => <div className="portal-data-row" key={a.id}>
        <div><strong>{a.procedure}</strong><small>{dateTime.format(new Date(a.startsAt))} · {a.professional}</small></div>
        <span className="portal-badge">{appointmentStates[a.status] ?? a.status}</span>
      </div>) : <p className="portal-empty">Nenhum atendimento registrado.</p>}
    </section>
  </div>;
}

export async function PetshopPanel({ data, org }: { data: Awaited<ReturnType<typeof petshopPortalView>>; org: string }) {
  const { timezone } = await getSettings(org);
  const dateTime = new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeStyle:"short",timeZone:timezone});
  return <div className="portal-stack">
    <section className="portal-section"><h2>Meus pets</h2>
      {data.pets.map(p => <div className="portal-data-row" key={p.id}>
        <div><strong>{p.name}</strong><small>{[p.species,p.breed,p.size].filter(Boolean).join(" · ")}</small></div>
        {p.birthday && <span className="portal-badge">Nascimento · {dateOnly(p.birthday)}</span>}
      </div>)}
    </section>
    <section className="portal-section"><h2>Reservas e atendimentos</h2>
      {data.bookings.length ? data.bookings.map(b => <div className="portal-data-row" key={b.id}>
        <div><strong>{b.pet} · {b.service}</strong><small>{dateTime.format(new Date(b.starts))} · {petCategories[b.category]}</small></div>
        <span className="portal-badge">{petStatuses[b.status]}</span>
      </div>) : <p className="portal-empty">Nenhuma reserva registrada.</p>}
    </section>
    <section className="portal-section"><h2>Pacotes dos pets</h2>
      {data.packages.length ? data.packages.map(p => <div className="portal-data-row" key={p.id}>
        <div><strong>{p.title}</strong><small>{p.pet} · {p.service}{p.expires?" · Até "+dateOnly(p.expires):""}</small></div>
        <span className="portal-badge">{p.remaining} no saldo</span>
      </div>) : <p className="portal-empty">Nenhum pacote registrado.</p>}
    </section>
  </div>;
}
