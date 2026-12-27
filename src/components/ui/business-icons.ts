import {
  Wheat,
  BriefcaseBusiness,
  FolderKanban,
  Dumbbell,
  PawPrint,
  Scale,
  Scissors,
  Sparkles,
  Stethoscope,
  Utensils,
  type LucideIcon,
} from "lucide-react";
import type { ConversationBusiness } from "@/lib/business-conversation";

export const businessIcons: Record<ConversationBusiness, LucideIcon> = {
  agro: Wheat,
  projects: FolderKanban,
  legal: Scale,
  agency: BriefcaseBusiness,
  aesthetics: Sparkles,
  barber: Scissors,
  clinic: Stethoscope,
  petshop: PawPrint,
  gym: Dumbbell,
  food: Utensils,
};
