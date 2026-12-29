import cors from "cors";
import type { RequestHandler } from "express";
import { isExplicitReplitDevelopment } from "./founderIdentity";

type CorsEnvironment = Partial<Pick<
  NodeJS.ProcessEnv,
  | "NODE_ENV"
  | "REPLIT_DEV_DOMAIN"
  | "REPLIT_DEPLOYMENT"
  | "CORS_ALLOWED_ORIGINS"
>>;

const VERIFIED_PRODUCTION_ORIGINS = "https://panel.mmtglobal.com.tr";

export function parseCorsAllowedOrigins(
  value: string | undefined,
  options: { allowHttpLoopback?: boolean } = {},
): ReadonlySet<string> {
  const origins = new Set<string>();

  for (const candidate of (value ?? "").split(",")) {
    const origin = candidate.trim();
    if (!origin) continue;

    let parsed: URL;
    try {
      parsed = new URL(origin);
    } catch {
      throw new Error("Invalid CORS origin configuration.");
    }

    const isHttps = parsed.protocol === "https:";
    const isAllowedLoopback =
      options.allowHttpLoopback === true &&
      parsed.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname);
    if (
      (!isHttps && !isAllowedLoopback) ||
      parsed.origin !== origin ||
      parsed.username ||
      parsed.password ||
      parsed.search ||
      parsed.hash
    ) {
      throw new Error("Invalid CORS origin configuration.");
    }

    origins.add(parsed.origin);
  }

  return origins;
}

export function resolveCorsAllowedOrigins(
  env: CorsEnvironment = process.env,
): ReadonlySet<string> {
  const origins = new Set(parseCorsAllowedOrigins(VERIFIED_PRODUCTION_ORIGINS));

  if (isExplicitReplitDevelopment(env) && env.REPLIT_DEV_DOMAIN) {
    origins.add(`https://${env.REPLIT_DEV_DOMAIN.toLowerCase()}`);
  }

  if (env.NODE_ENV === "development" || env.NODE_ENV === "test") {
    for (const origin of parseCorsAllowedOrigins(env.CORS_ALLOWED_ORIGINS, {
      allowHttpLoopback: true,
    })) {
      origins.add(origin);
    }
  }

  return origins;
}

export function isCorsOriginAllowed(
  requestOrigin: string | undefined,
  allowedOrigins: ReadonlySet<string>,
): boolean {
  return requestOrigin === undefined || allowedOrigins.has(requestOrigin);
}

export function createCorsOriginMiddleware(
  allowedOrigins: ReadonlySet<string>,
): RequestHandler {
  const corsHandler = cors({
    credentials: true,
    origin: (origin, callback) => {
      callback(null, origin && allowedOrigins.has(origin) ? origin : false);
    },
  });

  return (req, res, next) => {
    const requestOrigin = req.get("origin");
    if (!isCorsOriginAllowed(requestOrigin, allowedOrigins)) {
      res.status(403).json({ error: "Origin not allowed." });
      return;
    }

    corsHandler(req, res, next);
  };
}
