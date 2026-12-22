import { expect, it, vi } from "vitest";
import { callback, connection, exchange, s256, signConsent, supportedOrigin, validConsent } from "@/server/auth/native-grants";
import { siguienteSeguro } from "@/lib/oauth-next";

vi.mock("@/lib/env", () => ({ getEnv: () => ({ APP_BASE_URL: "https://crm.example", BETTER_AUTH_SECRET: "local-test" }) }));
const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const challenge = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
const state = "a".repeat(32);
const params = { state, challenge };
it("exige PKCE S256, parâmetros fechados e state não trivial", () => {
  expect(s256(verifier)).toBe(challenge);
  expect(connection.safeParse(params).success).toBe(true);
  expect(connection.safeParse({...params, redirect_uri:"https://example.org"}).success).toBe(false);
  expect(connection.safeParse({...params, state:"1"}).success).toBe(false);
  expect(exchange.safeParse({code:challenge, verifier}).success).toBe(true);
  expect(exchange.safeParse({code:challenge, verifier:"short"}).success).toBe(false);
});
it("vincula o formulário à sessão, validade e parâmetros originais", () => {
  const expires = Date.now()+60_000;
  const sign = signConsent("browser", params, expires);
  expect(validConsent("browser", params, expires, sign)).toBe(true);
  expect(validConsent("other", params, expires, sign)).toBe(false);
  expect(validConsent("browser", {...params,challenge:verifier}, expires, sign)).toBe(false);
  expect(validConsent("browser", {...params,state:verifier}, expires, sign)).toBe(false);
  const past = expires-80_000;
  expect(validConsent("browser", params, past, signConsent("browser",params,past))).toBe(false);
});
it("restringe HTTPS fora do loopback e fixa o retorno", () => {
  expect(supportedOrigin("http://localhost:3220")).toBe(true);
  expect(supportedOrigin("http://127.0.0.1:3220")).toBe(true);
  expect(supportedOrigin("http://localhost.example.org")).toBe(false);
  expect(supportedOrigin("https://crm.example.org")).toBe(true);
  expect(callback(state)).toBe("wordpanecrm://auth/callback?state="+state+"&error=access_denied");
  expect(callback(state,verifier)).toBe("wordpanecrm://auth/callback?state="+state+"&code="+verifier);
  expect(siguienteSeguro("/app-connect?state=foo")).toBe("/app-connect?state=foo");
  expect(siguienteSeguro("/app-connect?//evil")).toBeNull();
});
