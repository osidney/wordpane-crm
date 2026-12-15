import { createHash } from "node:crypto";
import {
  documentSchema,
  pdfLimit,
  type AgentDocument,
} from "@/lib/agent-document";
import { readMediaFile, saveMediaFile } from "@/server/whatsapp/media";
import type { Team } from "@/lib/agent-team";

const digest = (data: Buffer) =>
  createHash("sha256").update(data).digest("hex");
const key = (id: string) => "agent-pdf-" + id;

export async function storeDocument(org: string, data: Buffer, name: string) {
  if (
    !data.length ||
    data.length > pdfLimit ||
    data.subarray(0, 5).toString() !== "%PDF-" ||
    !data.subarray(-1024).includes("%%EOF")
  )
    return null;
  const doc = documentSchema.safeParse({ id: digest(data), name });
  if (!doc.success) return null;
  await saveMediaFile(org, key(doc.data.id), data, "application/pdf");
  return doc.data;
}

// Bind every revision to the same bytes, even after a storage migration.
export async function readDocument(org: string, ref: AgentDocument) {
  const { id, name } = documentSchema.parse(ref);
  const data = await readMediaFile(org, key(id));
  if (!data.length || data.length > pdfLimit || digest(data) !== id)
    throw Error("document");
  return { data, mimeType: "application/pdf", fileName: name };
}

export async function checkDocuments(org: string, team: Team) {
  const checked = new Set<string>();
  for (const rule of team.rules) {
    for (const node of rule.graph?.nodes ?? []) {
      if (
        node.type !== "target" ||
        !node.document ||
        checked.has(node.document.id)
      )
        continue;
      checked.add(node.document.id);
      if (checked.size > 10) return "Use até 10 PDFs diferentes por equipe.";
      try {
        await readDocument(org, node.document);
      } catch {
        return (
          "Anexe novamente o documento " +
          node.document.name +
          " antes de publicar."
        );
      }
    }
  }
}
