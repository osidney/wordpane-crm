import { expect, it, vi, afterEach } from "vitest";
import { getSql } from "@/lib/db";
import { prepareInstagramFile } from "@/server/instagram/library";
import { sendInstagramText } from "@/server/instagram/send";
import {
  deliveryResponse,
  sendInstagramFile,
  trackInstagramButtons,
} from "@/server/instagram/automation-files";
import { listInstagramRules } from "@/server/instagram/automation-store";
const mocks = vi.hoisted(() => ({
  text: vi.fn(),
  asset: vi.fn(),
  read: vi.fn(),
}));
vi.mock("@/server/inbox/send", () => ({
  sendText: mocks.text,
  sendInstagramAsset: mocks.asset,
}));
vi.mock("@/server/whatsapp/media", () => ({ readMediaFile: mocks.read }));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
it("recusa arquivos disfarçados e identifica documentos", async () => {
  await expect(
    prepareInstagramFile("x.pdf", Buffer.from("<html>teste")),
  ).rejects.toThrow();
  await expect(
    prepareInstagramFile("x.exe", Buffer.from("%PDF-1.7")),
  ).rejects.toThrow();
  expect(
    (await prepareInstagramFile("arquivos/a.pdf", Buffer.from("%PDF-1.7")))
      .name,
  ).toBe("a.pdf");
});
it.each(["meta", "zernio"] as const)(
  "serializa anexos no Direct via %s",
  async (source) => {
    const fetch = vi.fn(async (_: string, init: RequestInit) =>
      Response.json({ message_id: "ok", id: "ok", body: init.body }),
    );
    vi.stubGlobal("fetch", fetch);
    for (const type of ["file", "image", "audio", "video"] as const) {
      const url = "https://example.org/asset";
      await sendInstagramText({
        credentials: {
          id: "i",
          organizationId: "org",
          source,
          token: "fake",
          igUserId: "1",
          accountRef: "a",
          status: "connected",
          username: null,
          webhookSecret: null,
        },
        threadRef: "x",
        recipient: "2",
        text: "",
        attachment: { type, url },
      });
      const body = JSON.parse(String(fetch.mock.calls.at(-1)![1].body));
      expect(body).toEqual(
        source === "meta"
          ? {
              recipient: { id: "2" },
              message: { attachment: { type, payload: { url } } },
            }
          : { accountId: "a", attachmentType: type, attachmentUrl: url },
      );
    }
  },
);
it.skipIf(process.env.INSTAGRAM_AUTOMATIONS_DATABASE_QA !== "1")(
  "isola arquivos, registra acessos únicos e expira links",
  async () => {
    vi.stubEnv("APP_BASE_URL", "https://crm.example.org");
    const db = getSql(),
      org = crypto.randomUUID();
    await db`insert into organization(id,name,slug) values(${org},'Teste',${org})`;
    try {
      await db`insert into contact(id,organization_id,name,wa_identity,channel) values(${org},${org},'Teste','ig:555','instagram')`;
      await db`insert into conversation(id,contact_id,organization_id,channel) values(${org},${org},${org},'instagram')`;
      await db`insert into media_asset(id,organization_id,kind,mime_type,file_name,file_size,fetch_status,payload) values(${org},${org},'document','application/pdf','A.pdf',8,'available','{"source":"instagram-library"}')`;
      await db`insert into instagram_automation(id,organization_id,connection_key,name,settings,active_since) values(${org},${org},'meta:1','Teste','{}',now())`;
      await db`insert into instagram_automation_event(id,organization_id,connection_key,automation_id,kind,external_id,person_id,text,received_at) values(${org},${org},'meta:1',${org},'direct','1','555','Oi',now())`;
      const input = {
        organizationId: org,
        fileId: org,
        conversationId: org,
        eventId: org,
        automationId: org,
      };
      await expect(
        sendInstagramFile({ ...input, organizationId: "other" }),
      ).rejects.toThrow();
      await sendInstagramFile(input);
      expect(mocks.asset).toHaveBeenCalledOnce();
      await sendInstagramFile({ ...input, asLink: true });
      const link = mocks.text.mock.calls[0]![0].text.split("\n")[1];
      mocks.read.mockResolvedValue(Buffer.from("%PDF-1.7"));
      const res = await deliveryResponse(
        new Request(link, { headers: { range: "bytes=1-3" } }),
      );
      expect(res.status).toBe(206);
      expect(await res.text()).toBe("PDF");
      const [b] = await trackInstagramButtons({
        ...input,
        buttons: [
          { type: "url", label: "Site", url: "https://example.org/item" },
        ],
      });
      if (b?.type !== "url") throw Error();
      for (let i = 0; i < 2; i++)
        expect(
          (await deliveryResponse(new Request(b.url))).headers.get("location"),
        ).toBe("https://example.org/item");
      expect((await listInstagramRules(org))[0]).toMatchObject({
        clicks: 1,
        downloads: 1,
      });
      await db`update instagram_delivery set expires_at=now() where organization_id=${org}`;
      expect((await deliveryResponse(new Request(link))).status).toBe(404);
    } finally {
      await db`delete from organization where id=${org}`;
    }
  },
);
