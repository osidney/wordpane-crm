import { verticalCatalog, type VerticalId } from "./verticals";

export const conversationBusinesses = { ...verticalCatalog, gym: { name: "Academias", path: "/academias" } };
export type ConversationBusiness = VerticalId | "gym";

export type BusinessConversationRecord = {
  id: string;
  title: string;
  detail: string;
  status?: string;
  tone?: "active" | "attention" | "neutral";
  date?: { label: string; value: string; dayOnly?: boolean };
  href: string;
};

export type BusinessConversationGroup = {
  module: ConversationBusiness;
  records: BusinessConversationRecord[];
};
