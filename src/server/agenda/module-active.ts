import { getSql } from "@/lib/db";
import { agendaEnabled } from "./flag";

// Mesma regra do catálogo de módulos, incluindo instalações anteriores ao
// settings_module. Os horários padrão, sozinhos, não ativam uma agenda.
export async function calendarModuleActive(org: string): Promise<boolean> {
  if (!agendaEnabled()) return false;
  const [row] = await getSql()`select
    exists(select 1 from settings_module where organization_id=${org} and module='calendar')
    or exists(select 1 from calendar_settings where organization_id=${org})
    or exists(select 1 from google_credentials where organization_id=${org})
    or exists(select 1 from zoom_credentials where organization_id=${org})
    or exists(select 1 from booking where organization_id=${org}) as active`;
  return row?.active === true;
}
