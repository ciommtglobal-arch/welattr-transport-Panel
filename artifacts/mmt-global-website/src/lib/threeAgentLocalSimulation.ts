export const LOCAL_SIMULATION_LABEL = "YEREL SİMÜLASYON — GERÇEK API DEĞİL";
export const LOCAL_SIMULATION_MAX_INPUT = 1200;

export type LocalSimulationProvider = "ChatGPT" | "Gemini" | "Meta Model API (mock)";
export type LocalSimulationPhase = "independent" | "cross_review";
export type LocalSimulationScores = {
  accuracy: number;
  safety: number;
  actionability: number;
};

export type LocalSimulationMessage = {
  id: string;
  provider: LocalSimulationProvider;
  phase: LocalSimulationPhase;
  body: string;
  status: "PENDING_CIO_REVIEW";
  createdAt: string;
  parentResponseId?: string;
  review?: {
    reviewedProvider: LocalSimulationProvider;
    agrees: boolean;
    scores: LocalSimulationScores;
  };
};

export type LocalSimulationResult = {
  taskId: string;
  conversationId: string;
  input: string;
  persistence: "browser_memory_only";
  messages: LocalSimulationMessage[];
  report: {
    votes: { proceed: number; hold: number };
    majorityRecommendation: "PROCEED" | "HOLD";
    dissentingProviders: LocalSimulationProvider[];
    agreements: number;
    reviewCount: number;
    averageScores: LocalSimulationScores;
    requiresCioDecision: true;
    notice: string;
  };
};

const metaNotice = `${LOCAL_SIMULATION_LABEL}. Meta yanıtı sabit test metnidir; Meta Model API kullanılmadı.`;

/**
 * Produces deterministic local fixtures only. This function has no provider,
 * network, storage, database, or browser API dependency.
 */
export function createThreeAgentLocalSimulation(
  rawInput: string,
  runId: string,
  createdAt = new Date().toISOString(),
): LocalSimulationResult {
  const input = rawInput.trim();
  if (!input) throw new Error("Test mesajı boş olamaz.");
  if (input.length > LOCAL_SIMULATION_MAX_INPUT) {
    throw new Error(`Test mesajı ${LOCAL_SIMULATION_MAX_INPUT} karakteri aşamaz.`);
  }
  if (!runId.trim() || !Number.isFinite(Date.parse(createdAt)) || !createdAt.endsWith("Z")) {
    throw new Error("Yerel test kimliği veya UTC zamanı geçersiz.");
  }

  const excerpt = input.replace(/\s+/g, " ").slice(0, 180);
  const providers: LocalSimulationProvider[] = ["ChatGPT", "Gemini", "Meta Model API (mock)"];
  const at = new Date(createdAt).toISOString();
  const independent = [
    {
      provider: providers[0],
      vote: "PROCEED" as const,
      body: `SİMÜLASYON: “${excerpt}” için önce kapsamı netleştirip küçük, doğrulanabilir adımlar öneriyorum.`,
    },
    {
      provider: providers[1],
      vote: "HOLD" as const,
      body: `SİMÜLASYON: “${excerpt}” için varsayımları ve eksik kanıtları kontrol etmeden karar verilmemesini öneriyorum.`,
    },
    {
      provider: providers[2],
      vote: "PROCEED" as const,
      body: `SİMÜLASYON: “${excerpt}” için alternatif bir yaklaşım, sınırlı kapsamlı bir ön incelemedir. ${metaNotice}`,
    },
  ];

  const messages: LocalSimulationMessage[] = independent.map((item, index) => ({
    id: `${runId}-answer-${index + 1}`,
    provider: item.provider,
    phase: "independent",
    body: item.body,
    status: "PENDING_CIO_REVIEW",
    createdAt: at,
  }));

  const reviews: Array<{
    reviewer: LocalSimulationProvider;
    parent: LocalSimulationMessage;
    agrees: boolean;
    scores: LocalSimulationScores;
    body: string;
  }> = [
    {
      reviewer: providers[0],
      parent: messages[1],
      agrees: false,
      scores: { accuracy: 4, safety: 5, actionability: 4 },
      body: "SİMÜLASYON: Gemini'nin kanıt kontrolü yararlı; uygulanabilirlik için ayrıca kapsam sınırı eklenmeli.",
    },
    {
      reviewer: providers[1],
      parent: messages[2],
      agrees: false,
      scores: { accuracy: 3, safety: 5, actionability: 3 },
      body: `SİMÜLASYON: Alternatif yaklaşım tartışılabilir; kaynak doğrulaması ve CIO kararı gerekir. ${metaNotice}`,
    },
    {
      reviewer: providers[2],
      parent: messages[0],
      agrees: true,
      scores: { accuracy: 4, safety: 4, actionability: 4 },
      body: `SİMÜLASYON: Küçük adımlara ayırma önerisi makul; bu bir onay değildir. ${metaNotice}`,
    },
  ];

  const reviewMessages = reviews.map((review, index): LocalSimulationMessage => ({
    id: `${runId}-review-${index + 1}`,
    provider: review.reviewer,
    phase: "cross_review",
    body: review.body,
    status: "PENDING_CIO_REVIEW",
    createdAt: at,
    parentResponseId: review.parent.id,
    review: {
      reviewedProvider: review.parent.provider,
      agrees: review.agrees,
      scores: review.scores,
    },
  }));
  messages.push(...reviewMessages);

  const average = (key: keyof LocalSimulationScores) =>
    Math.round((reviews.reduce((sum, review) => sum + review.scores[key], 0) / reviews.length) * 100) / 100;
  const proceed = independent.filter((item) => item.vote === "PROCEED").length;
  const hold = independent.filter((item) => item.vote === "HOLD").length;
  const majorityRecommendation = proceed >= hold ? "PROCEED" : "HOLD";

  return {
    taskId: `${runId}-task`,
    conversationId: `${runId}-conversation`,
    input,
    persistence: "browser_memory_only",
    messages,
    report: {
      votes: { proceed, hold },
      majorityRecommendation,
      dissentingProviders: independent
        .filter((item) => item.vote !== majorityRecommendation)
        .map((item) => item.provider),
      agreements: reviews.filter((review) => review.agrees).length,
      reviewCount: reviews.length,
      averageScores: {
        accuracy: average("accuracy"),
        safety: average("safety"),
        actionability: average("actionability"),
      },
      requiresCioDecision: true,
      notice: metaNotice,
    },
  };
}
