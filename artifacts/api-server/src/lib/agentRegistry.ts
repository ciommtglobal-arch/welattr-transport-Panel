export type PilotAgentId = "chatgpt" | "gemini" | "google_ai_studio_gemini" | "meta_model_api" | "meta_ai" | "welattr";
export type PilotAgentStatus = "user_selected_provider" | "disabled_by_default" | "not_integrated" | "rule_based_draft_only";
export type PilotAgentRole = "provider" | "coordinator_placeholder" | "workflow";

export const PILOT_AGENT_REGISTRY: Readonly<Record<PilotAgentId, {
  id: PilotAgentId;
  label: string;
  role: PilotAgentRole;
  status: PilotAgentStatus;
  canApprove: false;
  canSendExternal: false;
}>> = Object.freeze({
  chatgpt: Object.freeze({
    id: "chatgpt", label: "ChatGPT", role: "provider", status: "user_selected_provider",
    canApprove: false, canSendExternal: false,
  }),
  gemini: Object.freeze({
    id: "gemini", label: "Gemini", role: "provider", status: "user_selected_provider",
    canApprove: false, canSendExternal: false,
  }),
  google_ai_studio_gemini: Object.freeze({
    id: "google_ai_studio_gemini", label: "Gemini · Google AI Studio", role: "provider", status: "disabled_by_default",
    canApprove: false, canSendExternal: false,
  }),
  meta_model_api: Object.freeze({
    id: "meta_model_api", label: "Meta Model API (Muse Spark family)", role: "provider", status: "disabled_by_default",
    canApprove: false, canSendExternal: false,
  }),
  meta_ai: Object.freeze({
    id: "meta_ai", label: "META coordinator/router placeholder", role: "coordinator_placeholder", status: "not_integrated",
    canApprove: false, canSendExternal: false,
  }),
  welattr: Object.freeze({
    id: "welattr", label: "WelatTR", role: "workflow", status: "rule_based_draft_only",
    canApprove: false, canSendExternal: false,
  }),
});

export function getPilotAgent(id: PilotAgentId) {
  return PILOT_AGENT_REGISTRY[id];
}
