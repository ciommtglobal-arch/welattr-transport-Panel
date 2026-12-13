import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CioIntegrationMonitoring } from "@/components/cio-control-center";
import { getCioIntegrationInventory, maskSensitiveText } from "./cio-integration-monitoring";

describe("CIO integration evidence cards", () => {
  afterEach(() => vi.restoreAllMocks());

  it("keeps unknown integrations unverified and provides scope, permissions, cost risk, and next step", () => {
    const items = getCioIntegrationInventory("unverified");

    expect(items.length).toBeGreaterThan(10);
    expect(items.every((item) => item.evidenceType && item.evidenceSource && item.permission
      && item.dataScope && item.costRisk && item.nextStep)).toBe(true);
    expect(items.find((item) => item.id === "report-api")?.status).toContain("doğrulanamadı");
    expect(items.find((item) => item.id === "neon")?.status).toContain("doğrulanmadı");
    expect(items.find((item) => item.id === "public-portals")?.status).toContain("bulunmadı");
    expect(items.filter((item) => ["github", "render", "neon", "chatgpt", "gemini"].includes(item.id))
      .every((item) => item.state !== "response")).toBe(true);
  });

  it("does not treat the local report response as proof of a Neon connection", () => {
    const items = getCioIntegrationInventory("verified");
    expect(items.find((item) => item.id === "report-api")?.state).toBe("response");
    expect(items.find((item) => item.id === "neon")?.state).toBe("reported");
    expect(items.find((item) => item.id === "neon")?.evidenceSource).toContain("Neon host/branch kanıtı değildir");
  });

  it("masks credential values, email addresses, and long numeric identifiers", () => {
    const masked = maskSensitiveText(
      "token=secret-value-123456 user@example.com 12345678901 Bearer abcdefghijklmnop https://name:password@host.test",
    );

    expect(masked).not.toContain("secret-value-123456");
    expect(masked).not.toContain("user@example.com");
    expect(masked).not.toContain("12345678901");
    expect(masked).not.toContain("abcdefghijklmnop");
    expect(masked).not.toContain("name:password");
    expect(masked).toContain("[gizlendi]");
    expect(masked).toContain("[e-posta gizlendi]");
    expect(masked).toContain("[numara gizlendi]");
  });

  it("renders the mobile-first inventory without issuing network requests", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const markup = renderToStaticMarkup(createElement(CioIntegrationMonitoring, { reportConnection: "loading" }));

    expect(markup).toContain("section-cio-integrations");
    expect(markup).toContain("Güvenli sonraki adım");
    expect(markup).toContain("Ücretsiz Agent modu");
    expect(markup).toContain("grid list-none gap-2");
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
