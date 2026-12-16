import { expect, it } from "vitest";
import { cardOwner } from "@/lib/pipeline-owner";
import { profilePhoto } from "@/server/profile-photo";

const lead = {
  nextOwner: null, nextOwnerName: null,
  conversationOwner: "m1", conversationOwnerName: "Sidney Andrews",
};
const image = "data:image/jpeg;base64,/9j/2Q==";
const photos = { m1: profilePhoto("one@example.invalid", image), m2: "https://example.invalid/avatar.jpg" };

it("usa a foto definida no perfil do responsável pela conversa", () => {
  expect(cardOwner(lead, photos)).toEqual({
    name: "Sidney Andrews", photo: image, title: "Responsável pela conversa",
  });
});

it("troca nome e foto juntos quando a próxima ação tem outro responsável", () => {
  const assigned = { ...lead, nextOwner: "m2", nextOwnerName: "Ana Lima" };
  expect(cardOwner(assigned, photos)).toEqual({
    name: "Ana Lima", photo: photos.m2, title: "Responsável pela próxima ação",
  });
  expect(cardOwner(assigned, { m1: image })?.photo).toBeUndefined();
});

it("mantém o nome sem foto e omite o campo sem responsável", () => {
  expect(cardOwner(lead)?.name).toBe("Sidney Andrews");
  expect(cardOwner({ ...lead, conversationOwner: null }, photos)).toBeNull();
});
