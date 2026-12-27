// The original number keeps its existing contact and provider message identifiers.
export const PRIMARY_UAZ = "principal";
export function uazKey(identity: string) {
  // Nunca tratar uma conexão WAME como a conta principal Uazapi/Meta.
  if (identity.startsWith("wame:")) return "wame-" + identity.split(":", 2)[1];
  return /^uazacct:([\w-]+):/.exec(identity)?.[1] ?? PRIMARY_UAZ;
}
export function uazIdentity(key: string, identity: string) {
  return key === PRIMARY_UAZ ? identity : `uazacct:${key}:${identity}`;
}
export function uazAddress(identity: string) {
  return identity.replace(/^uazacct:[\w-]+:/, "").replace(/^uazlid:/, "");
}
export function isUazGroup(identity: string) {
  return /^\d+(?:-\d+)?@g\.us$/.test(uazAddress(identity));
}
export function uazRecipient(phone: string | null, identity: string) {
  if (identity.startsWith("wame:")) return null;
  if (isUazGroup(identity)) return uazAddress(identity);
  if (phone !== null) return phone.replace(/[^0-9]/g, "");
  const address = uazAddress(identity);
  return address.endsWith("@lid") ? address : null;
}
export function messageScope(org: string, key: string) {
  return key === PRIMARY_UAZ ? org : org + "~" + key;
}
