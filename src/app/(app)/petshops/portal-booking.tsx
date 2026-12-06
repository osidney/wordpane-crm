import { PortalForm } from "@/components/customer-portal/forms";
import { dayIsoInTz } from "@/lib/time/slots";
import { getSettings } from "@/server/agenda/settings";
import { portalPermissions, type PortalMember } from "@/server/customer-portal/access";
import { petshopPortalServices } from "@/server/petshop/service";
import { reservePetshopPortal } from "./portal-action";

export async function PetshopPortalBooking({ member, pets, packages = [] }: {
  member: PortalMember;
  pets: { id: string; name: string }[];
  packages?: { id: string; pet: string; title: string; remaining: number }[];
}) {
  if (!pets.length || !portalPermissions(member.role).support) return null;
  const [services, { timezone }] = await Promise.all([petshopPortalServices(member.org), getSettings(member.org)]);
  if (!services.length) return null;
  const today = dayIsoInTz(new Date(), timezone);
  const money = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
  return <section className="portal-section">
    <h2>Agendar um serviço</h2>
    <PortalForm action={reservePetshopPortal} label="Confirmar reserva">
      <div className="portal-form-grid">
        <label>Pet<select name="pet" required defaultValue=""><option value="">Selecione</option>{pets.map(pet => <option key={pet.id} value={pet.id}>{pet.name}</option>)}</select></label>
        <label>Serviço<select name="service" required defaultValue=""><option value="">Selecione</option>{services.map(service =>
          <option key={service.id} value={service.id}>{service.name}{portalPermissions(member.role).finance ? " · "+money.format(service.price_cents/100) : ""}</option>)}</select></label>
        <label>Data de entrada<input name="day" type="date" min={today} required /></label>
        <label>Horário de entrada<input name="time" type="time" required /></label>
        <label>Data de saída<input name="endDay" type="date" min={today} /></label>
        <label>Horário de saída<input name="endTime" type="time" /></label>
      </div>
      {packages.some(item => item.remaining > 0) && <label>Usar crédito de pacote<select name="package" defaultValue="">
        <option value="">Reserva avulsa</option>{packages.filter(item => item.remaining > 0).map(item => <option key={item.id} value={item.id}>{item.pet} · {item.title}</option>)}
      </select></label>}
      <p>Deixe a saída em branco para usar a duração padrão do serviço.</p>
    </PortalForm>
  </section>;
}
