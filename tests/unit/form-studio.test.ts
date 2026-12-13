import { it, expect } from "vitest";
import { studio, visitor, problem } from "@/lib/form-studio";
import { nativeSubmission } from "@/server/forms/studio";
const a = crypto.randomUUID(),
  b = crypto.randomUUID(),
  c = crypto.randomUUID();
const draft = studio.parse({
  title: "Teste",
  intro: "",
  button: "Enviar",
  success: "Obrigado",
  color: "#007d3b",
  owner: "interno",
  stage: "etapa",
  minutes: 20,
  rotate: false,
  whatsapp: "",
  greeting: "",
  schedule: true,
  fields: [
    [a, "name", "name"],
    [b, "email", "email"],
    [c, "select", "service"],
  ].map(([id, kind, target]) => ({
    id,
    kind,
    target,
    hint: "",
    label: kind,
    required: true,
    choices: "A\nB",
  })),
});
const submit = (data: Record<string, string>) =>
  nativeSubmission(
    new Request("https://example.org", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(data),
    }),
    draft,
  );
it("omite metadados internos e recusa campos obrigatórios duplicados", () => {
  expect(visitor(draft)).not.toHaveProperty("owner");
  expect(problem(draft)).toBe("");
  expect(
    problem({ ...draft, fields: [...draft.fields, draft.fields[0]!] }),
  ).toBeTruthy();
});
it("só aceita dados mapeados e mantém atribuição de campanha", async () => {
  const r = await submit({
    [a]: "Ana",
    [b]: "ana@example.org",
    [c]: "A",
    phone: "555123456789",
    utm_campaign: "Abril",
  });
  expect(r).toMatchObject({
    name: "Ana",
    phone: "",
    service: "A",
    origin: { utm_campaign: "Abril" },
  });
});
it("bloqueia respostas incompletas, armadilha preenchida e opções inválidas", async () => {
  for (const item of [
    { [a]: "Ana" },
    { [a]: "Ana", [b]: "ana@example.org", [c]: "C" },
    { trap: "sim" },
  ])
    await expect(submit(item)).rejects.toMatchObject({ status: 422 });
});
