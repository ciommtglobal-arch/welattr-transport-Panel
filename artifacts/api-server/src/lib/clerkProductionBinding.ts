import { createHash, timingSafeEqual } from "node:crypto";

const PROXY = "https://panel.mmtglobal.com.tr/api/__clerk";
const ORIGINAL_ISSUER = "https://mmt-global-or-mmt-connect.replit.app/api/__clerk";
const HOST = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

function reject(): never {
  throw new Error("Clerk Production configuration not verified: approved instance binding required");
}

/** Consistency checks only; provider-confirmed key-pair digest must be provisioned separately. */
export function resolveExplicitClerkKeys(env: NodeJS.ProcessEnv) {
  const publishableKey = env.CLERK_PUBLISHABLE_KEY;
  const secretKey = env.CLERK_SECRET_KEY;
  if (env.NODE_ENV !== "production") return { publishableKey, secretKey };
  if (!publishableKey || publishableKey.length > 512 ||
      !/^pk_live_[A-Za-z0-9+/]+={0,2}$/.test(publishableKey) ||
      !secretKey || !/^sk_live_[A-Za-z0-9_-]+$/.test(secretKey) ||
      secretKey.length > 1024) reject();

  const encoded = publishableKey.slice(8);
  const bytes = Buffer.from(encoded, "base64");
  const canonical = bytes.toString("base64");
  if (encoded !== canonical && encoded !== canonical.replace(/=+$/, "")) reject();
  const decoded = bytes.toString("ascii");
  if (!bytes.equals(Buffer.from(decoded, "ascii")) || !decoded.endsWith("$")) reject();
  const host = decoded.slice(0, -1);
  if (host.length > 253 || !HOST.test(host) || host.endsWith(".localhost") ||
      host !== env.CLERK_EXPECTED_FAPI_HOST ||
      env.CLERK_EXPECTED_ISSUER !== ORIGINAL_ISSUER ||
      env.VITE_CLERK_PROXY_URL !== PROXY ||
      env.VITE_CLERK_PUBLISHABLE_KEY !== publishableKey) reject();

  // Clerk secret keys are opaque: a prefix or matching frontend host cannot
  // prove ownership. Require the digest from an independently approved provider
  // binding record; never compute/print it as a fallback.
  const approved = env.CLERK_APPROVED_KEY_PAIR_SHA256;
  if (!approved || !/^[a-f0-9]{64}$/.test(approved)) reject();
  const actual = createHash("sha256").update(JSON.stringify([
    publishableKey, secretKey, host, ORIGINAL_ISSUER, PROXY,
  ])).digest();
  if (!timingSafeEqual(actual, Buffer.from(approved, "hex"))) reject();
  return { publishableKey, secretKey };
}
