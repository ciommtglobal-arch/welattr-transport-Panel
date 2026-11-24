import { createHash } from "node:crypto";
import { z } from "zod/v4";

const source = z.object({
  id: z.uuid(), version: z.number().int().min(1).max(2_147_483_647),
  hash: z.string().regex(/^[a-f0-9]{64}$/),
  status: z.enum(["active", "pending", "blocked", "closed"]),
  noticePhase: z.enum(["new", "document_pending", "reviewing", "action_pending", "completed"]).nullable(),
  evidenceState: z.enum(["missing", "reference_only", "document_recorded"]),
  hasDeadlineCandidate: z.boolean(),
  binding: z.boolean(),
  isTest: z.boolean(),
});

/** Pure projection of an owner-filtered server row; never a queue insertion. */
export function officialReviewIntent(owner: string, input: unknown) {
  const parsed = source.safeParse(input);
  if (!owner || !parsed.success) return undefined;
  const row = parsed.data;
  if (row.status === "closed" || row.noticePhase === "completed") return undefined;
  // Repeated reads/saves of the same version can refer to exactly the same job.
  // Distinct versions are distinct review candidates even if the content is unchanged.
  const digest = createHash("sha256")
    .update(JSON.stringify(["mmt-internal-official-review/v1", owner, row.id, row.version, row.hash])).digest("hex");
  const key = `${digest.slice(0, 8)}-${digest.slice(8, 12)}-8${digest.slice(13, 16)}-a${digest.slice(17, 20)}-${digest.slice(20, 32)}`;
  return {
    key, recordId: row.id, version: row.version, hash: row.hash,
    scope: "internal" as const, decision: "CIO_REVIEW_REQUIRED" as const,
    queueState: "NOT_CONNECTED" as const,
    evidence: row.evidenceState,
    document: row.noticePhase === null ? "not_applicable" as const
      : row.evidenceState === "document_recorded" ? "reference_recorded" as const : "pending" as const,
    deadline: row.hasDeadlineCandidate ? "candidate_unverified" as const : "pending" as const,
    signatureRequired: row.binding, isTest: row.isTest,
  };
}
