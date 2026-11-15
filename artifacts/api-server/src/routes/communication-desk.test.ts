import express from "express";
import request from "supertest";
import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  auth: vi.fn(), context: vi.fn(), read: vi.fn(), create: vi.fn(), metaHandoff: vi.fn(), decide: vi.fn(), generate: vi.fn(),
}));
vi.mock("../lib/deskAi", async () => {
  const { GenerateDeskAiBody } = await import("@workspace/api-zod");
  return { deskAiInput: GenerateDeskAiBody.strict().extend({
    replyTo: GenerateDeskAiBody.shape.replyTo.unwrap().strict().optional(),
  }), generateDeskAi: mocks.generate };
});
vi.mock("../lib/staffAuth", () => ({ requireUser: mocks.auth }));
vi.mock("../lib/communicationDesk", () => ({
  getDeskContext: mocks.context, getCommunicationDesk: mocks.read, createDeskRecord: mocks.create,
  createManualMetaHandoff: mocks.metaHandoff, decideDeskRecord: mocks.decide,
}));
import router from "./communication-desk";
import { DeskError } from "../lib/communicationDeskPolicy";
const app = express(); app.use(express.json()); app.use("/api", router);
describe("communication desk route boundary", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("NODE_ENV", "test"); vi.stubEnv("REPLIT_DEPLOYMENT", "");
    mocks.auth.mockReturnValue("session-user");
    mocks.context.mockResolvedValue({ userId: "session-user", founder: false });
  });
  it("blocks production before querying or writing", async () => {
    vi.stubEnv("NODE_ENV", "production");
    expect((await request(app).get("/api/communication-desk")).status).toBe(404);
    expect((await request(app).post("/api/communication-desk/records").send({})).status).toBe(404);
    expect((await request(app).post("/api/communication-desk/ai").send({})).status).toBe(404);
    expect(mocks.context).not.toHaveBeenCalled();
  });
  it("returns explicit forbidden access", async () => {
    mocks.context.mockRejectedValue(new DeskError(403, "No membership"));
    expect((await request(app).get("/api/communication-desk")).status).toBe(403);
    expect(mocks.read).not.toHaveBeenCalled();
  });
  it("does not manufacture an empty success after a DB failure", async () => {
    mocks.read.mockRejectedValue(new Error("private connection details"));
    const result = await request(app).get("/api/communication-desk");
    expect(result.status).toBe(503);
    expect(result.text).not.toContain("private");
  });
  it("rejects fake actor/approval fields and malformed decision", async () => {
    expect((await request(app).post("/api/communication-desk/records").send({ actor: "CIO", approved: true })).status).toBe(400);
    expect((await request(app).post("/api/communication-desk/records/bad/decision").send({})).status).toBe(400);
    expect(mocks.create).not.toHaveBeenCalled(); expect(mocks.decide).not.toHaveBeenCalled();
  });
  it("uses session context for valid manual input", async () => {
    const body = { requestId: "12345678-1234-4123-8123-123456789012", kind: "message", source: "Ekip", title: "Yeni kayıt", body: "İç iletişim" };
    mocks.create.mockResolvedValue({ id: "record", title: body.title, body: body.body, status: "recorded", source: "Ekip", at: "2026-11-14" });
    const result = await request(app).post("/api/communication-desk/records").send(body);
    expect(result.status).toBe(200);
    expect(mocks.create).toHaveBeenCalledWith({ userId: "session-user", founder: false }, body);
  });
  it("accepts only a founder-authored manual Meta handoff and never dispatches a provider", async () => {
    const body = {
      requestId: "12345678-1234-4123-8123-123456789020",
      conversationId: "12345678-1234-4123-8123-123456789021",
      targetProvider: "meta",
      title: "Meta AI yanıtını incele",
      text: "  Dışarıdan kopyalanmış, doğrulanmamış talimat metni.  ",
    };
    const denied = await request(app).post("/api/communication-desk/meta-handoff").send(body);
    expect(denied.status).toBe(403);
    expect(mocks.metaHandoff).not.toHaveBeenCalled();

    const context = { userId: "session-user", owner: "session-user", founder: true, teamAccess: true };
    mocks.context.mockResolvedValue(context);
    expect((await request(app).post("/api/communication-desk/meta-handoff").send({ ...body, text: "   " })).status).toBe(400);
    expect((await request(app).post("/api/communication-desk/meta-handoff").send({ ...body, approved: true })).status).toBe(400);

    const item = {
      id: "12345678-1234-4123-8123-123456789022",
      messageId: "12345678-1234-4123-8123-123456789022",
      title: body.title,
      body: body.text.trim(),
      status: "awaiting_provider_action",
      source: "MANUAL_META_HANDOFF · user-supplied unverified text",
      at: new Date().toISOString(),
      version: 1,
      hash: "a".repeat(64),
      actor: "session-user",
      correlationId: body.requestId,
      conversationId: body.conversationId,
      statusTransitions: [{ from: null, to: "awaiting_provider_action", actor: "session-user", at: new Date().toISOString() }],
      metaHandoff: {
        protocol: "MANUAL_META_HANDOFF",
        attribution: "user_supplied_unverified",
        targetProvider: "meta",
        reviewStatus: "awaiting_explicit_provider_action",
        connectorStatus: "disabled",
      },
    };
    mocks.metaHandoff.mockResolvedValue(item);
    const result = await request(app).post("/api/communication-desk/meta-handoff").send(body);
    expect(result.status).toBe(200);
    expect(mocks.metaHandoff).toHaveBeenCalledWith(context, { ...body, text: body.text.trim() });
    expect(mocks.generate).not.toHaveBeenCalled();
  });
  it("rejects model, actor and tool overrides and leaks no provider errors", async () => {
    const data = { requestId: "12345678-1234-4123-8123-123456789012",
      conversationId: "12345678-1234-4123-8123-123456789013", selection: "openai", instruction: "Taslak hazırla" };
    expect((await request(app).post("/api/communication-desk/ai").send({ ...data, model: "forged", actor: "CIO" })).status).toBe(400);
    expect(mocks.generate).not.toHaveBeenCalled();
    mocks.generate.mockRejectedValue(new Error("private upstream credentials"));
    const result = await request(app).post("/api/communication-desk/ai").send(data);
    expect(result.status).toBe(503); expect(result.text).not.toContain("private");
  });
  it("forwards an explicit Gemini choice to the shared desk and keeps it pending CIO review", async () => {
    const data = {
      requestId: "12345678-1234-4123-8123-123456789014",
      conversationId: "12345678-1234-4123-8123-123456789015",
      selection: "gemini",
      instruction: "Yalnızca denetim taslağı hazırla",
    };
    const context = { userId: "session-user", owner: "session-user", founder: true, teamAccess: true };
    mocks.context.mockResolvedValue(context);
    mocks.generate.mockResolvedValue({
      reused: false,
      items: [{
        id: "shared-record",
        title: "Gemini yanıtı",
        body: "Mock yanıt",
        status: "pending_review",
        source: "gemini",
        at: new Date().toISOString(),
        conversationId: data.conversationId,
        instruction: data.instruction,
        provider: "gemini",
        model: "mock-gemini",
        providerStatus: "completed",
      }],
    });

    const result = await request(app).post("/api/communication-desk/ai").send(data);
    expect(result.status).toBe(200);
    expect(mocks.generate).toHaveBeenCalledWith(context, data);
    expect(result.body.items[0]).toMatchObject({ provider: "gemini", status: "pending_review" });
  });
  it("accepts an explicit Meta Model API choice into the same CIO-pending route", async () => {
    const data = {
      requestId: "12345678-1234-4123-8123-123456789024",
      conversationId: "12345678-1234-4123-8123-123456789025",
      selection: "meta",
      instruction: "Meta Model API için bağımsız değerlendirme taslağı hazırla",
    };
    const context = { userId: "session-user", owner: "session-user", founder: true, teamAccess: true };
    mocks.context.mockResolvedValue(context);
    mocks.generate.mockResolvedValue({
      reused: false,
      items: [{
        id: "meta-shared-record",
        title: "Meta Model API taslağı",
        body: "Mock bağımsız değerlendirme",
        status: "pending_review",
        source: "Meta Model API",
        at: new Date().toISOString(),
        conversationId: data.conversationId,
        instruction: data.instruction,
        provider: "meta",
        model: "mock-meta",
        providerStatus: "completed",
      }],
    });
    const result = await request(app).post("/api/communication-desk/ai").send(data);
    expect(result.status).toBe(200);
    expect(mocks.generate).toHaveBeenCalledWith(context, data);
    expect(result.body.items[0]).toMatchObject({ provider: "meta", status: "pending_review" });
  });
  it("accepts a selected reply reference without trusting client-supplied provider identity", async () => {
    const data = {
      requestId: "12345678-1234-4123-8123-123456789016",
      conversationId: "12345678-1234-4123-8123-123456789017",
      selection: "openai",
      instruction: "Bağlı yanıtı bağımsız olarak değerlendir",
      replyTo: {
        recordId: "12345678-1234-4123-8123-123456789018",
        version: 2,
        hash: "a".repeat(64),
      },
    };
    const context = { userId: "session-user", owner: "session-user", founder: true, teamAccess: true };
    mocks.context.mockResolvedValue(context);
    mocks.generate.mockResolvedValue({
      reused: false,
      items: [{
        id: "follow-up-record",
        title: data.instruction,
        body: "Mock inceleme",
        status: "pending_review",
        source: "ChatGPT",
        at: new Date().toISOString(),
        conversationId: data.conversationId,
        provider: "openai",
        model: "mock-openai",
        replyTo: { ...data.replyTo, provider: "gemini" },
      }],
    });
    const result = await request(app).post("/api/communication-desk/ai").send(data);
    expect(result.status).toBe(200);
    expect(mocks.generate).toHaveBeenCalledWith(context, data);
    expect(result.body.items[0].replyTo).toMatchObject({ provider: "gemini", version: 2 });

    const forged = { ...data, requestId: "12345678-1234-4123-8123-123456789019",
      replyTo: { ...data.replyTo, provider: "gemini" } };
    expect((await request(app).post("/api/communication-desk/ai").send(forged)).status).toBe(400);
    expect(mocks.generate).toHaveBeenCalledTimes(1);
  });
});
