export const integrationModules = ["contacts", "pipeline", "inbox", "calendar", "tasks", "prospecting", "proposals"] as const;
export const integrationLevels = ["read", "operate"] as const;
export type IntegrationModule = (typeof integrationModules)[number];
export type IntegrationLevel = (typeof integrationLevels)[number];
export type IntegrationPermissions = Partial<Record<IntegrationModule, IntegrationLevel>>;

export const integrationLabels: Record<IntegrationModule, string> = {
  contacts: "Contatos", pipeline: "Funis de vendas", inbox: "Caixa de entrada", calendar: "Agenda", tasks: "Tarefas", prospecting: "Prospecção", proposals: "Propostas",
};

export function integrationScopes(permissions?: IntegrationPermissions): string[] {
  if (!permissions) return [];
  return ["modules", ...integrationModules.flatMap(module => {
    const level = permissions[module];
    return level ? [module + ":" + level] : [];
  })];
}

export function integrationAllows(scopes: readonly string[], path: string, method: string, configuration = false) {
  const resource = path.match(/^\/api\/v1\/([^/]+)(?:\/|$)/)?.[1];
  if (!scopes.includes("modules")) return resource !== "prospecting" && resource !== "proposals" && resource !== "tasks";
  if (resource === "me" || resource === "mcp") return method === "GET" || resource === "mcp";
  if (configuration) return false;
  const modules: Record<string, IntegrationModule> = {
    contacts: "contacts", leads: "pipeline", pipeline: "pipeline", conversations: "inbox",
    bookings: "calendar", calendar: "calendar", tasks: "tasks", prospecting: "prospecting", proposals: "proposals",
  };
  const section = resource && modules[resource];
  if (!section || (resource === "prospecting" && method !== "GET")) return false;
  if (resource === "contacts" && (path === "/api/v1/contacts" || path === "/api/v1/contacts/") && method === "POST" && !scopes.includes("pipeline:operate")) {
    return false;
  }
  return scopes.includes(section + ":operate") || (method === "GET" && scopes.includes(section + ":read"));
}
