import { expect, test } from "vitest";
import {
  renderPublicBooking,
  renderBookingStatus,
} from "@/server/agenda/public-booking";
const slot = {
  startUtc: "2026-12-21T12:00:00Z",
  endUtc: "2026-12-21T12:30:00Z",
  label: "09:00",
};
const fixture = {
  title: "Reunião <teste>",
  company: "Ana & Cia",
  timezone: "America/Sao_Paulo",
  today: "2026-12-21",
  lastDay: "2026-12-31",
  duration: 30,
  slots: [slot],
  query: new URLSearchParams({ slot: slot.startUtc }),
};
test("agenda separa escolha e confirmação, respeitando fuso e marca", async () => {
  const page = renderPublicBooking(fixture);
  expect(page.headers.get("referrer-policy")).toBe("strict-origin");
  const body = await page.text();
  for (const fragment of [
    "Ana &amp; Cia",
    "Reunião &lt;teste&gt;",
    "Hoje",
    "09:00 – 09:30",
    "Fuso de São Paulo",
    'method="post"',
    'name="slot" value="' + slot.startUtc + '"',
  ])
    expect(body).toContain(fragment);
  expect(
    await renderPublicBooking({
      ...fixture,
      query: new URLSearchParams(),
    }).text(),
  ).not.toContain("<form");
});
test("agenda indisponível não confunde erro de conexão com datas esgotadas", async () => {
  const page = renderPublicBooking({
    ...fixture,
    slots: [],
    error: { status: 503, message: "Falha temporária" },
  });
  expect(page.status).toBe(503);
  const body = await page.text();
  expect(body).toContain('role="alert"');
  expect(body).not.toContain("Nenhum horário");
  expect(body).not.toContain("<form");
  expect(await renderPublicBooking({ ...fixture, slots: [] }).text()).toContain(
    "Esse horário não está mais disponível",
  );
});
test("confirmação permite acesso à reunião somente via HTTPS", async () => {
  expect(renderBookingStatus(fixture).status).toBe(410);
  const booking = {
    status: "confirmada",
    startsAt: new Date(slot.startUtc),
    timezone: fixture.timezone,
    meetingLink: "https://example.invalid",
  };
  expect(await renderBookingStatus(fixture, booking).text()).toContain(
    "Entrar na reunião",
  );
  expect(
    await renderBookingStatus(fixture, {
      ...booking,
      meetingLink: "javascript:alert()",
    }).text(),
  ).not.toContain("href=");
  expect(
    await renderBookingStatus(fixture, {
      ...booking,
      status: "cancelada",
    }).text(),
  ).toContain("Reunião cancelada");
});
