import { extraLabels, type ExtraKind } from "@/server/agenda/unified-types";
import {
  Bot,
  Share2,
  CalendarClock,
  Receipt,
  ClipboardList,
  Phone,
  MessagesSquare,
  type LucideIcon,
} from "lucide-react";
const icons: Partial<Record<ExtraKind, LucideIcon>> = {
  agent: Bot,
  management: Bot,
  social: Share2,
  editorial: ClipboardList,
  billing: Receipt,
  invoice: Receipt,
  call: Phone,
  followup: MessagesSquare,
};
export const extraTypes = Object.fromEntries(
  Object.entries(extraLabels).map(([k, label]) => [
    k,
    { label, icon: icons[k as ExtraKind] ?? CalendarClock },
  ]),
) as Record<ExtraKind, { label: string; icon: LucideIcon }>;
