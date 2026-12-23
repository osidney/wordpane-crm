import { expect, it } from "vitest";
import {
  signatureText,
  effectiveModel,
  models,
  type SignatureInfo,
} from "@/lib/reply-signature";
import { isGuideQuestion, matchTopic, topics } from "@/lib/crm-help";

it("renderiza os cinco modelos e a opção sem assinatura", () => {
  expect(
    models.map((model) => signatureText(model, " Ana  Souza ", "Empresa")),
  ).toEqual([
    "",
    "— Ana Souza",
    "— Ana",
    "Ana Souza · Atendimento",
    "Ana Souza | Empresa",
    "Atenciosamente,\nAna Souza",
  ]);
  expect(signatureText("formal", "  ", "Empresa")).toBe("");
});
it("permite ativar ou desativar localmente e voltar a seguir a empresa", () => {
  const info: SignatureInfo = {
    name: "Ana",
    company: "Empresa",
    standard: "formal",
    choice: "inherit",
  };
  expect(effectiveModel(info)).toBe("formal");
  expect(effectiveModel({ ...info, choice: "off" })).toBe("off");
  expect(effectiveModel({ ...info, standard: "off", choice: "business" })).toBe(
    "business",
  );
});
it.each([
  ["Como assinar respostas?", "/inbox"],
  ["Onde configurar a assinatura padrão da equipe?", "/settings/appearance"],
  ["Como publicar no Instagram?", "/redes-sociais"],
  ["Como funciona a matriz?", "/tarefas"],
  ["Como gerar imagens?", "/redes-sociais"],
  ["Como assinar um contrato?", "/contratos"],
])("encaminha para a ajuda local — %s", (q, path) => {
  expect(isGuideQuestion(q)).toBe(true);
  expect(matchTopic(q, topics)?.href).toBe(path);
});
it("mantém perguntas de operação no assistente", () => {
  expect(isGuideQuestion("Quanto vendemos esta semana?")).toBe(false);
  expect(isGuideQuestion("Como estão as vendas?")).toBe(false);
});

it("preenche apenas as variáveis autorizadas e preserva linhas e emojis", () => {
  const templates = [
    {
      id: "a",
      personal: true,
      title: "Pessoal",
      body: "{{primeiro_nome}} • {{empresa}}\n{{nome}} 🙌",
    },
  ];
  expect(
    signatureText("custom:a", " Ana   Souza ", " Minha   Loja ", templates),
  ).toBe("Ana • Minha Loja\nAna Souza 🙌");
  expect(signatureText("custom:b", "Ana", "Empresa", templates)).toBe("");
  expect(signatureText("custom:a", "Ana", "{{nome}}", templates)).toBe(
    "Ana • {{nome}}\nAna 🙌",
  );
});
it("valida modelos e impede campos vazios, variáveis desconhecidas e IDs inválidos", async () => {
  const { modelSchema, templateFields } =
    await import("@/server/inbox/signatures");
  expect(
    modelSchema.safeParse("custom:965152ea-2522-4f33-8fa6-9a94525deaa7")
      .success,
  ).toBe(true);
  expect(modelSchema.safeParse("custom:inexistente").success).toBe(false);
  expect(
    templateFields.safeParse({ title: "Equipe", body: "{{nome}}\n{{empresa}}" })
      .success,
  ).toBe(true);
  for (const body of [" ", "{{senha}}", "x".repeat(401), "{{nome}"]) {
    expect(templateFields.safeParse({ title: "Equipe", body }).success).toBe(
      false,
    );
  }
});
it("permite ao atendente restrito criar apenas seus modelos pessoais", async () => {
  const { authorizeCrmRequest } = await import("@/server/access/authorize");
  const access = (personal: boolean, level: "operate" | "read") =>
    authorizeCrmRequest(
      {
        userId: "u",
        organizationId: "org",
        role: "member",
        access: {
          memberId: "a",
          confidential: true,
          policy: {
            scope: "mine",
            triage: false,
            modules: { inbox: level },
            actions: [],
          },
        },
      },
      new Request("http://localhost/api/settings/reply-signature/templates", {
        method: "POST",
        body: JSON.stringify({ personal }),
      }),
    );
  expect(await access(true, "operate")).toBeUndefined();
  expect((await access(false, "operate"))?.status).toBe(403);
  expect((await access(true, "read"))?.status).toBe(403);
});
