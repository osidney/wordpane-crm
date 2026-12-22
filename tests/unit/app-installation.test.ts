import { describe, expect, it } from "vitest";
import { deviceName, installationOrigin } from "@/lib/app-installation";
import { centerSections, filterSettings, findSetting } from "@/lib/settings-navigation";

describe("Aplicativos", () => {
  it("usa só a origem HTTPS sem rota, fragmento ou segredo", () => {
    expect(installationOrigin("https://CRM.example:8443/login?token=private#secret")).toBe("https://crm.example:8443");
    for (const input of ["", "http://crm.example", "https://user:pass@crm.example", "https://localhost", "https://127.0.0.1", "https://[::1]"]) {
      expect(installationOrigin(input)).toBeNull();
    }
  });
  it("distingue instalação de integrações", () => {
    const groups = centerSections({ api:true });
    expect(findSetting(groups, "/settings/apps", null)?.label).toBe("Instalar CRM");
    expect(findSetting(groups, "/settings/api", null)?.label).toBe("Aplicativos externos");
    expect(filterSettings(groups, "dispositivos")[0]?.links[0]?.href).toBe("/settings/apps");
  });
  it("descreve o navegador sem expor o identificador completo", () => {
    expect(deviceName("Mozilla/5.0 (Linux; Android 12) Chrome/90 Safari/537")).toBe("Chrome · Android");
    expect(deviceName("Mozilla/5.0 (iPhone) Safari/521")).toBe("Safari · iPhone");
    for (const platform of ["Android", "iOS", "macOS", "Windows"]) {
      expect(deviceName("WordPane CRM / " + platform.toLowerCase())).toBe("WordPane CRM · " + platform);
    }
    expect(deviceName(null)).toBe("Dispositivo");
  });
});
