import { describe, it, expect, vi } from "vitest";
import { createHmac } from "node:crypto";
import {
  authenticate,
  metaRefs,
  getMetaLead,
  normalize,
  parseBody,
  type RouteConfig,
} from "@/server/marketing/paid-intake";
import { readSubmission } from "@/server/forms/payload";
import { graphRequest } from "@/lib/meta/client";

vi.mock("@/lib/meta/client", () => ({ graphRequest: vi.fn() }));
const credentials = {
  key: "0123456789abcdef",
  appSecret: "secret-test",
  token: "token-test",
};
const meta: RouteConfig = {
  page: "7",
  form: "8",
  provider: "meta",
  credentials,
};
const change = {
  field: "leadgen",
  value: { leadgen_id: "12", form_id: "8", page_id: "7", ad_id: "41" },
};
const input = {
  object: "page",
  entry: [{ id: "7", changes: [change, change, { field: "feed", value: {} }] }],
};
describe("captação de anúncios", () => {
  it("verifica a assinatura antes de acessar a página e isola página e formulário", () => {
    const raw = Buffer.from(JSON.stringify(input));
    const headers = new Headers({
      "x-hub-signature-256":
        "sha256=" +
        createHmac("sha256", credentials.appSecret).update(raw).digest("hex"),
    });
    const data = authenticate(meta, raw, headers);
    expect(metaRefs(data, "7", "8")).toEqual([change.value]);
    expect(metaRefs(data, "7", "9")).toEqual([]);
    expect(metaRefs(data, "6", "8")).toEqual([]);
    expect(() => authenticate(meta, Buffer.from("{}"), headers)).toThrow();
    expect(() => authenticate(meta, raw, new Headers())).toThrow();
  });
  it("consulta o lead Meta pela API e identifica a campanha sem expor a credencial", async () => {
    vi.mocked(graphRequest).mockResolvedValueOnce({
      id: "12",
      form_id: "8",
      campaign_id: "30",
      adset_id: "21",
      field_data: [
        { name: "full_name", values: ["Ana"] },
        { name: "phone_number", values: ["+55 51 91234-0000"] },
      ],
    });
    const row = await getMetaLead(change.value, credentials.token);
    const e = normalize("meta", row);
    expect(e.source).toMatchObject({
      utm_source: "meta",
      utm_campaign: "30",
      ad_group_id: "21",
      utm_content: "41",
      provider_lead_id: "12",
    });
    expect(await readSubmission(e.request, {})).toMatchObject({
      name: "Ana",
      phone: "5551912340000",
    });
    vi.mocked(graphRequest).mockResolvedValueOnce({ id: "13", form_id: "8" });
    await expect(
      getMetaLead(change.value, credentials.token),
    ).rejects.toThrow();
  });
  it("não converte um formulário orgânico da Meta em mídia paga", () => {
    const { source } = normalize("meta", {
      lead_id: "23",
      is_organic: true,
      ad_id: "34",
      field_data: [],
    });
    expect(source.utm_medium).toBe("organic");
    expect(source.utm_content).toBeUndefined();
  });
  it("preserva IDs longos do Google e o identificador do clique, sem gravar a chave", async () => {
    const raw = Buffer.from(
      '{"google_key":"0123456789abcdef","campaign_id":9223372036854775806,"adgroup_id":300,"creative_id":401,"lead_id":"abc","gcl_id":"click","user_column_data":[{"column_id":"FULL_NAME","string_value":"Ana"},{"column_id":"EMAIL","string_value":"ANA@EXAMPLE.COM"}]}',
    );
    const route = { ...meta, provider: "google" } as const;
    const data = authenticate(route, raw, new Headers());
    expect(() =>
      authenticate(route, Buffer.from("{}"), new Headers()),
    ).toThrow();
    const e = normalize("google", data);
    expect(e.source).toMatchObject({
      utm_campaign: "9223372036854775806",
      utm_content: "401",
      ad_group_id: "300",
    });
    const submission = await readSubmission(e.request, {});
    expect(submission).toMatchObject({
      name: "Ana",
      email: "ana@example.com",
      origin: { gclid: "click" },
    });
    expect(JSON.stringify(submission)).not.toContain(credentials.key);
  });
  it("reutiliza a mesma chave para reentregas, distinguindo formulários e origens", () => {
    const data = parseBody(
      Buffer.from('{"lead_id":"11","form_id":"11","phone":"5551911112222"}'),
    );
    const fingerprint = (p: "site" | "tiktok", f = "11") =>
      normalize(p, { ...data, form_id: f }).request.headers.get(
        "idempotency-key",
      );
    expect(fingerprint("site")).toEqual(fingerprint("site"));
    expect(fingerprint("site")).not.toEqual(fingerprint("site", "12"));
    expect(fingerprint("site")).not.toEqual(fingerprint("tiktok"));
    expect(() => normalize("site", {})).toThrow();
  });
  it.each(["site", "tiktok"] as const)(
    "aceita apenas o portador da chave em %s e preserva mapeamentos",
    async (provider) => {
      const route = { ...meta, provider };
      const raw = Buffer.from(
        JSON.stringify({
          lead_id: "13",
          cliente: "Ana",
          telefone: "5551911112222",
          ttclid: "click",
          audience_name: "Grupo",
          utm_source: "tiktok",
        }),
      );
      expect(() => authenticate(route, raw, new Headers())).toThrow();
      const result = normalize(
        provider,
        authenticate(
          route,
          raw,
          new Headers({ Authorization: "Bearer " + credentials.key }),
        ),
      );
      const submission = await readSubmission(result.request, {
        name: "cliente",
      });
      expect(submission).toMatchObject({
        name: "Ana",
        phone: "5551911112222",
        origin: { ttclid: "click" },
      });
      expect(result.source.audience_name).toBe("Grupo");
    },
  );
});
