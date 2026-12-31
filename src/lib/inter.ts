// Dados públicos do módulo autenticado. Credenciais e chaves ficam no servidor.
export type InterEnvironment = "sandbox" | "production";
export type InterChargeState =
  | "issuing"
  | "open"
  | "paid"
  | "expired"
  | "cancelled"
  | "review"
  | "failed";

export type InterChargeView = {
  id: string;
  reference: string;
  contactId: string;
  payerName: string;
  phone: string | null;
  email: string | null;
  description: string;
  dueDate: string;
  amountCents: number;
  environment: InterEnvironment;
  state: InterChargeState;
  method: "pix" | "boleto" | null;
  paidAt: string | null;
  link: string | null;
  issue: string | null;
  invoiceId: string | null;
  hasPix: boolean;
};

export type InterConnectionView = {
  environment: InterEnvironment;
  accountEnd: string | null;
  certExpiresAt: string;
  webhook: "active" | "missing" | "other" | "unknown";
  webhookUrl: string | null;
};

export type InterPayer = {
  contactId: string;
  name: string;
  phone: string | null;
  email: string | null;
  document: string;
  address: string;
  number: string;
  complement: string;
  district: string;
  city: string;
  state: string;
  zip: string;
};

export type InterDashboardData = {
  charges: InterChargeView[];
  total: number;
  pageSize: number;
  connection: InterConnectionView | null;
  canConfigure: boolean;
  canWrite: boolean;
  fiscal: boolean;
  local: boolean;
};
