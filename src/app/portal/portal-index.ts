"use server";
import { academyEnabled } from "@/server/academy/access";
import { commerceEnabled } from "@/server/commerce-access";
import { portalCommerce } from "@/server/commerce/service";
import { listBills } from "@/server/commerce/billing";
import {
  portalOrganization,
  portalSession,
  portalPermissions,
} from "@/server/customer-portal/access";
import { hasSocial } from "./social";
import { portalServices } from "@/server/customer-portal/services";
import { portalSummary } from "./portal-summary";
import { indexSummary } from "./portal-match";

export async function getPortalIndex() {
  const org = await portalOrganization();
  const member = org && (await portalSession(org));
  if (!member) throw new Error("Sessão expirada.");
  const access = portalPermissions(member.role);
  const commerce = access.finance && (await commerceEnabled(member.org));
  const [sales, bills, school, posts, services] = await Promise.all([
    commerce ? portalCommerce(member) : null,
    commerce ? listBills(member.org, member.contactId) : [],
    academyEnabled(member.org),
    access.manage && hasSocial(member.org, member.contactId),
    portalServices(member, true),
  ]);
  return indexSummary(await portalSummary(member, sales, bills, school, posts, undefined, services));
}
