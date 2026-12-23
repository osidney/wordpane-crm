// A mesma navegação abre uma folha no celular e um menu suspenso no desktop.
export async function escolherSecao(page, name) {
  const nav = page.getByRole("navigation", { name: "Seções de redes sociais" });
  await nav.waitFor();
  const compact = nav.getByRole("button", { name: /Seções de redes sociais:/ });
  let root = nav;
  if (await compact.isVisible()) {
    await compact.click();
    root = page.getByRole("dialog", { name: "Seções de redes sociais" });
  } else if (
    !(await nav.getByRole("button", { name, exact: true }).isVisible())
  ) {
    await nav.getByRole("button", { name: "Mais", exact: true }).click();
  }
  await root.getByRole("button", { name, exact: true }).click();
}
