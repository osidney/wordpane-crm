import { expect, it } from "vitest";
import { deviceStatus, applicationKey } from "@/lib/pwa-device";

const key = "B" + "A".repeat(86);
const sub = {
  options: {
    applicationServerKey: applicationKey(key).buffer,
    userVisibleOnly: true,
  },
  expirationTime: null,
};
it("só reconhece avisos com sessão e dispositivo prontos", () => {
  expect(deviceStatus(true, "granted", sub, key)).toBe("on");
  expect(deviceStatus(false, "granted", sub, key)).toBe("off");
  expect(deviceStatus(false, "default", null, key)).toBe("off");
  expect(deviceStatus(true, "denied", sub, key)).toBe("blocked");
});
it("orienta reativar inscrições ausentes, expiradas ou incompatíveis", () => {
  expect(deviceStatus(true, "granted", null, key)).toBe("repair");
  expect(deviceStatus(true, "default", sub, key)).toBe("repair");
  expect(
    deviceStatus(true, "granted", { ...sub, expirationTime: 1 }, key),
  ).toBe("repair");
  expect(deviceStatus(true, "granted", sub, "BAAB")).toBe("repair");
});
