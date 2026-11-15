import assert from "node:assert/strict";
import { geminiWorkspaceEnabled, sendGeminiInstruction } from "../src/lib/geminiWorkspace";

async function main() {
  assert.equal(process.env.NODE_ENV, "development", "This static check is preview-only.");
  assert.equal(process.env.REPLIT_DEPLOYMENT, undefined, "Deployment checks must not run here.");
  assert.equal(geminiWorkspaceEnabled(), true);
  await assert.rejects(
    sendGeminiInstruction("local-test-actor", {
      requestId: "11111111-1111-4111-8111-111111111111",
      instruction: "Yerel entegrasyon sınaması",
    }),
    (error: unknown) => typeof error === "object" && error !== null && "status" in error && error.status === 410,
  );
  console.log("PASS: standalone Gemini send is disabled; use the shared Communication Desk. No DB or model call was made.");
}
main().catch(() => {
  console.error("Gemini shared-workspace static check failed.");
  process.exitCode = 1;
});
