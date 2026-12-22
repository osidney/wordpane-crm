import { expect, test, vi } from "vitest";
import sharp from "sharp";
import { normalizeAvatar } from "@/server/customer-portal/avatar";
import { GET } from "@/app/portal/avatar/route";
const mocks = vi.hoisted(() => ({
  photo: vi.fn(),
  session: vi.fn(),
  picture: vi.fn(),
}));
vi.mock("@/server/contact-photo", () => ({ contactPhoto: mocks.photo }));
vi.mock("@/server/customer-portal/access", () => ({
  portalOrganization: async () => "org",
  portalSession: mocks.session,
}));
vi.mock("@/server/customer-portal/avatar", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/customer-portal/avatar")>()),
  portalPicture: mocks.picture,
}));

test("portal photo strips metadata, crops and rejects spoofed files", async () => {
  const bytes = await sharp({
    create: { width: 540, height: 460, channels: 3, background: "green" },
  })
    .withMetadata()
    .jpeg()
    .toBuffer();
  const encoded = await normalizeAvatar(
    new File([Uint8Array.from(bytes)], "test.jpg", { type: "image/jpeg" }),
  );
  expect(encoded).toBeTruthy();
  const meta = await sharp(Buffer.from(encoded!, "base64")).metadata();
  expect(meta).toMatchObject({ width: 400, height: 400, format: "webp" });
  expect(meta.exif).toBeUndefined();
  for (const file of [
    new File([Uint8Array.from(bytes)], "wrong.png", { type: "image/png" }),
    new File(["<svg/>"], "fake.jpg", { type: "image/jpeg" }),
    new File([new Uint8Array(819201)], "large.png", { type: "image/png" }),
  ])
    expect(await normalizeAvatar(file)).toBeNull();
});
test("WhatsApp avatar restricted to own contact for linked manager", async () => {
  mocks.session
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ role: "support" })
    .mockResolvedValue({ role: "manager", org: "org", contactId: "own" });
  mocks.picture
    .mockResolvedValueOnce({ linked: null })
    .mockResolvedValue({ linked: "whatsapp" });
  for (let n = 0; n < 3; n++) expect((await GET()).status).toBe(204);
  expect(mocks.photo).not.toHaveBeenCalled();
  mocks.photo
    .mockResolvedValueOnce("https://whatsapp.net.example.test/foo")
    .mockResolvedValueOnce("https://pps.whatsapp.net/foo");
  expect((await GET()).status).toBe(204);
  expect((await GET()).status).toBe(302);
  expect(mocks.photo).toHaveBeenCalledWith("org", "own");
});
