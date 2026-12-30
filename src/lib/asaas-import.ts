import type { Cycle } from "./recurring-billing";

export type ImportEnvironment = "sandbox" | "production";
export type ImportContact = { id: string; name: string; hint?: string };
export type ImportSnapshot = {
  id: string;
  customer: string;
  description: string;
  value: number;
  cycle: Cycle;
  nextDueDate: string | null;
  status: string;
};
export type ImportItem = ImportSnapshot & {
  name: string;
  match: "document" | "payer" | "ambiguous" | "missing" | "conflict";
  contact: ImportContact | null;
  linked: boolean;
  invoiceNumber?: string;
  reason?: string;
  lastFour?: string;
};
export type ImportPreview = {
  simulated?: boolean;
  environment: ImportEnvironment;
  items: ImportItem[];
  hasMore: boolean;
  nextOffset: number;
  warning?: string;
  canLinkContacts: boolean;
};
export type ImportChoice = ImportSnapshot & { contactId: string | null };
export type ImportResult = {
  batchId: string;
  created: string[];
  existing: string[];
  failed: { id: string; message: string }[];
};
export type ImportHistory = {
  id: string;
  createdAt: string;
  created: number;
  existing: number;
  failed: number;
  actor: string;
};
