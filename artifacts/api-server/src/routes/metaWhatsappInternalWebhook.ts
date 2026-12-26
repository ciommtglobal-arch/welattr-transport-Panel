import { Router, type IRouter } from "express";
import {
  verifyMetaWebhookChallenge,
  verifyMetaWebhookSignature,
} from "../lib/whatsappLogisticsIntake";
import { logger } from "../lib/logger";

const router: IRouter = Router();
const WEBHOOK_PATH = "/meta/whatsapp/webhook";

function enabledWithCioApproval(): boolean {
  return process.env.META_WHATSAPP_WEBHOOK_ENABLED === "true" &&
    process.env.META_WHATSAPP_CIO_APPROVED === "true";
}

router.get(WEBHOOK_PATH, (req, res): void => {
  res.set("Cache-Control", "no-store");
  if (!enabledWithCioApproval()) {
    res.status(503).json({
      error: "Meta WhatsApp webhook bridge is disabled pending CIO approval.",
      approvalState: "pending",
    });
    return;
  }
  if (!process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN) {
    res.status(503).json({ error: "Webhook verification is not configured." });
    return;
  }

  const challenge = verifyMetaWebhookChallenge(
    req.query["hub.mode"],
    req.query["hub.challenge"],
    req.query["hub.verify_token"],
    process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN,
  );
  if (challenge === null) {
    res.sendStatus(403);
    return;
  }
  res.status(200).type("text/plain").send(challenge);
});

router.post(WEBHOOK_PATH, (req, res): void => {
  res.set("Cache-Control", "no-store");
  if (!enabledWithCioApproval()) {
    res.status(503).json({
      error: "Meta WhatsApp webhook bridge is disabled pending CIO approval.",
      approvalState: "pending",
    });
    return;
  }
  if (!process.env.META_APP_SECRET) {
    res.status(503).json({ error: "Webhook signature verification is not configured." });
    return;
  }

  const rawBody = Buffer.isBuffer(req.body) ? req.body : null;
  if (!rawBody) {
    res.status(400).json({ error: "Raw webhook body is required." });
    return;
  }
  if (!verifyMetaWebhookSignature(
    rawBody,
    req.get("x-hub-signature-256"),
    process.env.META_APP_SECRET,
  )) {
    res.sendStatus(401);
    return;
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody.toString("utf8")) as unknown;
  } catch {
    res.status(400).json({ error: "Invalid webhook JSON." });
    return;
  }
  if (
    !payload ||
    typeof payload !== "object" ||
    !Array.isArray((payload as { entry?: unknown }).entry) ||
    (payload as { entry: unknown[] }).entry.length > 100
  ) {
    res.status(400).json({ error: "Invalid webhook event envelope." });
    return;
  }

  const entries = (payload as { entry: unknown[] }).entry;
  const changeCount = entries.reduce<number>((count, entry) => {
    if (!entry || typeof entry !== "object") return count;
    const changes = (entry as { changes?: unknown }).changes;
    return count + (Array.isArray(changes) ? Math.min(changes.length, 500 - count) : 0);
  }, 0);

  // Record only bounded aggregate metadata. Never log or persist webhook content,
  // phone numbers, message text, provider IDs, tokens, or signature values.
  logger.info(
    { action: "meta_whatsapp_internal_event", entryCount: entries.length, changeCount },
    "Verified Meta webhook recorded internally; external actions remain disabled.",
  );
  res.status(202).json({
    received: true,
    delivery: "internal_record_only",
    approvalState: "pending",
    outboundMessagesSent: false,
  });
});

export default router;
