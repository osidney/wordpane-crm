// Use the same accessible controls as a person on a wide or narrow screen.
export async function abrirAreaAgentes(page, group, section) {
  const nav = page.getByRole("navigation", { name: "Área dos agentes" });
  await nav.waitFor();
  const compact = nav.locator('button[aria-haspopup="dialog"]');
  const button = (name) => nav.getByRole("button", { name, exact: true });
  if (await compact.isVisible()) await compact.click();
  else if (group) await button(group).click();
  await button(section).click();
}
