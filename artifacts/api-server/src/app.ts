import express, { type Express } from "express";
import pinoHttp from "pino-http";
import { clerkMiddleware } from "@clerk/express";
import { publishableKeyFromHost } from "@clerk/shared/keys";
import router from "./routes";
import kasaRouter from "./routes/kasa";
import { logger } from "./lib/logger";
import { createShopifyLogisticsRawParser } from "./lib/nexusLogisticsShopify";
import { createMmtTestRawParser, requireMmtTestEnvironment } from "./lib/mmtTestIntegration";
import { isDevelopmentApiRequestAllowed } from "./lib/developmentDataAccessPolicy";
import { apiPrefixNotFound } from "./lib/apiPrefixNotFound";
import { apiAccessBoundary } from "./middlewares/apiAccessBoundary";
import {
  createCorsOriginMiddleware,
  resolveCorsAllowedOrigins,
} from "./lib/corsOriginPolicy";
import {
  CLERK_PROXY_PATH,
  clerkProxyMiddleware,
  getClerkProxyHost,
} from "./middlewares/clerkProxyMiddleware";

const app: Express = express();

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(createCorsOriginMiddleware(resolveCorsAllowedOrigins()));
app.use(CLERK_PROXY_PATH, clerkProxyMiddleware());
app.use(
  clerkMiddleware((req) => ({
    publishableKey: publishableKeyFromHost(
      getClerkProxyHost(req) ?? "",
      process.env.CLERK_PUBLISHABLE_KEY,
    ),
  })),
);
app.use(apiAccessBoundary);
app.use(
  "/api/webhook/whatsapp",
  express.raw({ type: "application/json", limit: "256kb" }),
);
app.use(
  "/api/meta/whatsapp/webhook",
  express.raw({ type: "application/json", limit: "256kb" }),
);
app.use("/api/webhook/shopify/nexus", express.raw({ type: "application/json", limit: "1mb" }));
app.use("/api/webhook/email", express.raw({ type: "application/json", limit: "256kb" }));
app.use("/api/mmt/secure-sync", createShopifyLogisticsRawParser());
app.use("/api/mmt/test-integration", requireMmtTestEnvironment, createMmtTestRawParser());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use((req, res, next) => {
  if (isDevelopmentApiRequestAllowed(req.method, req.path)) {
    next();
    return;
  }

  res.set("Cache-Control", "no-store").status(503).json({
    error: "Development data access is locked until the project owner confirms the Development database target.",
  });
});

app.use("/api", router);
// Standalone Kasa browser calls preserve their artifact prefix.
app.use("/kasa/api", kasaRouter);
app.use(["/api", "/kasa/api"], apiPrefixNotFound);

export default app;
