type OwnerIds = {
  dealOwnerId?: string | null;
  dealOwnerName?: string | null;
  nextOwner: string | null;
  conversationOwner: string | null;
};

export function cardOwnerId(lead: OwnerIds) {
  return lead.dealOwnerId ?? lead.nextOwner ?? lead.conversationOwner;
}

export function cardOwner(
  lead: OwnerIds & { nextOwnerName: string | null; conversationOwnerName?: string | null },
  photos: Record<string, string> = {},
) {
  const id = cardOwnerId(lead);
  const action = lead.nextOwner != null;
  const name = lead.dealOwnerId ? lead.dealOwnerName : action ? lead.nextOwnerName : lead.conversationOwnerName;
  if (!id || !name) return null;
  return {
    name,
    photo: photos[id],
    title: lead.dealOwnerId ? "Responsável pela negociação" : action ? "Responsável pela próxima ação" : "Responsável pela conversa",
  };
}
