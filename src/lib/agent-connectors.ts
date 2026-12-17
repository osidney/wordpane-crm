import { z } from "zod";
export const connectors = {
  api: "API JSON",
  n8n: "n8n",
  erp: "ERP via API",
  woocommerce: "WooCommerce",
  sheets: "Google Sheets",
  drive: "Google Drive",
};
export const connectorSchema = z
  .strictObject({
    kind: z.enum(["api", "n8n", "erp", "woocommerce", "sheets", "drive"]),
    address: z.string().trim().min(1).max(1024),
    secret: z.string().trim().max(8000),
    path: z
      .string()
      .trim()
      .max(180)
      .regex(/^[\w.-]*$/),
    fields: z
      .string()
      .trim()
      .max(320)
      .regex(/^[\w., -]*$/),
    range: z.string().trim().max(150),
  })
  .refine((c) => {
    if (c.kind === "sheets" || c.kind === "drive")
      return (
        /^[a-zA-Z0-9_-]+$/.test(c.address) &&
        !!c.secret &&
        (c.kind !== "sheets" || !!c.range)
      );
    try {
      const u = new URL(c.address);
      return (
        u.protocol === "https:" &&
        !u.port &&
        !u.username &&
        !u.password &&
        !u.search &&
        !u.hash &&
        /^([a-z0-9-]+\.)+[a-z]{2,}$/i.test(u.hostname) &&
        (c.kind === "woocommerce"
          ? /^ck_[a-z0-9]+:cs_[a-z0-9]+$/i.test(c.secret)
          : c.fields.split(",").some((s) => s.trim()) &&
            !/[\r\n]/.test(c.secret))
      );
    } catch {
      return false;
    }
  });
export type Connector = z.infer<typeof connectorSchema>;
