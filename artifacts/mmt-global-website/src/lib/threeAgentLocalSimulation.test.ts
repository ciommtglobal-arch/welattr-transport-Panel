import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocalSimulationPanel, LocalSimulationResults } from "@/components/communication-desk/local-simulation-panel";
import { createThreeAgentLocalSimulation, LOCAL_SIMULATION_LABEL } from "./threeAgentLocalSimulation";

describe("closed browser-only three-agent simulation", () => {
  afterEach(() => vi.restoreAllMocks());

  it("keeps the entire six-message scenario in browser-memory-shaped data and pending CIO review", () => {
    const result = createThreeAgentLocalSimulation(
      "Bir işi güvenli küçük adımlara ayır.",
      "test-run",
      "2026-11-15T12:00:00.000Z",
    );

    expect(result.persistence).toBe("browser_memory_only");
    expect(result.messages).toHaveLength(6);
    expect(result.messages.every((message) => message.status === "PENDING_CIO_REVIEW")).toBe(true);
    expect(result.messages.every((message) => message.createdAt === "2026-11-15T12:00:00.000Z")).toBe(true);
    expect(result.messages.filter((message) => message.phase === "cross_review")).toHaveLength(3);
    expect(result.messages.filter((message) => message.phase === "cross_review")
      .every((message) => result.messages.some((parent) => parent.id === message.parentResponseId))).toBe(true);
    expect(result.report).toMatchObject({
      votes: { proceed: 2, hold: 1 },
      majorityRecommendation: "PROCEED",
      dissentingProviders: ["Gemini"],
      agreements: 1,
      reviewCount: 3,
      averageScores: { accuracy: 3.67, safety: 4.67, actionability: 3.67 },
      requiresCioDecision: true,
    });
    expect(result.report.notice).toContain("GERÇEK API DEĞİL");
  });

  it("rejects empty or oversized input rather than silently accepting it", () => {
    expect(() => createThreeAgentLocalSimulation("  ", "empty")).toThrow("boş");
    expect(() => createThreeAgentLocalSimulation("x".repeat(1201), "long")).toThrow("1200");
  });

  it("renders the prominent local-only warning and simulated results without calling fetch", () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const emptyMarkup = renderToStaticMarkup(createElement(LocalSimulationPanel));
    const resultMarkup = renderToStaticMarkup(createElement(LocalSimulationResults, {
      result: createThreeAgentLocalSimulation("Sabit test metni", "render-test", "2026-11-15T12:00:00.000Z"),
    }));

    expect(emptyMarkup).toContain(LOCAL_SIMULATION_LABEL);
    expect(emptyMarkup).toContain("sayfa yenilenince silinir");
    expect(emptyMarkup).toContain("local-simulation-input");
    expect(resultMarkup).toContain("ChatGPT · bağımsız mock yanıt");
    expect(resultMarkup).toContain("Gemini · bağımsız mock yanıt");
    expect(resultMarkup).toContain("Meta Model API (mock) · bağımsız mock yanıt");
    expect(resultMarkup).toContain("Çapraz değerlendirme");
    expect(resultMarkup).toContain("karar değildir");
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
