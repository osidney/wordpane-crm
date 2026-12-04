import { newId } from "@/lib/db/ids";
import { publish } from "@/server/events/bus";
import { createHash, createHmac, randomBytes } from "node:crypto";
import { eq, gt, isNull } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { scoped } from "@/lib/db/tenant";
import { encryptSecret, decryptSecret } from "@/lib/crypto";
import { getEnv } from "@/lib/env";
import { billingDetails, type BillingDetails } from "@/lib/billing-profile";
import { readContactProfile } from "@/server/contact-profile";
import { BillingError } from "./client";

const p = schema.billingProfile;
const digest = (v: string) => createHash("sha256").update(v).digest("hex");

export async function checkContact(org: string, id: string) {
  const c = schema.contact;
  const [found] = await getDb()
    .select({ id: c.id })
    .from(c)
    .where(scoped(c.organizationId, org, eq(c.id, id), isNull(c.archivedAt)));
  if (!found) throw new BillingError("Contato indisponível.", 404);
}

export async function readProfile(org: string, id: string) {
  const [row] = await getDb()
    .select({ details: p.details })
    .from(p)
    .where(scoped(p.organizationId, org, eq(p.contactId, id)));
  if (row?.details) return billingDetails.parse(JSON.parse(decryptSecret(row.details)));
  const directory = await readContactProfile(org, id);
  if (!directory) return null;
  const result = billingDetails.safeParse({
    ...directory.profile, name: directory.contact.name, phone: directory.contact.phone,
  });
  return result.success ? result.data : null;
}
export async function saveProfile(
  org: string,
  id: string,
  profile: BillingDetails
) {
  await checkContact(org, id);
  const update = {
    details: encryptSecret(JSON.stringify(profile)),
    linkHash: null,
    expiresAt: null,
  };
  await getDb()
    .insert(p)
    .values({ organizationId: org, contactId: id, ...update })
    .onConflictDoUpdate({
      target: p.contactId,
      set: update,
      setWhere: eq(p.organizationId, org),
    });
}
export async function collectionLink(org: string, id: string) {
  await checkContact(org, id);
  const secret = randomBytes(32).toString("base64url");
  const token = Buffer.from(JSON.stringify([org, id, secret])).toString(
    "base64url"
  );
  const update = {
    linkHash: digest(token),
    expiresAt: new Date(Date.now() + 86400000),
  };
  await getDb()
    .insert(p)
    .values({ organizationId: org, contactId: id, ...update })
    .onConflictDoUpdate({
      target: p.contactId,
      set: update,
      setWhere: eq(p.organizationId, org),
    });
  const url = new URL("/cadastro-faturamento", getEnv().APP_BASE_URL);
  url.hash = token;
  return url.toString();
}
export async function submitProfile(token: string, profile: BillingDetails) {
  let parts: unknown;
  try {
    parts = JSON.parse(Buffer.from(token, "base64url").toString());
  } catch {
    return false;
  }
  if (
    !Array.isArray(parts) ||
    parts.length !== 3 ||
    !parts.every((v) => typeof v === "string")
  )
    return false;
  const [org, id] = parts;
  if (!org || !id) return false;
  await checkContact(org, id);
  const result = await getDb().transaction(async (tx) => {
    const [row] = await tx
      .update(p)
      .set({
        details: encryptSecret(JSON.stringify(profile)),
        linkHash: null,
        expiresAt: null,
      })
      .where(
        scoped(
          p.organizationId,
          org,
          eq(p.contactId, id),
          eq(p.linkHash, digest(token)),
          gt(p.expiresAt, new Date())
        )
      )
      .returning({ id: p.contactId });

    if (!row) return { saved: false };
    const c = schema.conversation;
    const [conversation] = await tx
      .select({ id: c.id })
      .from(c)
      .where(
        scoped(c.organizationId, org, eq(c.contactId, id), eq(c.isTest, false))
      )
      .limit(1);
    if (!conversation) return { saved: true };
    const [note] = await tx
      .insert(schema.conversationNote)
      .values({
        id: newId("conversationNote"),
        organizationId: org,
        conversationId: conversation.id,
        texto: "O cliente concluiu o cadastro de faturamento pelo link.",
      })
      .returning();
    return { saved: true, note };
  });
  if (result.note) {
    const { id, conversationId, texto, createdAt } = result.note;
    publish(org, {
      type: "note.new",
      data: {
        conversationId,
        note: {
          id,
          conversationId,
          texto,
          createdAt: createdAt.toISOString(),
          autor: null,
          puedeBorrar: false,
        },
      },
    });
  }
  return result.saved;
}

export function profileVersion(profile: BillingDetails) {
  return createHmac("sha256", getEnv().ENCRYPTION_KEY)
    .update(JSON.stringify(profile))
    .digest("hex");
}
