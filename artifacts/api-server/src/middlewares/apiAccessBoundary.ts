import { getAuth } from "@clerk/express";
import type { RequestHandler } from "express";
import { founderClerkUserIds, isFounderClerkUser } from "../lib/founderIdentity";

type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "OPTIONS";

function normalizePath(path: string): string {
  const pathname = path.split("?", 1)[0] ?? "/";
  return pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
}

function matchesPublicRoute(method: string, path: string): boolean {
  const verb = method.toUpperCase() as HttpMethod;
  const p = normalizePath(path);
  const exact = (allowedVerb: HttpMethod, route: string) =>
    verb === allowedVerb && p === route;
  const anyMethodUnder = (route: string) =>
    p === route || p.startsWith(`${route}/`);

  if (anyMethodUnder("/api/__clerk")) return true;
  if (["/api", "/api/health", "/api/healthz"].includes(p) && verb === "GET") return true;

  if (
    (p === "/api/webhook/whatsapp" && ["GET", "POST"].includes(verb)) ||
    exact("POST", "/api/webhook/shopify/nexus") ||
    exact("POST", "/api/webhook/email") ||
    exact("POST", "/api/mmt/secure-sync") ||
    exact("POST", "/api/telegram/webhook") ||
    exact("POST", "/api/ingest/market-feed") ||
    exact("POST", "/api/incoming-feed") ||
    exact("POST", "/api/payment/callback") ||
    exact("POST", "/api/meta/whatsapp/webhook") ||
    (verb === "POST" && /^\/api\/logistics\/market\/telegram\/[0-9a-f-]{36}$/i.test(p))
  ) {
    return true;
  }

  if (exact("GET", "/api/staff/gmail-intake/oauth/callback")) return true;

  if (
    verb === "GET" &&
    (p === "/api/b2b-listings" ||
      /^\/api\/b2b-listings\/\d+$/.test(p) ||
      /^\/api\/b2b-listings\/\d+\/image$/.test(p) ||
      p === "/api/b2b-requests" ||
      p === "/api/public/logistics/media" ||
      /^\/api\/public\/logistics\/media\/[^/]+\/file$/.test(p) ||
      p === "/api/payments/readiness" ||
      /^\/api\/payments\/invoices\/[^/]+$/.test(p) ||
      /^\/api\/payments\/tami\/[^/]+$/.test(p) ||
      /^\/api\/storefront\/catalog$/.test(p) ||
      /^\/api\/storefront\/products\/[^/]+$/.test(p) ||
      /^\/api\/storefront\/cart\/[^/]+$/.test(p))
  ) {
    return true;
  }

  if (
    exact("POST", "/api/limit-applications") ||
    exact("POST", "/api/payments/checkout") ||
    exact("POST", "/api/storefront/cart") ||
    exact("POST", "/api/storefront/quotes") ||
    /^\/api\/storefront\/cart\/[^/]+\/(?:lines|checkout)$/.test(p) &&
      ["POST", "PATCH", "DELETE"].includes(verb)
  ) {
    return true;
  }

  return false;
}

export function isPublicApiRequest(method: string, path: string): boolean {
  return matchesPublicRoute(method, path);
}

export const apiAccessBoundary: RequestHandler = (req, res, next) => {
  if (!req.path.startsWith("/api/") && req.path !== "/api") {
    next();
    return;
  }
  if (isPublicApiRequest(req.method, req.path)) {
    next();
    return;
  }

  const { userId } = getAuth(req);
  res.set("Cache-Control", "no-store");
  if (!userId) {
    res.status(401).json({
      error: "Oturum açmanız gerekiyor.",
      diagnosticReason: "missing_session",
    });
    return;
  }

  if (!isFounderClerkUser(userId)) {
    res.status(403).json({
      error: "Bu API alanı CIO yetkisi gerektiriyor.",
      diagnosticReason: founderClerkUserIds().length === 0
        ? "cio_allowlist_unconfigured"
        : "not_in_cio_allowlist",
    });
    return;
  }

  next();
};
