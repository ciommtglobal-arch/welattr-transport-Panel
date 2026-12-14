import { describe, expect, it } from "vitest";
import { shouldStartApiBackgroundWorkers } from "./apiStartupPolicy";

describe("API background worker startup policy", () => {
  it("keeps the existing production startup path", () => {
    expect(shouldStartApiBackgroundWorkers({ NODE_ENV: "production" })).toBe(true);
  });

  it.each(["development", "test", "staging", undefined])(
    "does not start API background workers in %s",
    (NODE_ENV) => {
      expect(shouldStartApiBackgroundWorkers({ NODE_ENV })).toBe(false);
    },
  );
});
