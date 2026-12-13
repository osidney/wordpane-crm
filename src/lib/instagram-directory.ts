export function instagramHandle(input: string) {
  const value = input.trim().replace(/^@/, "");
  return /^(?!.*\.\.)[a-z0-9_](?:[a-z0-9_.]{0,28}[a-z0-9_])?$/i.test(value) ? value : "";
}

export function instagramSearchKey(input: string) {
  return input.trim().replace(/^@/, "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

export type InstagramPerson = { name?: string | null; username?: string | null; photo?: string | null };
export type DirectProfile = InstagramPerson & { id: string };
export type CommentPerson = DirectProfile & {
  text: string; at: string; status: "available" | "sent" | "expired" | "unavailable";
};
