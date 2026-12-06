export function dayHref(horizon: number, team: boolean) {
  const params = new URLSearchParams();
  if (horizon) params.set("dias", String(horizon));
  if (team) params.set("escopo", "equipe");
  return params.size ? "/meu-dia?" + params : "/meu-dia";
}
