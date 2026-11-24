import { describe, expect, it } from "vitest";
import { officialReviewIntent } from "./officialReviewIntent";

const row = { id: "5248382f-b62d-4e11-a854-b7849b7ef831", version: 1,
  hash: "a".repeat(64), status: "pending", noticePhase: "reviewing", binding: true,
  evidenceState: "document_recorded", hasDeadlineCandidate: true, isTest: true };

describe("official internal review candidate", () => {
  it("derives the same key for a replay, not for another owner, version or hash", () => {
    const run = (patch = {}, owner = "owner") => officialReviewIntent(owner, { ...row, ...patch })?.key;
    expect(run()).toBeDefined();
    expect(run()).toBe(run());
    expect(new Set([run(), run({ version: 2 }), run({ hash: "b".repeat(64) }), run({}, "another")]).size).toBe(4);
  });
  it("never declares a legal deadline or exposes a provided attachment or date", () => {
    const intent = officialReviewIntent("owner", { ...row, dueDate: "2030-01-01", archiveReference: "PRIVATE" });
    expect(intent).toMatchObject({ scope: "internal", queueState: "NOT_CONNECTED", deadline: "candidate_unverified",
      document: "reference_recorded", decision: "CIO_REVIEW_REQUIRED", signatureRequired: true });
    expect(JSON.stringify(intent)).not.toMatch(/2030-01-01|PRIVATE/);
  });
  it.each([{ status: "closed" }, { noticePhase: "completed" }, { version: 0 }, { hash: "" }])(
    "omits closed, completed, or untraceable versions (%o)", patch => {
      expect(officialReviewIntent("owner", { ...row, ...patch })).toBeUndefined();
    },
  );
});
