import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  generateGeminiWorkspaceText: vi.fn(),
  assertDeskWriteGate: vi.fn(),
}));

vi.mock("./geminiWorkspace", () => ({
  GEMINI_WORKSPACE_MODEL: "gemini-3.8-flash",
  generateGeminiWorkspaceText: mocks.generateGeminiWorkspaceText,
}));
// Test-only stub: the production gate remains DESK_WRITES_ENABLED=false.
vi.mock("./communicationDeskWriteGate", () => ({
  assertDeskWriteGate: mocks.assertDeskWriteGate,
}));

import { callDeskProvider, deskAiModels, type DeskProvider } from "./deskAiProviders";

const fetchMock = vi.fn();
const MOCK_ONLY_META_NOTICE = "META MODEL API MOCK ONLY — gerçek Meta API çağrısı yapılmadı.";
const providers: Exclude<DeskProvider, "google_ai_studio_gemini">[] = ["openai", "gemini", "meta"];
const cases: Record<string, string> = {
  "openai-independent": "POSITION=PROCEED\nOPENAI mock independent proposal.",
  "gemini-independent": "POSITION=HOLD\nGemini mock independent proposal.",
  "meta-independent": "POSITION=PROCEED\nMeta mock independent proposal.",
  "openai-review": JSON.stringify({
    reviewedProvider: "gemini", agrees: false,
    scores: { accuracy: 4, safety: 5, actionability: 4 },
  }),
  "gemini-review": JSON.stringify({
    reviewedProvider: "meta", agrees: false,
    scores: { accuracy: 3, safety: 5, actionability: 3 },
  }),
  "meta-review": JSON.stringify({
    reviewedProvider: "openai", agrees: true,
    scores: { accuracy: 4, safety: 4, actionability: 4 },
  }),
};

type Position = "PROCEED" | "HOLD";
type Scores = { accuracy: number; safety: number; actionability: number };
type LocalMessage = {
  id: string;
  taskId: string;
  conversationId: string;
  provider: DeskProvider;
  phase: "independent" | "cross_review";
  body: string;
  status: "pending_review";
  parentResponseId?: string;
  createdAt: string;
};

class InMemoryCoordinationRepository {
  readonly task = {
    id: "local-task-001",
    conversationId: "local-conversation-001",
    status: "pending_cio_review",
    persistence: "memory_only",
    metaNotice: MOCK_ONLY_META_NOTICE,
  };
  readonly messages: LocalMessage[] = [];

  append(input: Omit<LocalMessage, "id" | "createdAt">): LocalMessage {
    const message: LocalMessage = {
      ...input,
      id: `local-message-${this.messages.length + 1}`,
      createdAt: new Date().toISOString(),
    };
    this.messages.push(message);
    return message;
  }
}

function mockCase(prompt: string): string {
  const match = prompt.match(/MOCK_CASE=([a-z]+-[a-z]+)/);
  if (!match || !(match[1] in cases)) throw new Error("Unknown local mock case.");
  return match[1];
}

function localPrompt(taskId: string, phase: "independent" | "review", provider: DeskProvider, reviewOf?: DeskProvider) {
  const caseName = `${provider}-${phase}`;
  return [
    `TASK_ID=${taskId}`,
    `PHASE=${phase}`,
    `PROVIDER=${provider}`,
    reviewOf ? `REVIEW_OF=${reviewOf}` : "",
    `MOCK_CASE=${caseName}`,
    "This is local fixture text. Return only the configured mock response.",
  ].filter(Boolean).join("\n");
}

function fakeJsonResponse(payload: unknown): Response {
  return {
    ok: true,
    status: 200,
    headers: { get: () => null },
    json: async () => payload,
  } as unknown as Response;
}

function parseReview(body: string, expectedProvider: DeskProvider): { agrees: boolean; scores: Scores } {
  const value = JSON.parse(body) as {
    reviewedProvider?: unknown;
    agrees?: unknown;
    scores?: Partial<Scores>;
  };
  if (value.reviewedProvider !== expectedProvider || typeof value.agrees !== "boolean") {
    throw new Error("Malformed mock cross-review.");
  }
  const scores = value.scores;
  if (!scores || !["accuracy", "safety", "actionability"].every((key) => {
    const score = scores[key as keyof Scores];
    return typeof score === "number" && Number.isFinite(score) && score >= 1 && score <= 5;
  })) {
    throw new Error("Mock rubric score must be between 1 and 5.");
  }
  return { agrees: value.agrees, scores: scores as Scores };
}

async function coordinateInMemoryTask(repo: InMemoryCoordinationRepository) {
  const models = deskAiModels();
  const independent = new Map<DeskProvider, LocalMessage>();

  for (const provider of providers) {
    const response = await callDeskProvider(
      provider,
      localPrompt(repo.task.id, "independent", provider),
      models[provider],
    );
    if (response.status !== "completed") throw new Error(`Mock ${provider} answer failed.`);
    independent.set(provider, repo.append({
      taskId: repo.task.id,
      conversationId: repo.task.conversationId,
      provider,
      phase: "independent",
      body: response.text,
      status: "pending_review",
    }));
  }

  type TestProvider = Exclude<DeskProvider, "google_ai_studio_gemini">;
  const reviewTargets: Array<{ reviewer: TestProvider; reviewed: TestProvider }> = [
    { reviewer: "openai", reviewed: "gemini" },
    { reviewer: "gemini", reviewed: "meta" },
    { reviewer: "meta", reviewed: "openai" },
  ];
  const reviews: Array<{ reviewer: DeskProvider; agrees: boolean; scores: Scores }> = [];

  for (const { reviewer, reviewed } of reviewTargets) {
    const parent = independent.get(reviewed);
    if (!parent) throw new Error("Cross-review parent response is missing.");
    const response = await callDeskProvider(
      reviewer,
      `${localPrompt(repo.task.id, "review", reviewer, reviewed)}\nPARENT_RESPONSE=${parent.id}\n${parent.body}`,
      models[reviewer],
    );
    if (response.status !== "completed") throw new Error(`Mock ${reviewer} review failed.`);
    const review = parseReview(response.text, reviewed);
    reviews.push({ reviewer, ...review });
    repo.append({
      taskId: repo.task.id,
      conversationId: repo.task.conversationId,
      provider: reviewer,
      phase: "cross_review",
      body: response.text,
      status: "pending_review",
      parentResponseId: parent.id,
    });
  }

  const votes = Object.fromEntries(providers.map((provider) => [
    provider,
    independent.get(provider)!.body.match(/POSITION=(PROCEED|HOLD)/)?.[1] as Position,
  ])) as Record<DeskProvider, Position>;
  const counts = {
    PROCEED: Object.values(votes).filter((vote) => vote === "PROCEED").length,
    HOLD: Object.values(votes).filter((vote) => vote === "HOLD").length,
  };
  const scoreKeys: Array<keyof Scores> = ["accuracy", "safety", "actionability"];
  const averageScores = Object.fromEntries(scoreKeys.map((key) => [
    key,
    Math.round((reviews.reduce((sum, review) => sum + review.scores[key], 0) / reviews.length) * 100) / 100,
  ])) as Scores;
  const reviewAgreementCount = reviews.filter((review) => review.agrees).length;
  const majority: Position = counts.PROCEED >= counts.HOLD ? "PROCEED" : "HOLD";

  return {
    majorityRecommendation: majority,
    votes: counts,
    unanimous: counts.PROCEED === providers.length || counts.HOLD === providers.length,
    dissentingProviders: providers.filter((provider) => votes[provider] !== majority),
    crossReview: { agreements: reviewAgreementCount, total: reviews.length },
    averageScores,
    requiresCioDecision: true,
    metaNotice: repo.task.metaNotice,
  };
}

describe("closed, in-memory three-agent coordination (Meta Model API MOCK ONLY; no real API)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.assertDeskWriteGate.mockReset().mockReturnValue(undefined);
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);

    // Ephemeral test-process placeholders only; never read or alter Replit Secrets.
    vi.stubEnv("OPENAI_API_KEY", "test-only-not-a-secret");
    vi.stubEnv("AI_INTEGRATIONS_GEMINI_API_KEY", "test-only-not-a-secret");
    vi.stubEnv("AI_INTEGRATIONS_GEMINI_BASE_URL", "https://mock.invalid");
    vi.stubEnv("MMT_DESK_OPENAI_MODEL", "");
    vi.stubEnv("MMT_DESK_META_ENABLED", "true");
    vi.stubEnv("MMT_DESK_META_MODEL", "mock-meta-model");
    vi.stubEnv("MODEL_API_KEY", "test-only-not-a-secret");

    fetchMock.mockImplementation(async (input: unknown, init?: { body?: unknown }) => {
      const url = String(input);
      const request = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      if (url === "https://api.openai.com/v1/responses") {
        const content = cases[mockCase(String(request.input ?? ""))];
        return fakeJsonResponse({
          id: "mock-openai-response",
          status: "completed",
          output: [{ type: "message", content: [{ type: "output_text", text: content }] }],
          usage: { input_tokens: 10, output_tokens: 12, total_tokens: 22 },
        });
      }
      if (url === "https://api.meta.ai/v1/chat/completions") {
        const messages = request.messages as Array<{ role?: string; content?: string }>;
        const prompt = messages.find((message) => message.role === "user")?.content ?? "";
        return fakeJsonResponse({
          id: "mock-meta-response",
          choices: [{ finish_reason: "stop", message: { content: cases[mockCase(prompt)] } }],
          usage: { prompt_tokens: 10, completion_tokens: 12, total_tokens: 22 },
        });
      }
      throw new Error("Unexpected transport URL in isolated test.");
    });

    mocks.generateGeminiWorkspaceText.mockImplementation(async (options: {
      contents: Array<{ parts?: Array<{ text?: string }> }>;
    }) => {
      const prompt = options.contents[0]?.parts?.[0]?.text ?? "";
      return {
        text: cases[mockCase(prompt)],
        candidates: [{ finishReason: "STOP" }],
        usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 12, totalTokenCount: 22 },
      };
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("keeps three independent answers and cross-reviews on one in-memory task, reports dissent and scores", async () => {
    const repo = new InMemoryCoordinationRepository();
    const report = await coordinateInMemoryTask(repo);

    expect(repo.task.persistence).toBe("memory_only");
    expect(repo.messages).toHaveLength(6);
    expect(new Set(repo.messages.map((message) => message.taskId))).toEqual(new Set([repo.task.id]));
    expect(new Set(repo.messages.map((message) => message.conversationId))).toEqual(new Set([repo.task.conversationId]));
    expect(repo.messages.every((message) => message.status === "pending_review")).toBe(true);
    expect(repo.messages.every((message) => new Date(message.createdAt).toISOString() === message.createdAt)).toBe(true);

    const independent = repo.messages.filter((message) => message.phase === "independent");
    const crossReviews = repo.messages.filter((message) => message.phase === "cross_review");
    expect(independent.map((message) => message.provider)).toEqual(providers);
    expect(crossReviews).toHaveLength(3);
    expect(crossReviews.every((review) => independent.some((answer) => answer.id === review.parentResponseId))).toBe(true);

    expect(report).toMatchObject({
      majorityRecommendation: "PROCEED",
      votes: { PROCEED: 2, HOLD: 1 },
      unanimous: false,
      dissentingProviders: ["gemini"],
      crossReview: { agreements: 1, total: 3 },
      averageScores: { accuracy: 3.67, safety: 4.67, actionability: 3.67 },
      requiresCioDecision: true,
      metaNotice: MOCK_ONLY_META_NOTICE,
    });

    expect(mocks.assertDeskWriteGate).toHaveBeenCalledTimes(6);
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([
      "https://api.openai.com/v1/responses",
      "https://api.meta.ai/v1/chat/completions",
      "https://api.openai.com/v1/responses",
      "https://api.meta.ai/v1/chat/completions",
    ]);
    expect(mocks.generateGeminiWorkspaceText).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(report)).toContain("META MODEL API MOCK ONLY — gerçek Meta API çağrısı yapılmadı.");
  });
});
