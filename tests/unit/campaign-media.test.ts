import { describe, expect, it, vi, beforeEach } from "vitest";
import { campaign, draftCampaign, emptySegment, type Content } from "@/lib/wa-campaign";
import { mediaCaption } from "@/lib/media-caption";
import { deliver } from "@/server/campaigns/worker";
import { validateContent } from "@/server/campaigns/service";
import { campaignAsset } from "@/server/campaigns/media";
import { sendUazCampaignMedia, sendUazPoll } from "@/server/inbox/send";

vi.mock("@/server/campaigns/media", () => ({ campaignAsset: vi.fn() }));
vi.mock("@/server/inbox/send", () => ({ sendUazCampaignMedia: vi.fn(), sendUazPoll: vi.fn() }));
const spec = { name: "Campanha", sender: "uaz:principal", filters: emptySegment, follow: null, hours: 24 };
const target = { org: "org", conv: "conv", sender: "uaz:a", name: "Ana Silva", ref: "inst", lead: null, job: "job" };
const media: Content = { kind: "media", assetId: "19f60b7a-efca-4501-8dfd-16dfee171583", fileName: "oferta.pdf", caption: "Olá {{primeiro_nome}}" };
const poll: Content = { kind: "poll", question: "Qual horário, {{primeiro_nome}}?", choices: ["Manhã", "Tarde"], multiple: true };
beforeEach(() => vi.resetAllMocks());
describe("Mídias e enquetes nas campanhas", () => {
  it("salva esquemas incompletos só como rascunhos", () => {
    for (const first of [{ ...media, assetId: "", fileName: "" }, { ...poll, choices: ["", ""] }]) {
      expect(draftCampaign.safeParse({ ...spec, first }).success).toBe(true);
      expect(campaign.safeParse({ ...spec, first }).success).toBe(false);
    }
    expect(campaign.safeParse({ ...spec, first: poll, follow: media }).success).toBe(true);
    expect(campaign.safeParse({ ...spec, first: { ...poll, choices: ["A", " a "] } }).success).toBe(false);
  });
  it("permite os formatos avulsos somente nas conexões Uazapi", async () => {
    for (const content of [media, poll]) await expect(validateContent("org", "meta", content)).rejects.toThrow();
    await expect(validateContent("org", "uaz:a", media)).rejects.toThrow(/arquivo/);
    await expect(validateContent("org", "uaz:a", poll)).resolves.toBeUndefined();
  });
  it("envia a enquete e a legenda pelo número programado, com o nome do destinatário", async () => {
    const asset = { id: media.assetId, organizationId: "org" } as NonNullable<Awaited<ReturnType<typeof campaignAsset>>>;
    vi.mocked(campaignAsset).mockResolvedValue(asset);
    await deliver(target, poll);
    expect(sendUazPoll).toHaveBeenCalledWith("org", "conv", "inst", "Qual horário, Ana?", poll.choices, true);
    await deliver(target, media);
    expect(campaignAsset).toHaveBeenCalledWith("org", media.assetId);
    expect(sendUazCampaignMedia).toHaveBeenCalledWith("org", "conv", "inst", asset, "Olá Ana");
    expect(mediaCaption({ payload: { source: "campaign-upload" }, caption: null }, "Olá Ana")).toBe("Olá Ana");
    expect(mediaCaption({ payload: null, caption: "Anterior" }, null)).toBe("Anterior");
  });
});
