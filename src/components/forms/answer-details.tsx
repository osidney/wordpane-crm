const labels: Record<string, string> = {
  socials: "Redes sociais", kind: "Tipo de cadastro", email: "E-mail",
  phone: "Telefone", address: "Endereço", postalCode: "CEP", companyName: "Empresa",
  city: "Cidade", state: "Estado", website: "Site", source: "Origem",
  utmSource: "Origem da campanha", utmCampaign: "Campanha", utmMedium: "Meio",
  customFields: "Campos personalizados", customSource: "Origem personalizada",
  cpfCnpj: "CPF ou CNPJ", birthDate: "Data de nascimento", addressNumber: "Número",
  complement: "Complemento", province: "Bairro", country: "País", people: "Contatos adicionais",
  role: "Cargo", name: "Nome", utmContent: "Conteúdo da campanha", utmTerm: "Termo da campanha",
  instagram: "Instagram", facebook: "Facebook", linkedin: "LinkedIn",
};
function label(key: string) {
  const words = key.replace(/([a-z])([A-Z])/g,"$1 $2").replace(/[_-]+/g," ");
  return Object.hasOwn(labels,key) ? labels[key] : words.charAt(0).toUpperCase()+words.slice(1);
}
export function AnswerDetails({ value }: { value: unknown }) {
  if (value === null || value === undefined || value === "") return <span>—</span>;
  if (typeof value === "boolean") return <span>{value ? "Sim" : "Não"}</span>;
  if (typeof value !== "object") return <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">{String(value)}</span>;
  if (Array.isArray(value)) return value.length ? (
    <ol className="list-decimal space-y-1 pl-5">{value.map((item,i) => <li key={i}><AnswerDetails value={item}/></li>)}</ol>
  ) : <span>Lista vazia</span>;
  const entries = Object.entries(value);
  if (!entries.length) return <span>Sem campos</span>;
  return <dl className="grid min-w-0 gap-2 border-l pl-3 text-sm">
    {entries.map(([key,item]) => <div key={key} className="min-w-0">
      <dt title={key} className="break-words text-xs font-semibold text-text-2">{label(key)}</dt>
      <dd className="mt-1 min-w-0"><AnswerDetails value={item}/></dd>
    </div>)}
  </dl>;
}
