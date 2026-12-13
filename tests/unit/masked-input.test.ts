import { expect, it } from "vitest";
import { formatInput, type Mask } from "@/components/ui/masked-input";
import { contactPhone } from "@/lib/contact-profile";

it.each<[Mask,string,string]>([
  ["phone","1133332222","(11) 3333-2222"],
  ["phone","11987654321","(11) 98765-4321"],
  ["phone","55987654321","(55) 98765-4321"],
  ["phone","5511987654321","+55 (11) 98765-4321"],
  ["international","555533332222","+55 (55) 3333-2222"],
  ["international","+351 912 345 678","+351912345678"],
  ["document","12345678901","123.456.789-01"],
  ["cpf","01234567890","012.345.678-90"],
  ["document","12345678000190","12.345.678/0001-90"],
  ["cnpj","12abc345000199","12.ABC.345/0001-99"],
  ["cnpj","1234567","12.345.67"],
])("formata %s sem duplicar separadores em %s", (mask, raw, expected) => {
  expect(formatInput(raw, mask)).toBe(expected);
  expect(formatInput(expected, mask)).toBe(expected);
});

it("mantém todos os dígitos de um número internacional digitado em sequência", () => {
  const digits = "5551987654321";
  const display = [...digits].reduce((text, digit) => formatInput(text + digit, "international"), "");
  expect(contactPhone.parse(display)).toBe(digits);
});
