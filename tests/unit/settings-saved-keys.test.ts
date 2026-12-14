import { expect, it, vi } from "vitest";
import { savedKeys, savedToken } from "@/server/zernio/saved-keys";

vi.mock("@/server/zernio/module", () => ({
  extraInboxEnabled: async (org: string) => org !== "disabled",
}));
vi.mock("@/server/zernio/conexiones", () => ({
  zernioConnectionsOfOrg: async () => [
    { name: "Demo", token: "test-private-3210" },
  ],
}));
vi.mock("@/lib/db/tenant", () => ({ scoped: vi.fn() }));
vi.mock("@/lib/db", () => ({
  schema: { zernioInboxAccount: {} },
  getDb: () => ({
    select: () => ({
      from: () => ({
        where: async () => [
          { name: "Outro perfil", cipher: "test-private-3210" },
        ],
      }),
    }),
  }),
}));
vi.mock("@/lib/crypto", () => ({
  decryptSecret: ({ cipher }: { cipher: string }) => cipher,
}));

it("agrupa perfis pela chave e limita a referência à organização e ao módulo", async () => {
  const keys = await savedKeys("first");
  expect(keys).toHaveLength(1);
  const { id, label } = keys[0]!;
  expect(label).toContain("3210");
  expect(label).not.toContain("private");
  expect(await savedToken("first", id)).toBe("test-private-3210");
  expect(await savedToken("second", id)).toBeUndefined();
  expect(await savedKeys("disabled")).toEqual([]);
});
