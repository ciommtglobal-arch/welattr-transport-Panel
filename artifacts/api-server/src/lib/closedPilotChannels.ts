export type ClosedPilotChannel = "whatsapp_business" | "corporate_email";
export type ExternalAction = "inbound_webhook" | "outbound_message";

/**
 * This source-level pilot policy deliberately has no environment switch.
 * External channel work stays paused until a later CIO-approved change adds
 * authenticated, action-specific approval and verified account readiness.
 */
export function externalChannelDecision(channel: ClosedPilotChannel, action: ExternalAction) {
  return {
    allowed: false as const,
    channel,
    action,
    reason: "Kapalı pilot: dış kanal hesabı ve işlem bazlı CIO onayı henüz doğrulanmadı.",
  };
}
