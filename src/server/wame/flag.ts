/** Disponibiliza a configuração. Cada canal exige adesão na própria instância. */
export function wameEnabled(): boolean {
  const value = process.env.WAME_ENABLED?.trim().toLowerCase();
  return !value || value === "true";
}
