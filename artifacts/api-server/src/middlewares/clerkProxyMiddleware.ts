import type { IncomingHttpHeaders } from "http";
import type { RequestHandler } from "express";
import { createProxyMiddleware } from "http-proxy-middleware";
import { resolveCorsAllowedOrigins } from "../lib/corsOriginPolicy";

import { resolveClerkProxyTarget } from "../lib/clerkProxyTarget";
export const CLERK_PROXY_PATH = "/api/__clerk";

export function getClerkProxyHost(req: {
  headers: IncomingHttpHeaders;
}, allowedOrigins: ReadonlySet<string> = resolveCorsAllowedOrigins()): string | undefined {
  const forwarded = req.headers["x-forwarded-host"];
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  const host = raw === undefined
    ? req.headers.host?.trim()
    : raw.split(",")[0]?.trim();
  if (!host || /[\s,/?#@\\]/.test(host)) return undefined;

  try {
    const origin = new URL(`https://${host}`);
    if (
      origin.protocol !== "https:" ||
      origin.pathname !== "/" ||
      origin.search ||
      origin.hash ||
      origin.username ||
      origin.password ||
      !allowedOrigins.has(origin.origin)
    ) {
      return undefined;
    }
    return origin.host;
  } catch {
    return undefined;
  }
}

function firstHeaderValue(value: string | string[] | undefined): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw?.split(",")[0]?.trim() || undefined;
}

/**
 * Construct the public proxy URL from the same forwarded host used by the
 * server Clerk middleware. Reject malformed or non-HTTPS production origins
 * instead of forwarding an invalid Clerk-Proxy-Url upstream.
 */
export function getClerkProxyUrl(req: {
  headers: IncomingHttpHeaders;
}, allowedOrigins: ReadonlySet<string> = resolveCorsAllowedOrigins()): string | undefined {
  const host = getClerkProxyHost(req, allowedOrigins);
  if (!host || /[\s,/?#@\\]/.test(host)) return undefined;

  const protocol = firstHeaderValue(req.headers["x-forwarded-proto"])?.toLowerCase();
  if (protocol !== "https") return undefined;

  try {
    const origin = new URL(`${protocol}://${host}`);
    if (
      origin.protocol !== "https:" ||
      origin.pathname !== "/" ||
      origin.search ||
      origin.hash ||
      origin.username ||
      origin.password ||
      !allowedOrigins.has(origin.origin)
    ) {
      return undefined;
    }
    return `${origin.origin}${CLERK_PROXY_PATH}`;
  } catch {
    return undefined;
  }
}

export function clerkProxyMiddleware(): RequestHandler {
  if (process.env.NODE_ENV !== "production") {
    return (_req, _res, next) => next();
  }

  const secretKey = process.env.CLERK_SECRET_KEY;
  if (!secretKey) {
    return (_req, res) => {
      res.setHeader("Cache-Control", "no-store");
      res.status(503).json({ error: "Clerk proxy is not configured." });
    };
  }

  const proxy = createProxyMiddleware({
    target: resolveClerkProxyTarget(),
    changeOrigin: true,
    selfHandleResponse: true,
    pathRewrite: (path: string) =>
      path.replace(new RegExp(`^${CLERK_PROXY_PATH}`), ""),
    on: {
      proxyReq: (proxyReq, req) => {
        const proxyUrl = getClerkProxyUrl(req);
        if (!proxyUrl) {
          proxyReq.destroy(new Error("Invalid Clerk proxy origin."));
          return;
        }
        proxyReq.setHeader("Clerk-Proxy-Url", proxyUrl);
        proxyReq.setHeader("Clerk-Secret-Key", secretKey);

        const xff = req.headers["x-forwarded-for"];
        const clientIp =
          (Array.isArray(xff) ? xff[0] : xff)?.split(",")[0]?.trim() ||
          req.socket?.remoteAddress ||
          "";
        if (clientIp) proxyReq.setHeader("X-Forwarded-For", clientIp);
      },
      proxyRes: (proxyRes, req, res) => {
        const headers = { ...proxyRes.headers };
        delete headers["transfer-encoding"];
        delete headers["connection"];
        delete headers["keep-alive"];

        const status = proxyRes.statusCode ?? 502;
        if (status < 200 || status === 204) {
          delete headers["content-length"];
        }

        const bodyless =
          req.method === "HEAD" ||
          status < 200 ||
          status === 204 ||
          status === 304;

        if (headers["content-length"] !== undefined || bodyless) {
          res.writeHead(status, headers);
          proxyRes.on("error", () => res.destroy());
          proxyRes.pipe(res);
          return;
        }

        const chunks: Buffer[] = [];
        proxyRes.on("data", (chunk: Buffer) => chunks.push(chunk));
        proxyRes.on("end", () => {
          const body = Buffer.concat(chunks);
          headers["content-length"] = String(body.length);
          res.writeHead(status, headers);
          res.end(body);
        });
        proxyRes.on("error", () => {
          if (!res.headersSent) {
            res.writeHead(502, { "content-length": "0" });
          }
          res.end();
        });
      },
    },
  }) as RequestHandler;

  return (req, res, next) => {
    if (!getClerkProxyUrl(req)) {
      res.setHeader("Cache-Control", "no-store");
      res.status(503).json({ error: "Clerk proxy origin is not valid for this request." });
      return;
    }
    proxy(req, res, next);
  };
}