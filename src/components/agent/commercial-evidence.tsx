import type { CommercialEvidence } from "@/lib/agent-evidence";
import { BookOpenCheck } from "lucide-react";

const status = {
  available: ["Sem preço a conferir", "bg-subtle text-text-2"],
  verified: ["Dados conferidos", "bg-success-tint text-success-text"],
  clarify: ["Pedir esclarecimento", "bg-warning-tint text-warning-text"],
  blocked: ["Resposta bloqueada", "bg-danger-tint text-danger-text"],
} as const;

const resolved = {
  catalog_price: ["Preço conferido no catálogo", "bg-success-tint text-success-text"],
  clarification: ["Pedir esclarecimento", "bg-warning-tint text-warning-text"],
  review: ["Revisão da equipe", "bg-warning-tint text-warning-text"],
} as const;

const catalogState = {
  forbidden: "Sem permissão",
  disabled: "Módulo desativado",
  empty: "Sem itens ativos",
};

const configure = {
  forbidden: "Habilite “Consultar catálogo” nas permissões deste agente.",
  disabled: "Ative o módulo Propostas para consultar os preços do catálogo.",
  empty: "Cadastre ou desarquive um item com preço em Propostas → Catálogo.",
  loaded:
    "Confira se o item tem preço cadastrado e está disponível no catálogo.",
};

const guidance = {
  ambiguous:
    "Não foi possível associar o valor a uma única opção. Compare os pacotes pelo nome completo e pelo preço de cada um ou pergunte qual é o objetivo do cliente.",
  price:
    "O preço não confere com a fonte. Confira o valor unitário e o item selecionado.",
  condition:
    "A condição comercial não foi confirmada. Revise prazos, descontos e formas de pagamento.",
  proposal:
    "A proposta não pôde ser confirmada. Para testar o preço de tabela, pergunte pelo nome do item.",
  currency:
    "A moeda não pôde ser validada. Informe o valor cadastrado em reais.",
  document:
    "Falta uma citação literal. Confira os trechos disponíveis e cite a fonte entre aspas.",
  product:
    "O produto da loja não foi identificado com segurança. Confira o link e a variação.",
  unrecognized:
    "Não foi possível confirmar os dados. Use o nome completo do item e o preço cadastrado.",
};

function count(value: number, single: string, plural: string) {
  return value + " " + (value === 1 ? single : plural);
}

export function CommercialEvidencePanel({
  evidence,
}: {
  evidence: CommercialEvidence;
}) {
  const { catalog, items, offers, products, outcome, reason, matched } =
    evidence;
  const [label, color] = evidence.resolution ? resolved[evidence.resolution] : status[outcome];
  const summary = [
    "Catálogo de Propostas",
    catalog === "loaded"
      ? count(items, "item", "itens")
      : catalogState[catalog],
    offers > 0 && count(offers, "proposta vigente", "propostas vigentes"),
    products > 0 && count(products, "produto da loja", "produtos da loja"),
  ]
    .filter(Boolean)
    .join(" · ");
  const advice =
    outcome === "blocked" || outcome === "clarify"
      ? reason === "no_catalog"
        ? configure[catalog]
        : guidance[
            reason ?? (outcome === "clarify" ? "ambiguous" : "unrecognized")
          ]
      : undefined;
  return (
    <section
      aria-label="Fontes comerciais"
      className="grid min-w-0 gap-1.5 rounded-xl border bg-card p-3 text-xs leading-5 [overflow-wrap:anywhere]"
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <strong className="inline-flex items-center gap-1.5">
          <BookOpenCheck
            size={15}
            aria-hidden
            className="shrink-0 text-brand-text"
          />
          Fontes comerciais
        </strong>
        <span className={"rounded-lg px-2 py-0.5 font-semibold " + color}>
          {label}
        </span>
      </div>
      <p className="text-text-2">{summary}</p>
      {outcome === "verified" && matched.length > 0 && (
        <ul aria-label="Itens conferidos" className="flex flex-wrap gap-1.5">
          {matched.map((name, index) => (
            <li
              key={index}
              className="min-w-0 rounded-lg bg-brand-tint px-2 font-medium text-brand-text"
            >
              {name}
            </li>
          ))}
        </ul>
      )}
      {advice && (
        <p className="border-t pt-1.5">
          {evidence.resolution === "catalog_price"
            ? reason === "ambiguous"
              ? "O CRM usou os preços atuais do catálogo para responder sobre as opções identificadas na conversa."
              : "O rascunho continha " + (reason === "condition" ? "uma condição sem confirmação" : "um preço divergente") +
                ". O CRM refez a resposta apenas com o preço de tabela."
            : ((evidence.resolution && outcome === "blocked") ? "Rascunho descartado. " : "") + advice}
        </p>
      )}
    </section>
  );
}
