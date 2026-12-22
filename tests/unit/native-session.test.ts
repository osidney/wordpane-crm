import { expect, it, vi } from "vitest";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { organization } from "better-auth/plugins";
import { nativeLogin } from "@/server/auth/native-login";
import * as grants from "@/server/auth/native-grants";

it("preserva login convencional, cria sessão independente e permite revogá-la", async () => {
  const auth = betterAuth({
    database: memoryAdapter({user:[], account:[], session:[], verification:[], organization:[], member:[], invitation:[]}),
    baseURL: "https://crm.example",
    secret: "local-test-fixture-only-native-session-123456789",
    emailAndPassword: { enabled: true },
    plugins: [organization(), nativeLogin()],
    databaseHooks: {session:{create:{before:async s=>({data:{...s,activeOrganizationId:"org"}})}}},
  });
  const profile = {email:"hello@example.org", password:"local-example-only", name:"Teste"};
  const {user} = await auth.api.signUpEmail({body:profile});
  const browser = await auth.api.signInEmail({body:profile, asResponse:true});
  const headers = (res:Response) => new Headers({cookie:res.headers.getSetCookie().map(c=>c.split(";")[0]).join("; ")});
  const session = await auth.api.getSession({headers:headers(browser)});
  expect(session?.user.id).toBe(user.id);
  const redeem = vi.spyOn(grants,"redeemGrant").mockResolvedValue(null).mockResolvedValueOnce({userId:user.id,org:"org"});
  try {
    const body = {code:"a".repeat(43),verifier:"b".repeat(43)};
    const app = await auth.api.exchangeNative({body, asResponse:true, headers:new Headers({"user-agent":"WordPane Test"})});
    expect(app.status).toBe(200);
    expect(await app.json()).toEqual({ok:true, expiresAt:expect.any(String)});
    const data = await auth.api.getSession({headers:headers(app)});
    expect(data?.user.id).toBe(user.id);
    expect(data?.session.id).not.toBe(session?.session.id);
    expect(data?.session.userAgent).toBe("WordPane Test");
    expect((await auth.api.exchangeNative({body,asResponse:true})).status).toBe(401);
    await auth.api.revokeSession({body:{token:data!.session.token},headers:headers(browser)});
    expect(await auth.api.getSession({headers:headers(app)})).toBeNull();
    expect((await auth.api.getSession({headers:headers(browser)}))?.user.id).toBe(user.id);
  } finally {
    redeem.mockRestore();
  }
});
