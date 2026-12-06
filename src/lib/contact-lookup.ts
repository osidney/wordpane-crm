import { z } from "zod";

export const lookupKind = z.enum(["cnpj", "cep"]);
export const lookupInput = z.object({ kind: lookupKind, value: z.string().trim().max(24) });
export type LookupKind = z.infer<typeof lookupKind>;
export const addressLookupFields = ["address", "addressNumber", "complement", "province", "city", "state", "country"] as const;
export const lookupFields = ["name", "companyName", "email", "postalCode", ...addressLookupFields] as const;
export type LookupField = (typeof lookupFields)[number];
export type LookupValues = Partial<Record<LookupField, string>>;

export function normalizeLookupCode(kind: LookupKind, value: string) {
  const trimmed = value.trim();
  if (!(kind === "cnpj" ? /^[A-Za-z\d./ -]+$/ : /^[\d -]+$/).test(trimmed)) return "";
  return trimmed.replace(/[./ -]/g, "").toUpperCase();
}

export function validCnpj(digits: string) {
  if (!/^[A-Z0-9]{12}\d{2}$/.test(digits) || /^(\d)\1{13}$/.test(digits)) return false;
  const digit = (length: number) => {
    const total = [...digits.slice(0, length)].reduce((sum, value, i) =>
      sum + (value.charCodeAt(0) - 48) * (((length - i - 1) % 8) + 2), 0);
    const rest = total % 11;
    return rest < 2 ? 0 : 11 - rest;
  };
  return digit(12) === Number(digits[12]) && digit(13) === Number(digits[13]);
}

/** Um endereço de outro CEP ou de outro país não deve misturar duas localidades. */
export function addressMatches(current: LookupValues, result: LookupValues) {
  const storedCep = normalizeLookupCode("cep", current.postalCode ?? "");
  const receivedCep = normalizeLookupCode("cep", result.postalCode ?? "");
  const country = current.country?.trim().toLowerCase();
  return (!country || ["br", "brasil", "brazil"].includes(country)) &&
    (!storedCep || !receivedCep || storedCep === receivedCep);
}

export type LookupSuggestion = { kind: LookupKind; code: string; value: string; postalCode?: string };
export type LookupSuggestions = Partial<Record<LookupField, LookupSuggestion>>;

export function autofillContact(
  kind: LookupKind, code: string, result: LookupValues, current: LookupValues,
  previous: LookupSuggestions, allowed?: readonly LookupField[],
) {
  const fields = { ...result };
  const suggestions = { ...previous };
  const patch: LookupValues = {};
  const automatic = (field: LookupField) => previous[field] && previous[field]?.value === current[field];
  const replacedPostalCode = kind === "cnpj" && automatic("postalCode") ? undefined : current.postalCode;
  if (kind === "cnpj" && !addressMatches({ ...current, postalCode: replacedPostalCode }, fields)) {
    for (const field of [...addressLookupFields, "postalCode"] as const) delete fields[field];
  }
  for (const field of lookupFields) {
    if (allowed && !allowed.includes(field)) continue;
    const old = previous[field];
    const next = fields[field];
    if (next && next !== current[field] && (!current[field]?.trim() || automatic(field))) {
      patch[field] = next;
      suggestions[field] = { kind, code, value: next, postalCode: kind === "cep" ? code : normalizeLookupCode("cep", fields.postalCode ?? current.postalCode ?? "") };
    } else if (next === undefined && kind === "cep" && old && automatic(field) &&
        addressLookupFields.some(key => key === field) &&
        old.postalCode && old.postalCode !== code && field !== "country") {
      patch[field] = "";
      delete suggestions[field];
    }
  }
  return { patch, suggestions };
}
