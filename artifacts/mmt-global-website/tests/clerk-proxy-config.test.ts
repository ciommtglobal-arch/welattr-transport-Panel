import assert from "node:assert/strict";
import test from "node:test";
import { resolveClerkProxyConfig } from "../src/lib/clerk-proxy-config.ts";

test("Development leaves Clerk proxy unset and keeps its separate direct instance", () => {
  assert.deepEqual(
    resolveClerkProxyConfig(undefined, "https://preview.example.replit.dev", false),
    {},
  );
  assert.deepEqual(
    resolveClerkProxyConfig("https://preview.example.replit.dev/api/__clerk", "https://preview.example.replit.dev", false),
    { error: "unexpected-development-value" },
  );
});

test("Production accepts only a configured same-origin HTTPS proxy at the canonical path", () => {
  assert.deepEqual(
    resolveClerkProxyConfig("/api/__clerk", "https://panel.mmtglobal.com.tr", true),
    { proxyUrl: "https://panel.mmtglobal.com.tr/api/__clerk" },
  );
  assert.deepEqual(
    resolveClerkProxyConfig("https://other.example/api/__clerk", "https://panel.mmtglobal.com.tr", true),
    { error: "invalid" },
  );
  assert.deepEqual(
    resolveClerkProxyConfig("https://panel.mmtglobal.com.tr/api/__clerk?x=1", "https://panel.mmtglobal.com.tr", true),
    { error: "invalid" },
  );
});

test("Production fails safely when proxy configuration is missing or malformed", () => {
  assert.deepEqual(
    resolveClerkProxyConfig(undefined, "https://panel.mmtglobal.com.tr", true),
    { error: "missing" },
  );
  assert.deepEqual(
    resolveClerkProxyConfig("not a URL", "https://panel.mmtglobal.com.tr", true),
    { error: "invalid" },
  );
});
