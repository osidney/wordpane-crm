export const registrationLabels = {
  name: "Nome ou razão social",
  phone: "WhatsApp com DDI e DDD",
  email: "E-mail",
  companyName: "Razão social",
  cpfCnpj: "CPF ou CNPJ",
  postalCode: "CEP",
  address: "Logradouro",
  addressNumber: "Número",
  complement: "Complemento",
  province: "Bairro",
  city: "Cidade",
  state: "Estado / UF",
  country: "País",
  website: "Site",
};
export type RegistrationField = keyof typeof registrationLabels;
