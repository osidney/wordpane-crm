import { getSql } from "@/lib/db";
import { decryptSecret } from "@/lib/crypto";

export async function approvedGuidance(org: string) {
  const approved =
    await getSql()`select content from agent_expertise_memory where organization_id=${org} and state='approved' order by approved_at desc,id limit 8`;
  return approved.map((row) => decryptSecret(row.content));
}

// Mantém a mesma ordem no laboratório, na geração e na validação antes do envio.
export async function sharedKnowledge(org: string, draft?: string) {
  const pg = getSql();
  const [texts, kb] = await Promise.all([
    approvedGuidance(org),
    pg`select question,answer,content from kb_entry where organization_id=${org} order by updated_at desc limit 40`,
  ]);
  if (draft) texts.unshift(draft);
  return [
    ...texts.map((answer) => ({
      question: "Orientação da empresa",
      answer,
      content: "",
    })),
    ...kb,
  ];
}
