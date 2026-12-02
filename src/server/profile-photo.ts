import { createHash } from "node:crypto";

export function profilePhoto(email: string, image?: string | null) {
  if (image && (/^data:image\/jpeg;base64,[a-z0-9+/=]+$/i.test(image) || /^https:\/\//.test(image))) return image;
  const hash = createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
  return `https://gravatar.com/avatar/${hash}?s=160&d=404`;
}
